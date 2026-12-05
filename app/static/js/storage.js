// Keeps the board in this browser. It never leaves this computer, and other browsers can't see it.
const KEY = 'docket-board';
const VERSION = 2; // v2: projects and steps. Raise this if the saved shape changes, so an old board isn't misread

export function readBoard() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return saved?.version === VERSION ? saved.board : null;
  } catch {
    return null; // storage is off, or what's there can't be read
  }
}

// Returns false if the browser wouldn't save it, for example because storage is full or off.
export function writeBoard(board) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ version: VERSION, board }));
    return true;
  } catch {
    return false;
  }
}

// Runs when another tab changes the board, so two tabs can't overwrite each other.
export function onOtherTab(callback) {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY || e.key === null) callback();
  });
}

// The access code for the online version. Kept apart from the board, so Start over doesn't forget it.
let code = null;

export function readCode() {
  try {
    code ??= localStorage.getItem('docket-code');
  } catch { /* storage is off, so it only lasts until a refresh */ }
  return code || '';
}

export function saveCode(value) {
  code = value.trim();
  try {
    localStorage.setItem('docket-code', code);
  } catch { /* same */ }
}

// When the last visit ended, so the page can mark what changed since. An hour away ends a visit.
const VISIT = 'docket-visit';
const HOUR = 36e5;
let visit = null;

export function startVisit() {
  const now = Date.now();
  try {
    visit = JSON.parse(localStorage.getItem(VISIT));
  } catch { /* treat it as a first visit */ }
  if (!visit?.seen) visit = { from: now, seen: now };
  else if (now - visit.seen > HOUR) visit.from = visit.seen;
  return visit.from;
}

export function stillHere() {
  visit.seen = Date.now();
  try {
    localStorage.setItem(VISIT, JSON.stringify(visit));
  } catch { /* storage is off, so nothing is marked next time */ }
}
