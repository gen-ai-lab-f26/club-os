// What Docket knows right now, and every way it can change. Nothing here touches the page.
// main.js saves the board in the browser after each change. The rest of `state` is only what's on screen.
import { data } from './data.js';
import { clip, realToday } from './format.js';

const copy = (value) => JSON.parse(JSON.stringify(value));

// A board is everything worth keeping after a refresh.
export const emptyBoard = () => ({
  events: [],
  decisions: [],
  chats: {},
  picks: {},           // decision id -> chosen option
  edits: {},           // decision id -> edited reply
  source: '',          // the name of the last chat
  pastes: 0,
  pastedOn: null,      // the date of the last paste
  today: null,         // only the sample pretends it's another day
  nextId: 1,
  setup: null,         // adding the first events: null, then 'adding', then 'done'
});

export const sampleBoard = () => ({
  ...emptyBoard(),
  events: copy(data.events),
  decisions: copy(data.decisions),
  chats: copy(data.chats),
  source: data.sample.source,
  today: data.today,
});

export const state = {
  ...sampleBoard(),

  // what's on screen
  view: 'decisions',   // or 'events'
  open: data.decisions[0]?.id ?? null, // the decision that's unfolded
  flash: null,         // the decision to highlight
  menu: null,          // the open status menu, as "eventId:taskIndex"
  lastDecided: null,   // for Undo

  // the paste panel
  text: '',
  sorting: false,
  error: '',
  needsCode: false,    // the server asked for an access code
  review: null,        // { messages, updates, notice, rows, names }
};

const newId = (prefix) => prefix + state.nextId++;

export const currentBoard = () => Object.fromEntries(Object.keys(emptyBoard()).map((key) => [key, state[key]]));

// Switch to a saved, empty or sample board.
export function useBoard(board) {
  Object.assign(state, emptyBoard(), copy(board), { flash: null, menu: null, lastDecided: null, review: null });
  state.open = openDecisions()[0]?.id ?? null;
}

// ---------- looking things up ----------

export const findEvent = (id) => state.events.find((event) => event.id === id);
export const findDecision = (id) => state.decisions.find((decision) => decision.id === id);

export function placeOf(decisionId) {
  for (const event of state.events) {
    const task = event.tasks.find((t) => t.decision === decisionId);
    if (task) return { event, task };
  }
  return null;
}

// Still waiting on the president. Removing an event removes its decisions too.
export const isOpen = (task) => Boolean(task.decision) && findDecision(task.decision).chosen === undefined;
export const openDecisions = () => state.decisions.filter((d) => d.chosen === undefined && placeOf(d.id));

// A task's detail, plus the latest thing a chat added to its open decision.
export function fullDetail({ detail, added }) {
  if (!detail || !added) return detail || added || '';
  return `${detail}${/[.!?。！？]$/.test(detail) ? '' : '.'} ${added}`;
}

// Where a quote came from: the message plus its chat.
export function readProof(proof) {
  const chat = state.chats[proof.chat];
  return { chat, message: chat.messages[proof.index] };
}

// ---------- events and tasks ----------

// A new board asks for this week's events before the first paste.
export const needsSetup = () => state.setup === 'adding' || (!state.setup && !state.events.length && !state.pastes);

export function addEvent(name, date = null) {
  const event = { id: newId('event'), name, date, source: null, mine: true, tasks: [] };
  state.events.push(event);
  return event;
}

export function removeEvent(id) {
  const event = findEvent(id);
  state.events = state.events.filter((e) => e !== event);
  if (!openDecisions().some((d) => d.id === state.open)) state.open = openDecisions()[0]?.id ?? null;
  return event;
}

export function addTask(event, name) {
  const task = { id: newId('task'), task: name, status: 'not_started', detail: '' };
  event.tasks.push(task);
  return task;
}

// Every status change is kept, with the quotes behind it or a note that the president did it.
function setStatus(task, status, proof) {
  task.status = status;
  (task.history ||= []).push({ status, proof });
}

export function setStatusByHand(task, status) {
  setStatus(task, status, null);
  task.fromChat = false;
}

// ---------- decisions ----------

function close(id, chosen, { status, detail, proof = null }) {
  const decision = findDecision(id);
  const { task } = placeOf(id);
  decision.chosen = chosen;
  decision.before = { detail: task.detail, added: task.added, history: copy(task.history || []) };
  setStatus(task, status, proof);
  task.detail = detail;
  task.added = '';
  state.lastDecided = id;
  state.open = openDecisions()[0]?.id ?? null;
}

// The president agrees that the chat already settled it, so the chat's quotes are the proof.
export function acceptSettled(id) {
  close(id, 'settled', findDecision(id).settled);
}

export function decide(id) {
  const decision = findDecision(id);
  const option = decision.options[state.picks[id]];
  // Copying a reply doesn't mean anyone has agreed yet, so the default is asked.
  const result = option.result || { status: 'asked', detail: 'You chose: ' + option.label };
  close(id, state.picks[id], result);
}

// Used by both Undo and Reopen.
export function reopen(id) {
  const decision = findDecision(id);
  const { task } = placeOf(id);
  task.status = 'needs_you';
  task.detail = decision.before.detail;
  task.added = decision.before.added;
  task.history = decision.before.history;
  delete decision.chosen;
  delete decision.before;
  state.lastDecided = null;
  state.open = id;
  state.view = 'decisions';
}

// ---------- reviewing a sorted chat ----------

// One row per message and destination. Nothing changes until applyReview().
export function startReview({ messages, updates, notice }) {
  const rows = [];
  for (const message of messages) {
    const mine = updates.filter((u) => u.quotes.some((q) => q.id === message.id));
    if (!mine.length) rows.push({ message, updates: [], to: 'skip', newName: null });
    for (const update of mine) {
      const same = rows.find((r) => r.message === message && r.to === update.event && r.newName === update.new_event);
      if (same) same.updates.push(update);
      else rows.push({ message, updates: [update], to: update.event, newName: update.new_event });
    }
  }
  state.review = { messages, updates, notice, rows, names: {} };
}

export function moveRow(index, to) {
  const { rows } = state.review;
  const suggested = rows.find((r) => r.to === 'new');
  rows[index].newName = to === 'new' ? (suggested ? suggested.newName : 'New thread') : null;
  rows[index].to = to;
}

const sameQuote = (a, b) => a.who === b.who && a.time === b.time && a.text === b.text;

// True if this task already holds the quote, so pasting the same chat twice changes nothing.
function hasQuote(task, message) {
  const proofs = (task.history || []).flatMap((h) => h.proof || []);
  if (task.decision) proofs.push(...findDecision(task.decision).proof);
  return proofs.some((p) => sameQuote(readProof(p).message, message));
}

function applyUpdate(event, update, messages, chat) {
  let task = event.tasks.find((t) => t.id === update.taskId)
    || event.tasks.find((t) => t.task.toLowerCase() === update.task.toLowerCase());
  if (task && messages.every((m) => hasQuote(task, m))) return null;
  const proof = messages.map((m) => ({ chat, index: m.id - 1 }));
  task ||= addTask(event, update.task);
  task.fromChat = true;

  if (isOpen(task)) {
    // Only the president closes a decision. The chat just adds to it, so keep the original detail.
    const decision = findDecision(task.decision);
    decision.proof.push(...proof);
    task.added = update.detail || task.added;
    // If the chat says it's settled, offer that. If a later chat reopens it, take the offer back.
    const settles = update.status === 'confirmed' || update.status === 'done';
    decision.settled = settles ? { status: update.status, detail: update.detail || clip(messages[0].text), proof } : null;
    if (settles) return { settled: decision.id };
  } else if (update.decision) {
    const decision = {
      due: 'New', to: messages[0].who || 'them', stakes: `Raised in ${state.source}.`,
      ...copy(update.decision), id: newId('decision'), proof,
    };
    state.decisions.unshift(decision);
    task.decision = decision.id;
    task.detail = update.detail || decision.title;
    setStatus(task, 'needs_you', proof);
    return { decision: decision.id };
  } else {
    // Needs you without a decision has nothing to decide, for example after moving a message.
    setStatus(task, update.status === 'needs_you' ? 'asked' : update.status, proof);
    task.detail = update.detail || clip(messages[0].text);
  }
  return {};
}

// A message with no known task becomes its own task, so it can't overwrite another one.
function fileMessage(event, message, chat) {
  if (event.tasks.some((t) => hasQuote(t, message))) return false;
  const task = addTask(event, 'From ' + (message.who || 'chat'));
  task.detail = clip(message.text);
  task.fromChat = true;
  setStatus(task, 'not_started', [{ chat, index: message.id - 1 }]);
  return true;
}

export function applyReview() {
  const { messages, updates, rows, names } = state.review;
  const chat = newId('paste');
  state.chats[chat] = { title: state.source, pastedOn: realToday(), messages };

  const eventFor = (row) => {
    if (row.to !== 'new') return findEvent(row.to);
    const name = (names[row.newName] ?? row.newName).trim() || 'New thread';
    return state.events.find((e) => e.name.toLowerCase() === name.toLowerCase()) || addEvent(name);
  };

  const touched = new Set();
  let newDecision = null;
  let settled = null;
  const touch = (event) => {
    touched.add(event.id);
    delete event.staleSince;
    event.updatedFrom = state.source;
    event.updatedOn = realToday();
  };

  for (const update of updates.filter((u) => u.task)) {
    // Usually one event. More only if the president split the quotes up.
    const byEvent = new Map();
    for (const row of rows.filter((r) => r.to !== 'skip' && r.updates.includes(update))) {
      const event = eventFor(row);
      byEvent.set(event, [...(byEvent.get(event) || []), row.message]);
    }
    for (const [event, quoted] of byEvent) {
      const changed = applyUpdate(event, update, quoted, chat);
      if (changed) touch(event);
      if (changed?.decision) newDecision = changed.decision;
      if (changed?.settled) settled = changed.settled;
    }
  }
  for (const row of rows.filter((r) => r.to !== 'skip' && !r.updates.some((u) => u.task))) {
    const event = eventFor(row);
    if (fileMessage(event, row.message, chat)) touch(event);
  }

  state.pastes += 1;
  state.pastedOn = realToday();
  state.review = null;
  state.text = '';
  const show = newDecision || settled;
  if (show) state.open = show;
  state.flash = show;
  state.view = show ? 'decisions' : 'events';
  return { touched: [...touched], newDecision };
}
