// Draws the page and connects clicks, typing and keys to board.js.
import * as board from './board.js';
import { esc } from './format.js';
import { slackReady, pullSlack } from './api.js';
import { sidebarHtml, topHtml } from './view-shell.js';
import { overviewHtml } from './view-overview.js';
import { projectHtml } from './view-project.js';
import { rulesHtml, settingsHtml } from './view-pages.js';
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

function showModal(html) {
  if ($('shade').hidden) opener = document.activeElement;
  $('dlg').innerHTML = html;
  $('shade').hidden = false;
  $('dlg').querySelector('button')?.focus();
}

function closeModal() {
  $('shade').hidden = true;
  $('dlg').innerHTML = '';
  state.picking = null;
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
// Reads only, never posts. Sorting what it reads into projects comes with Add update (slice 4),
// so for now the messages wait in slackInbox and the top bar shows when they were read.

const HOUR = 36e5;
let slackRun = 0;

async function syncSlack() {
  if (!state.slackOn || state.slackBusy) return;
  const run = ++slackRun;
  state.slackBusy = true;
  state.slackError = '';
  $('top').innerHTML = topHtml();
  try {
    const { text, links, channels, missing } = await pullSlack();
    if (run !== slackRun) return;
    state.slackAt = Date.now();
    state.slackInbox = { text, links, channels, missing };
  } catch (error) {
    if (run !== slackRun) return;
    state.slackError = error.message || 'Slack couldn\'t be read.';
  }
  state.slackBusy = false;
  render();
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
}

function oneTap(change) {
  return (value) => {
    const message = change(value);
    render();
    toast(message, true);
  };
}

const COMING = 'Coming in the next build.';

// One entry per data-* attribute on a button. `value` is the attribute's value.
const clicks = {
  go,
  act,
  addSpot: oneTap(board.addSpotted),
  skipSpot: oneTap(board.skipSpotted),
  answer: oneTap((i) => board.answer(Number(i))),
  undo() {
    if (board.undo()) {
      render();
      toast('Undone.');
    }
  },
  newProject() { toast(COMING); },
  addUpdate() { toast(COMING); },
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
  sync: syncSlack,
};

// ---------- events ----------

document.addEventListener('click', (e) => {
  if (e.target.id === 'shade') return closeModal();
  const button = e.target.closest('button');
  if (!button) return;
  const action = Object.keys(button.dataset).find((name) => clicks[name]);
  if (action) clicks[action](button.dataset[action]);
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'code') saveCode(e.target.value);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('shade').hidden) closeModal();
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
