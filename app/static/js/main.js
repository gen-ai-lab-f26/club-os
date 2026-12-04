// Draws the page and connects clicks, typing and keys to state.js.
import { data } from './data.js';
import { sortChat, slackReady, pullSlack } from './api.js';
import * as store from './state.js';
import * as questions from './questions.js';
import { esc, clockTime, dateLabel, dayOf, realToday, timeStamp, STATUS } from './format.js';
import { decisionsHtml } from './view-decisions.js';
import { eventsHtml, setupHtml } from './view-events.js';
import { pasteHtml, chatHtml, startOverHtml } from './view-panel.js';
import { readBoard, writeBoard, onOtherTab, saveCode, startVisit, stillHere } from './storage.js';

const { state } = store;
const $ = (id) => document.getElementById(id);

// ---------- saving ----------

let lastSaved;
let saveFailed = false;

function loadBoard() {
  const saved = readBoard();
  store.useBoard(saved || store.emptyBoard());
  lastSaved = JSON.stringify(saved || store.currentBoard());
}

// Only writes when the board has changed.
function save() {
  const now = JSON.stringify(store.currentBoard());
  if (now === lastSaved) return;
  stillHere();
  saveFailed = !writeBoard(store.currentBoard());
  if (!saveFailed) lastSaved = now;
}

// ---------- drawing ----------

function pastedText() {
  if (state.pastedOn) return `WeChat, pasted ${dayOf(state.pastedOn)}`;
  return state.today ? `WeChat, last pasted ${data.lastPaste}` : 'WeChat, nothing pasted yet';
}

// Drawn apart from the page, so a refresh in the background can't wipe what someone is typing.
function renderSidebar() {
  save();
  const waiting = store.openDecisions().length;
  const tab = (view, name, count, hot) => `<button data-nav="${view}"${state.view === view ? ' aria-current="page"' : ''}><span>${name}</span><em class="${hot ? 'hot' : ''}">${count}</em></button>`;
  $('today').textContent = dateLabel(state.today || realToday());
  const setup = store.needsSetup();
  $('nav').innerHTML = setup ? '' : tab('decisions', 'Decisions', waiting, waiting > 0) + tab('events', 'Events', state.events.length, false);
  $('srcline').innerHTML = `<span>${esc(pastedText())}</span>${saveFailed ? '<span class="error" role="alert">Not saved. Your browser\'s storage is full or off.</span>' : ''}`;
  $('slack').innerHTML = !state.slack || setup ? '' : `<button class="primary" data-slack${state.slackBusy ? ' disabled' : ''}>${slackButton()}</button>
    <span class="when" role="status">${esc(state.slackBusy || state.slackError || (state.slackAt ? `Slack, pulled at ${clockTime(state.slackAt)}` : 'Slack, not pulled yet'))}</span>`;
}

const slackButton = () => (state.waiting ? `Review ${state.waiting.from.slack.count} from Slack` : 'Refresh from Slack');

function render() {
  renderSidebar();
  $('view').innerHTML = store.needsSetup() ? setupHtml() : state.view === 'events' ? eventsHtml() : decisionsHtml();
}

let panelOpener = null;

function showPanel(html) {
  const opening = !$('sheet').classList.contains('on');
  if (opening) panelOpener = document.activeElement;
  $('sheet').innerHTML = html;
  $('sheet').classList.add('on');
  $('sheet').setAttribute('aria-hidden', 'false');
  $('scrim').classList.add('on');
  if (opening) $('sheet').querySelector('[data-close]').focus();
}

function closePanel() {
  sortRun += 1; // ignore a sort that's still running
  state.sorting = '';
  $('sheet').classList.remove('on');
  $('sheet').setAttribute('aria-hidden', 'true');
  $('scrim').classList.remove('on');
  if (panelOpener?.isConnected) panelOpener.focus();
}

let toastTimer;
function toast(text, withUndo) {
  $('toast').innerHTML = `<span>${esc(text)}</span>${withUndo ? '<button data-undo>Undo</button>' : ''}`;
  $('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $('toast').classList.remove('on');
    state.lastDecided = null;
    state.undo = null;
  }, withUndo ? 7000 : 2800);
}

function showDecision(id) {
  state.open = id;
  state.view = 'decisions';
  render();
  $('decision-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ---------- actions ----------

let sortRun = 0;

function openForm(noting) {
  state.review = null;
  state.error = '';
  state.noting = noting;
  showPanel(pasteHtml());
  $(noting ? 'note' : 'chat').focus();
}

// `from` is where the text came from, and travels with it through the review.
async function sort(text, from) {
  const run = ++sortRun;
  state.error = '';
  state.sorting = `Sorting ${from.source}`;
  showPanel(pasteHtml());
  try {
    const result = await sortChat(text, state.events, from.now);
    if (run !== sortRun) return;
    store.startReview(result, from);
    state.needsCode = false;
  } catch (error) {
    if (run !== sortRun) return;
    fail(error);
  }
  state.sorting = '';
  showPanel(pasteHtml());
}

function fail(error) {
  state.needsCode = Boolean(error.needsCode);
  state.error = error.message || 'Sorting failed. Nothing was changed.';
}

function sortPaste() {
  state.source = state.source.trim() || 'Pasted chat';
  return sort(state.text, { source: state.source, now: store.boardToday() });
}

const HOUR = 36e5;
let slackRun = 0;

// Runs in the background. The review only opens when there's something new to look at.
async function refreshSlack(quiet = false) {
  if (state.slackBusy) return;
  const run = ++slackRun;
  const show = (busy) => { state.slackBusy = busy; renderSidebar(); };
  state.slackError = '';
  show('Reading Slack…');
  try {
    const { text, links, channels, missing } = await pullSlack();
    if (run !== slackRun) return;
    const count = store.countNewLines(text);
    if (count) {
      show(`Sorting ${count} new message${count === 1 ? '' : 's'}…`);
      const now = realToday();
      const result = await sortChat(text, state.events, now);
      if (run !== slackRun) return;
      if (links.length === result.messages.length) result.messages.forEach((message, i) => { message.link = links[i]; });
      state.waiting = { ...result, from: { source: 'Slack', slack: { channels, missing, count }, now } };
    }
    state.slackAt = Date.now();
    show('');
    if (count && !$('sheet').classList.contains('on')) openSlackReview();
    else if (count) toast('New Slack messages are ready to review.');
    else if (!quiet) toast('No new Slack messages.');
  } catch (error) {
    if (run !== slackRun) return;
    state.slackError = error.message || 'Slack couldn\'t be read. Nothing was changed.';
    show('');
  }
}

// Closing the review keeps it for later, even after a refresh.
function openSlackReview() {
  if (!state.review?.from.slack) store.startReview(state.waiting, state.waiting.from);
  state.noting = false;
  showPanel(pasteHtml());
}

// One line from the president, sorted like a chat.
function sortNote(text, question) {
  const line = text.replace(/\s+/g, ' ').trim();
  state.noting = true;
  return sort(`[${timeStamp()}] You: ${line}`, { source: 'your note', mine: true, now: store.boardToday(), question });
}

function apply() {
  const { from } = state.review;
  const { touched, newDecision } = store.applyReview();
  if (from.question) questions.finish(from.question);
  if (!from.mine) questions.chooseQuestions();
  if (questions.openQuestions().length) state.view = 'decisions';
  closePanel();
  render();
  touched.forEach((id) => $('event-' + id)?.classList.add('flash'));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  toast(touched.length ? `Updated ${touched.length} event${touched.length > 1 ? 's' : ''}.${newDecision ? ' A new decision for you.' : ''}` : 'Nothing new to file.');
  setTimeout(() => { state.flash = null; }, 2000);
}

async function decide(id) {
  const option = store.findDecision(id).options[state.picks[id]];
  if (!option) return;
  const reply = option.draft ? (state.edits[id] ?? option.draft) : '';
  let message = 'Decided.';
  if (reply) {
    try {
      await navigator.clipboard.writeText(reply);
      message = 'Reply copied. Paste it into the chat.';
    } catch {
      toast('Couldn\'t copy. Select the reply and copy it yourself.');
      return; // keep the reply on screen
    }
  }
  if (store.findDecision(id).chosen !== undefined) return; // double click
  store.decide(id);
  render();
  toast(message, true);
}

function answered(message) {
  state.undo.after = JSON.stringify(store.currentBoard());
  render();
  toast(message, true);
}

const questionAt = (i) => questions.openQuestions()[Number(i)];

async function copyAsk(i) {
  const question = questionAt(i);
  try {
    await navigator.clipboard.writeText(question.draft);
  } catch {
    toast('Couldn\'t copy. Select the message and copy it yourself.');
    return;
  }
  questions.finish(question);
  render();
  toast('Message copied. Paste it into the chat.');
}

function undo() {
  if (state.undo) {
    const undone = store.undoAnswer();
    render();
    toast(undone ? 'Undone.' : 'The board has changed since, so this can\'t be undone.');
    return;
  }
  const id = state.lastDecided;
  if (!id || !store.placeOf(id)) return;
  store.reopen(id);
  state.flash = id;
  showDecision(id);
  toast('Undone. Nothing was sent.');
  setTimeout(() => { state.flash = null; }, 2000);
}

function pick(id, option) {
  state.picks[id] = option;
  delete state.edits[id];
  state.open = id;
  render();
  document.querySelector(`[data-option="${id}:${option}"]`)?.focus();
}

const taskAt = (eventId, index) => store.findEvent(eventId).tasks[Number(index)];

// One entry per data-* attribute on a button. `value` is the attribute's value.
const clicks = {
  nav(value) { state.view = value; state.menu = null; render(); window.scrollTo(0, 0); },
  toggle(value) { state.open = state.open === value ? null : value; render(); },
  option(value) { const [id, i] = value.split(':'); pick(id, Number(i)); },
  decide,
  accept(value) {
    store.acceptSettled(value);
    render();
    toast('Marked from the chat.', true);
  },
  undo,
  reopen(value) { store.reopen(value); showDecision(value); },
  goto: showDecision,
  chat(value) { const [id, i] = value.split(':'); showPanel(chatHtml(id, Number(i))); },
  menu(value) {
    state.menu = state.menu === value ? null : value;
    render();
    (document.querySelector('.smenu [aria-checked="true"]') || document.querySelector('.smenu button'))?.focus();
  },
  set(value) {
    const [eventId, i, status] = value.split(':');
    const task = taskAt(eventId, i);
    if (task.status !== status) {
      store.setStatusByHand(task, status);
      toast(`${task.task} set to ${STATUS[status].label.toLowerCase()}.`);
    }
    closeMenu();
  },
  removeTask(value) {
    const [eventId, i] = value.split(':');
    store.snapshot();
    const [task] = store.findEvent(eventId).tasks.splice(Number(i), 1);
    state.menu = null;
    answered(`Removed ${task.task}.`);
  },
  askRemove(value) { state.removing = value; render(); document.querySelector('[data-keep-event]')?.focus(); },
  keepEvent() { state.removing = null; render(); },
  removeEvent(value) { const event = store.removeEvent(value); render(); toast(`Removed ${event.name}.`); },
  setupDone() {
    state.setup = 'done';
    state.view = 'events';
    render();
    if (state.slack) refreshSlack();
    else clicks.paste();
  },
  paste() {
    if (store.needsSetup()) {
      $('setup-name').focus();
      return toast('Add this week\'s events first, or skip.');
    }
    openForm(false);
  },
  note() { openForm(true); },
  slack() { if (state.waiting) openSlackReview(); else refreshSlack(); },
  sample() { state.text = data.sample.text; state.source = data.sample.source; showPanel(pasteHtml()); },
  sort: sortPaste,
  answer(value) {
    const [i, j] = value.split(':');
    const question = questionAt(i);
    const picked = questions.describe(question).answers[j];
    if (questions.answer(question, picked)) answered(`Saved. ${picked.label}.`);
    else render();
  },
  copyAsk,
  backAsk(value) { delete questionAt(value).draft; render(); },
  skipQuestions() { questions.skipQuestions(); render(); },
  back() { state.review = null; showPanel(pasteHtml()); },
  apply,
  startOver() { showPanel(startOverHtml()); },
  clear(value) {
    slackRun += 1; // a refresh that's still running belongs to the old board
    state.slackBusy = '';
    state.slackError = '';
    store.useBoard(value === 'sample' ? store.sampleBoard() : store.emptyBoard());
    state.text = '';
    state.view = value === 'sample' ? 'decisions' : 'events';
    closePanel();
    render();
    toast(value === 'sample' ? 'Sample club loaded.' : 'Board cleared.');
  },
  close: closePanel,
};

function closeMenu() {
  const key = state.menu;
  state.menu = null;
  render();
  document.querySelector(`[data-menu="${key}"]`)?.focus();
}

// ---------- events ----------

document.addEventListener('click', (e) => {
  if (e.target.id === 'scrim') return closePanel();
  const button = e.target.closest('button');
  if (state.menu && !e.target.closest('.smenu, [data-menu]')) {
    state.menu = null;
    render();
  }
  if (!button) return;
  const action = Object.keys(button.dataset).find((name) => clicks[name]);
  if (action) clicks[action](button.dataset[action]);
});

document.addEventListener('submit', (e) => {
  e.preventDefault();
  const input = e.target.querySelector('input');
  const name = input.value.trim();
  if (!name) return;
  if ('note' in e.target.dataset) return sortNote(name);
  if (e.target.dataset.say) {
    const question = questionAt(e.target.dataset.say);
    if (question.type !== 'date') return sortNote(questions.asNote(question, name), question);
    questions.setDate(question, name);
    return answered(`Saved. ${dateLabel(name)}.`);
  }
  if ('setupEvent' in e.target.dataset) {
    store.addEvent(name, e.target.querySelector('[type="date"]').value || null);
    state.setup = 'adding';
    render();
    return $('setup-name').focus();
  }
  const event = 'addEvent' in e.target.dataset ? store.addEvent(name) : store.findEvent(e.target.dataset.addTask);
  if (!('addEvent' in e.target.dataset)) store.addTask(event, name);
  render();
  $('add-' + event.id).focus();
});

document.addEventListener('input', (e) => {
  const { id, value, dataset } = e.target;
  if (id === 'source') state.source = value;
  if (id === 'code') saveCode(value);
  if (id === 'note') state.note = value;
  if (dataset.ask) {
    questionAt(dataset.ask).draft = value;
    save();
  }
  if (id === 'chat') {
    state.text = value;
    document.querySelector('[data-sort]').disabled = !value.trim();
  }
  if (dataset.draft) {
    state.edits[dataset.draft] = value;
    save();
  }
  if ('newName' in dataset) state.review.names[dataset.newName] = value;
});

document.addEventListener('change', (e) => {
  const { value, dataset } = e.target;
  if (dataset.date) {
    const event = store.findEvent(dataset.date);
    event.date = value || null;
    delete event.dateProof;
    render();
  }
  if (dataset.move) {
    const scroll = $('sheet').querySelector('.sb').scrollTop;
    const skipOpen = $('sheet').querySelector('.skip')?.open;
    store.moveChange(Number(dataset.move), value);
    showPanel(pasteHtml());
    const skip = $('sheet').querySelector('.skip');
    if (skip && skipOpen) skip.open = true;
    $('sheet').querySelector('.sb').scrollTop = scroll;
  }
});

document.addEventListener('keydown', (e) => {
  if ($('sheet').classList.contains('on')) {
    if (e.key === 'Escape') closePanel();
    return;
  }
  if (state.menu && e.key === 'Escape') return closeMenu();
  const typing = /INPUT|SELECT|TEXTAREA/.test(e.target.tagName);
  const command = e.metaKey || e.ctrlKey;
  if (!typing && !command && e.key === 'z') return undo();
  if (state.view !== 'decisions' || !state.open) return;
  if (command && e.key === 'Enter') {
    e.preventDefault();
    decide(state.open);
  } else if (!typing && !command && /^[1-3]$/.test(e.key) && store.findDecision(state.open).options[e.key - 1]) {
    pick(state.open, e.key - 1);
  }
});

onOtherTab(() => {
  slackRun += 1;
  state.slackBusy = '';
  closePanel(); // a half-finished review belongs to the old board; the pasted text is kept
  loadBoard();
  render();
});

state.visitFrom = startVisit();
loadBoard();
render();
slackReady().then((ready) => {
  state.slack = ready;
  if (!ready) return;
  if (store.needsSetup()) {
    if (!state.events.length) return; // nothing on the screen mentions Slack yet
    render();
  } else if (state.waiting) {
    renderSidebar();
    openSlackReview();
  } else if (Date.now() - (state.slackAt || 0) > HOUR) {
    refreshSlack(true);
  } else {
    renderSidebar();
  }
});
