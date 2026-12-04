// Draws the page and connects clicks, typing and keys to state.js.
import { data } from './data.js';
import { sortChat } from './api.js';
import * as store from './state.js';
import { esc, dateLabel, dayOf, realToday, STATUS } from './format.js';
import { decisionsHtml } from './view-decisions.js';
import { eventsHtml, setupHtml } from './view-events.js';
import { pasteHtml, chatHtml, startOverHtml } from './view-panel.js';
import { readBoard, writeBoard, onOtherTab, saveCode } from './storage.js';

const { state } = store;
const $ = (id) => document.getElementById(id);

// ---------- saving ----------

let lastSaved;
let saveFailed = false;

function loadBoard() {
  store.useBoard(readBoard() || store.emptyBoard());
  lastSaved = JSON.stringify(store.currentBoard());
}

// Only writes when the board has changed.
function save() {
  const now = JSON.stringify(store.currentBoard());
  if (now === lastSaved) return;
  saveFailed = !writeBoard(store.currentBoard());
  if (!saveFailed) lastSaved = now;
}

// ---------- drawing ----------

function pastedText() {
  if (state.pastes) return `pasted ${dayOf(state.pastedOn)}`;
  return state.today ? `last pasted ${data.lastPaste}` : 'nothing pasted yet';
}

function render() {
  save();
  const waiting = store.openDecisions().length;
  const tab = (view, name, count, hot) => `<button data-nav="${view}"${state.view === view ? ' aria-current="page"' : ''}><span>${name}</span><em class="${hot ? 'hot' : ''}">${count}</em></button>`;
  $('today').textContent = dateLabel(state.today || realToday());
  const setup = store.needsSetup();
  $('nav').innerHTML = setup ? '' : tab('decisions', 'Decisions', waiting, waiting > 0) + tab('events', 'Events', state.events.length, false);
  $('srcline').innerHTML = `<span><i class="${state.pastes ? 'on' : ''}"></i>WeChat, ${esc(pastedText())}</span>${saveFailed ? '<span class="error" role="alert">Not saved. Your browser\'s storage is full or off.</span>' : ''}`;
  $('view').innerHTML = setup ? setupHtml() : state.view === 'events' ? eventsHtml() : decisionsHtml();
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
  state.sorting = false;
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
async function sort() {
  const run = ++sortRun;
  state.source = state.source.trim() || 'Pasted chat';
  state.error = '';
  state.sorting = true;
  showPanel(pasteHtml());
  try {
    const result = await sortChat(state.text, state.events);
    if (run !== sortRun) return;
    store.startReview(result);
    state.needsCode = false;
  } catch (error) {
    if (run !== sortRun) return;
    state.needsCode = Boolean(error.needsCode);
    state.error = error.message || 'Sorting failed. Nothing was changed.';
  }
  state.sorting = false;
  showPanel(pasteHtml());
}

function apply() {
  const { touched, newDecision } = store.applyReview();
  closePanel();
  render();
  touched.forEach((id) => $('event-' + id)?.classList.add('flash'));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  toast(touched.length ? `Filed into ${touched.length} thread${touched.length > 1 ? 's' : ''}.${newDecision ? ' A new call for you.' : ''}` : 'Nothing new to file.');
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

function undo() {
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
  removeTask(value) { const [eventId, i] = value.split(':'); store.findEvent(eventId).tasks.splice(Number(i), 1); render(); },
  removeEvent(value) { const event = store.removeEvent(value); render(); toast(`Removed ${event.name}.`); },
  setupDone() {
    state.setup = 'done';
    state.view = 'events';
    render();
    clicks.paste();
  },
  paste() {
    if (store.needsSetup()) {
      $('setup-name').focus();
      return toast('Add this week\'s events first, or skip.');
    }
    state.review = null; state.error = '';
    showPanel(pasteHtml());
  },
  sample() { state.text = data.sample.text; state.source = data.sample.source; showPanel(pasteHtml()); },
  sort,
  back() { state.review = null; showPanel(pasteHtml()); },
  apply,
  startOver() { showPanel(startOverHtml()); },
  clear(value) {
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
    store.findEvent(dataset.date).date = value || null;
    render();
  }
  if (dataset.move) {
    const scroll = $('sheet').querySelector('.sb').scrollTop;
    const skipOpen = $('sheet').querySelector('.skip')?.open;
    store.moveRow(Number(dataset.move), value);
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
  closePanel(); // a half-finished review belongs to the old board; the pasted text is kept
  loadBoard();
  render();
});

loadBoard();
render();
