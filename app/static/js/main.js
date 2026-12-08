// Draws the page and connects clicks, typing and keys to board.js.
import * as board from './board.js';
import { esc, timeStamp } from './format.js';
import { slackReady, pullSlack, breakDown, sortUpdate } from './api.js';
import { sidebarHtml, topHtml, slackHelpHtml } from './view-shell.js';
import { overviewHtml } from './view-overview.js';
import { projectHtml } from './view-project.js';
import { rulesHtml, settingsHtml } from './view-pages.js';
import { newProjectHtml } from './view-new-project.js';
import { updateHtml, replyHtml } from './view-update.js';
import { changesFrom, projectsForSort, asChat } from './update.js';
import { readBoard, writeBoard, onOtherTab, saveCode } from './storage.js';

const { state } = board;
const $ = (id) => document.getElementById(id);

// ---------- saving ----------

let lastSaved;
let saveFailed = false;

function loadBoard() {
  const saved = readBoard();
  board.useBoard(board.isBoard(saved) ? saved : board.sampleBoard());
  lastSaved = JSON.stringify(board.isBoard(saved) ? saved : board.currentBoard());
}

// Only writes when the board has changed.
function save() {
  const now = JSON.stringify(board.currentBoard());
  if (now === lastSaved) return;
  saveFailed = !writeBoard(board.currentBoard());
  if (!saveFailed) lastSaved = now;
}

// ---------- drawing ----------

function pageHtml() {
  if (state.page.startsWith('project:')) return projectHtml(state.page.slice(8));
  if (state.page === 'rules') return rulesHtml();
  if (state.page === 'settings') return settingsHtml();
  return overviewHtml();
}

function render() {
  save();
  $('side').innerHTML = sidebarHtml(saveFailed);
  $('top').innerHTML = topHtml();
  $('view').innerHTML = pageHtml();
}

let opener = null;

function showModal(html, focus = 'button') {
  if ($('shade').hidden) opener = document.activeElement;
  $('dlg').innerHTML = html;
  $('shade').hidden = false;
  $('dlg').querySelector(focus)?.focus();
}

function closeModal() {
  breakRun += 1; // a breakdown that's still running is no longer wanted
  updateRun += 1; // and neither is an update that's still being read
  $('shade').hidden = true;
  $('dlg').innerHTML = '';
  $('dlg').classList.remove('wide');
  state.picking = null;
  state.draft = null;
  state.update = null;
  state.reply = null;
  if (opener?.isConnected) opener.focus();
}

let toastTimer;
function toast(text, withUndo = false) {
  $('toast').innerHTML = `<span>${esc(text)}</span>${withUndo ? '<button data-undo>Undo</button>' : ''}`;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $('toast').hidden = true;
    state.undo = null;
  }, withUndo ? 7000 : 3000);
}

// "Pick someone": the e-board, one tap each.
function pickHtml({ project, step }) {
  const s = board.findStep(project, step);
  return `<h2>Who owns this?</h2><p class="hint">${esc(s.title)}. I'll remind them before it's due.</p>
    <div class="people">${state.people.map((p) => `<button class="person" data-act="${esc(['assign', project, step, p.name].join('|'))}"><b>${esc(p.name)}</b><span>${esc(p.role)}</span></button>`).join('')}</div>
    <div class="foot"><span></span><button class="btn line" data-close>Cancel</button></div>`;
}

// ---------- actions ----------

const PAGES = /^(overview|rules|settings|project:[\w-]+)$/;

function go(page) {
  if (!PAGES.test(page) || (page.startsWith('project:') && !board.findProject(page.slice(8)))) page = 'overview';
  state.page = page;
  state.panel = null;
  state.confirmClear = false;
  if (typeof location !== 'undefined' && location.hash.slice(1) !== page) location.hash = page;
  render();
  window.scrollTo(0, 0);
}

// ---------- Slack ----------
// Reads only, never posts. What it reads waits in slackInbox until the president reviews it in
// Add update: the top bar offers "Review N new", and nothing changes before that review.

const HOUR = 36e5;
let slackRun = 0;

async function syncSlack(asked = false) {
  if (!state.slackOn || state.slackBusy) return;
  const run = ++slackRun;
  state.slackBusy = true;
  state.slackError = '';
  $('top').innerHTML = topHtml();
  try {
    const pulled = await pullSlack();
    if (run !== slackRun) return;
    state.slackAt = Date.now();
    state.slackInbox = board.keepNewSlack(pulled);
  } catch (error) {
    if (run !== slackRun) return;
    state.slackError = error.message || 'Slack couldn\'t be read.';
  }
  state.slackBusy = false;
  render();
  if (asked && !state.slackError && !state.slackInbox?.text) toast('Nothing new in Slack.');
}

// One tap on a card. Every answer can be undone from the toast.
const ACTS = {
  assign: (p, s, name) => board.assign(p, s, name),
  decide: (p, s, i) => board.decide(p, s, Number(i)),
  later: board.later,
  ack: board.ack,
  handle: board.handle,
  nudge: board.nudge,
};

function act(value) {
  const [action, project, step, extra] = value.split('|');
  if (action === 'pick') {
    state.picking = { project, step };
    return showModal(pickHtml(state.picking));
  }
  if (!ACTS[action] || !board.findStep(project, step)) return;
  const message = ACTS[action](project, step, extra);
  if (!$('shade').hidden) closeModal();
  render();
  toast(message, true);
  if (action === 'decide') offerReply(project, step, Number(extra));
  if (action === 'assign' || action === 'nudge') offerMessage(action, project, step);
}

// A decision that came from a chat has a drafted reply. Docket shows it and never sends it.
function offerReply(project, step, index) {
  const decision = board.findStep(project, step)?.decision;
  const draft = decision?.options[index]?.draft;
  if (!draft) return;
  state.reply = { to: decision.asker || '', text: draft, project, error: '' };
  showModal(replyHtml(state.reply), '#reply-text');
}

// After "Assign" or "Ask them" the president still has to tell that person. Docket shows the
// message, written from the board, and never sends it.
function offerMessage(action, project, step) {
  const message = board.messageFor(action, project, step);
  if (!message) return;
  state.reply = { ...message, kind: 'message', project, error: '' };
  showModal(replyHtml(state.reply), '#reply-text');
}

async function copyReply() {
  const reply = state.reply;
  if (!reply) return;
  try {
    await navigator.clipboard.writeText(reply.text);
  } catch {
    reply.error = 'Your browser wouldn\'t copy it. Select the text and copy it yourself.';
    return showModal(replyHtml(reply), '#reply-text');
  }
  closeModal();
  toast(reply.kind === 'message' ? `Copied. Paste it wherever you talk to ${reply.to}.` : 'Copied. Paste it where the question came from.');
}

function oneTap(change) {
  return (value) => {
    const message = change(value);
    render();
    toast(message, true);
  };
}

// ---------- New project ----------

let breakRun = 0;
let updateRun = 0;
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const LINE_MS = 700; // how long each thinking line runs, as in the mock

function drawDraft(focus) {
  showModal(newProjectHtml(state.draft), focus);
}

function openNewProject() {
  state.draft = { phase: 'form', name: '', note: '', when: 'deadline', d1: '', d2: '', steps: [], ai: false,
    type: null, line: 0, notice: '', error: '', animate: false };
  drawDraft('#np-name');
}

function needsName() {
  if (state.draft.name.trim()) return false;
  state.draft.phase = 'form';
  state.draft.error = 'Give it a name first.';
  drawDraft('#np-name');
  return true;
}

function whenForServer(d) {
  if (d.when === 'asap' || !d.d1) return { kind: 'asap' };
  return d.when === 'range' ? { kind: 'range', date: d.d1, end: d.d2 || d.d1 } : { kind: 'deadline', date: d.d1 };
}

// "Break it down for me": the thinking lines run while the server plans, then the steps fade in.
async function breakDownDraft() {
  if (needsName()) return;
  const d = state.draft;
  const run = ++breakRun;
  Object.assign(d, { phase: 'thinking', line: 0, error: '', notice: '' });
  drawDraft();
  const asked = breakDown({ name: d.name.trim(), note: d.note.trim(), when: whenForServer(d), rules: state.rules,
    past: state.past, now: board.boardToday() }).then((result) => ({ result }), (error) => ({ error }));
  for (let line = 1; line < 4; line += 1) {
    await wait(LINE_MS);
    if (run !== breakRun) return;
    d.line = line;
    drawDraft();
  }
  const { result, error } = await asked;
  if (run !== breakRun) return;
  if (error) {
    d.error = error.message;
    drawDraft();
    return;
  }
  await wait(350);
  if (run !== breakRun) return;
  Object.assign(d, {
    phase: 'steps',
    ai: result.source === 'ai',
    type: result.type,
    notice: result.notice || '',
    animate: true,
    steps: result.steps.map((s) => ({ title: s.title, due: s.due, owner: '', why: s.why, tag: s.source_label, source: s.source })),
  });
  drawDraft();
  d.animate = false; // later redraws, after an edit, don't replay the fade
}

function manualSteps() {
  if (needsName()) return;
  breakRun += 1;
  Object.assign(state.draft, { phase: 'steps', ai: false, type: null, steps: [], notice: '', error: '' });
  drawDraft('#np-new-step');
}

function addProject() {
  if (needsName()) return;
  const project = board.createProject(state.draft);
  closeModal();
  state.flash = project.id;
  render();
  state.flash = null;
  toast(`${project.name} added.`, true);
}

// ---------- Add update ----------
// One box for a pasted chat, meeting notes or a typed line. The server sorts it into projects,
// the review shows every change next to the words behind it, and only Apply changes the board.

// Redrawing the review must not jump either column back to the top.
const SCROLLERS = ['.msgs', '.revchanges'];

function drawUpdate(focus) {
  const at = SCROLLERS.map((part) => $('dlg').querySelector(part)?.scrollTop || 0);
  showModal(updateHtml(state.update), focus);
  $('dlg').classList[state.update.phase === 'review' ? 'add' : 'remove']('wide');
  SCROLLERS.forEach((part, i) => { const column = $('dlg').querySelector(part); if (column) column.scrollTop = at[i]; });
}

const newUpdate = (from) => ({ phase: 'form', from, text: '', raw: '', name: '', named: '', error: '', line: 0, changes: [], messages: [], notice: '', missing: [] });

function openUpdate() {
  state.update = newUpdate('your update');
  drawUpdate('#up-text');
}

async function readUpdate(text, from) {
  const u = state.update;
  if (!text.trim()) {
    u.error = 'Paste or type something first.';
    return drawUpdate('#up-text');
  }
  const run = ++updateRun;
  Object.assign(u, { phase: 'reading', from, raw: text, error: '', line: 0 });
  drawUpdate();
  const asked = sortUpdate(asChat(text.trim(), timeStamp()), projectsForSort(state.projects, u.named), board.boardToday())
    .then((result) => ({ result }), (error) => ({ error }));
  for (let line = 1; line < 3; line += 1) {
    await wait(LINE_MS);
    if (run !== updateRun) return;
    u.line = line;
    drawUpdate();
  }
  const { result, error } = await asked;
  if (run !== updateRun) return;
  if (error) {
    Object.assign(u, { phase: 'form', error: error.message });
    return drawUpdate('#up-text');
  }
  Object.assign(u, { phase: 'review', changes: changesFrom(result, state.projects, text, u.named), messages: result.messages || [],
    notice: result.notice || '' });
  drawUpdate();
}

// "Read it again": the president named something that isn't on the board, so the same text is
// sorted once more with that project in the list. It still isn't added until they apply.
function readAgain() {
  const u = state.update;
  const name = (u?.name || '').trim();
  if (!u || u.phase !== 'review' || !name) return;
  u.named = name;
  readUpdate(u.raw, u.from);
}

// What Slack brought in goes through the same review.
function reviewSlack() {
  const inbox = state.slackInbox;
  if (!inbox?.text) return;
  state.update = { ...newUpdate('Slack'), missing: inbox.missing || [] };
  readUpdate(inbox.text, 'Slack');
}

function applyUpdate() {
  const u = state.update;
  if (!u || u.phase !== 'review') return;
  const count = u.changes.some((c) => c.on) ? board.applyUpdate(u.changes, u.from === 'Slack' ? 'Slack' : 'Your update') : 0;
  if (u.from === 'Slack') board.markSlackSeen(); // reviewed, so the next read only brings what's new
  closeModal();
  render();
  toast(count ? `Updated ${count} thing${count === 1 ? '' : 's'}.` : 'Nothing changed.', Boolean(count));
}

// "Move it there": the wrong-event check found a better home for this change.
function moveChange(index) {
  const change = state.update?.changes[Number(index)];
  const to = change && board.findProject(change.check?.event_id);
  if (!to) return;
  const same = to.steps.find((s) => s.title.toLowerCase() === change.title.toLowerCase());
  // The server found that project named in the quote, so the change is no longer a guess.
  Object.assign(change, { project: to.id, projectName: to.short || to.name, step: same ? same.id : null,
    before: same ? change.before : null, check: null, unnamed: false, on: true });
  drawUpdate();
}

// One entry per data-* attribute on a button. `value` is the attribute's value.
const clicks = {
  go,
  act,
  addSpot: oneTap(board.addSpotted),
  skipSpot: oneTap(board.skipSpotted),
  answer: oneTap((i) => board.answer(Number(i))),
  undo() {
    const drafted = Boolean(state.reply); // a drafted message is about the change being undone
    if (board.undo()) {
      if (drafted) closeModal();
      render();
      toast('Undone.');
    }
  },
  newProject: openNewProject,
  when(value) { state.draft.when = value; drawDraft(); },
  breakDown: breakDownDraft,
  manualSteps,
  npBack() { breakRun += 1; Object.assign(state.draft, { phase: 'form', error: '' }); drawDraft('#np-name'); },
  delStep(value) { state.draft.steps.splice(Number(value), 1); drawDraft(); },
  npAdd: addProject,
  addUpdate: openUpdate,
  upRead() { readUpdate(state.update.text, 'your update'); },
  upSlack: reviewSlack,
  upBack() { updateRun += 1; Object.assign(state.update, { phase: 'form', error: '' }); drawUpdate('#up-text'); },
  upToggle(value) { const change = state.update.changes[Number(value)]; change.on = !change.on; drawUpdate(); },
  upPick(value) {
    const [index, choice = ''] = value.split('|');
    state.update.changes[Number(index)].picked = choice || null;
    drawUpdate();
  },
  upMove: moveChange,
  upAgain: readAgain,
  upApply: applyUpdate,
  copyReply,
  startOver() { state.confirmClear = true; render(); },
  keep() { state.confirmClear = false; render(); },
  clear(value) {
    slackRun += 1;
    state.slackBusy = false;
    board.useBoard(value === 'sample' ? board.sampleBoard() : board.emptyBoard());
    state.page = 'overview';
    render();
    toast(value === 'sample' ? 'Sample club loaded.' : 'Board cleared.');
  },
  close: closeModal,
  panel(value) { state.panel = value; render(); },
  sync() { syncSlack(true); },
  slackHelp() { showModal(slackHelpHtml()); },
};

// ---------- events ----------

document.addEventListener('click', (e) => {
  if (e.target.id === 'shade') return closeModal();
  const button = e.target.closest('button');
  if (!button) return;
  const action = Object.keys(button.dataset).find((name) => clicks[name]);
  if (action) clicks[action](button.dataset[action]);
});

const DRAFT_FIELDS = { 'np-name': 'name', 'np-note': 'note', 'np-d1': 'd1', 'np-d2': 'd2' };

document.addEventListener('input', (e) => {
  const { id, value, dataset } = e.target;
  if (id === 'code') saveCode(value);
  if (state.draft && DRAFT_FIELDS[id]) state.draft[DRAFT_FIELDS[id]] = value;
  if (state.update && id === 'up-text') state.update.text = value;
  if (state.update && id === 'up-name') state.update.name = value;
  if (state.reply && id === 'reply-text') state.reply.text = value;
  if (state.draft && dataset.stepTitle !== undefined) state.draft.steps[Number(dataset.stepTitle)].title = value;
});

document.addEventListener('change', (e) => {
  const { value, dataset } = e.target;
  if (state.draft && dataset.stepOwner !== undefined) {
    state.draft.steps[Number(dataset.stepOwner)].owner = value;
    drawDraft();
  }
});

document.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!state.draft || !('addStep' in e.target.dataset)) return;
  const title = e.target.querySelector('input').value.trim();
  if (!title) return;
  state.draft.steps.push({ title, due: null, owner: '', why: '', tag: null, source: null });
  drawDraft('#np-new-step');
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('shade').hidden) closeModal();
  if (e.key === 'Enter' && e.target?.id === 'up-name') readAgain(); // naming the new project, then Return
});

onOtherTab(() => {
  slackRun += 1; // a read that's still running belongs to the old board
  state.slackBusy = false;
  closeModal();
  loadBoard();
  render();
});

loadBoard();
if (typeof location !== 'undefined') {
  window.addEventListener('hashchange', () => { if (location.hash.slice(1) !== state.page) go(location.hash.slice(1)); });
  if (location.hash) go(location.hash.slice(1));
}
render();
slackReady().then((ready) => {
  state.slackOn = ready;
  if (ready && Date.now() - (state.slackAt || 0) > HOUR) syncSlack();
  else $('top').innerHTML = topHtml();
});
