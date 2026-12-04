// Keeps the board in this browser. It never leaves this computer, and other browsers can't see it.
const KEY = 'docket-board';
const VERSION = 1; // raise this if the saved shape changes, so an old board isn't misread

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
