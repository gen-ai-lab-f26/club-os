// What Docket knows right now, and every way it can change. Nothing here touches the page.
// main.js saves the board in the browser after each change. The rest of `state` is only what's on screen.
import { data } from './data.js';
import { clip, deadlineLabel, realToday, timeStamp, STATUS_ORDER } from './format.js';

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
  slackAt: null,       // when Slack was last read
  waiting: null,       // sorted Slack messages the president hasn't applied yet
  today: null,         // only the sample pretends it's another day
  nextId: 1,
  questions: [],       // for the president, picked after a sort. See questions.js
  questionsOn: null,   // the day they were picked
  asked: {},           // question -> the day it was answered or skipped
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
  note: '',            // the quick note
  noting: false,       // the panel shows the quick note, not the paste form
  sorting: '',         // what's happening, while it's happening
  slack: false,        // the server can read from Slack
  slackBusy: '',       // what the Slack refresh is doing right now
  slackError: '',
  visitFrom: 0,        // when the last visit ended
  removing: null,      // the event whose Remove was clicked
  error: '',
  needsCode: false,    // the server asked for an access code
  review: null,        // { messages, notice, changes, names, from }
  undo: null,          // the board before and after an answer
};

const newId = (prefix) => prefix + state.nextId++;

export const currentBoard = () => Object.fromEntries(Object.keys(emptyBoard()).map((key) => [key, state[key]]));

// Switch to a saved, empty or sample board.
export function useBoard(board) {
  Object.assign(state, emptyBoard(), copy(board), { flash: null, menu: null, removing: null, lastDecided: null, undo: null, review: null });
  state.open = openDecisions()[0]?.id ?? null;
  // Boards from before this was saved start counting now.
  for (const task of state.events.flatMap((e) => e.tasks)) task.changedOn ||= boardToday();
}

export const boardToday = () => state.today || realToday();

// Remember the board so one answer can be undone.
export function snapshot() {
  state.undo = { before: copy(currentBoard()) };
}

// Returns false if something else has changed since.
export function undoAnswer() {
  const { before, after } = state.undo;
  state.undo = null;
  if (JSON.stringify(currentBoard()) !== after) return false;
  Object.assign(state, before);
  return true;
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

// Tasks in the order a card shows them, with their real position for the buttons.
export const inOrder = (tasks) => tasks.map((task, i) => ({ task, i }))
  .sort((a, b) => STATUS_ORDER.indexOf(a.task.status) - STATUS_ORDER.indexOf(b.task.status) || a.i - b.i);

// "Wed 12pm" for a task or a decision. The sample club lives on its own day, so compare with that.
export function dueText({ deadline, asOf, due }) {
  if (!deadline) return due && due !== 'New' ? due : '';
  return deadlineLabel(deadline, state.today && asOf === state.today ? state.today : realToday());
}

export function taskDue(task) {
  if (isOpen(task)) return dueText(findDecision(task.decision));
  return task.status === 'confirmed' || task.status === 'done' ? '' : dueText({ deadline: task.deadline, asOf: task.asOf });
}

// A chat changed it since the president's last visit.
export const isUpdated = (task) => Boolean(task.fromChat) && task.changedAt > state.visitFrom;

// Where a quote came from: the message plus its chat.
export function readProof(proof) {
  const chat = state.chats[proof.chat];
  return { chat, message: chat.messages[proof.index] };
}

// ---------- what the president says ----------

export const TOLD = 'You said it\'s confirmed.';

// An answer is a source, like a message in a chat. Returns the quote that points to it.
export function addSource(text) {
  const chat = newId('you');
  state.chats[chat] = { title: 'You', mine: true, pastedOn: realToday(), messages: [{ id: 1, who: 'You', time: timeStamp(), text }] };
  return { chat, index: 0 };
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
  state.removing = null;
  if (state.waiting) {
    state.waiting.updates = state.waiting.updates.filter((u) => u.event !== id);
    state.waiting.dates = state.waiting.dates.filter((d) => d.event !== id);
    state.review = null;
  }
  if (!openDecisions().some((d) => d.id === state.open)) state.open = openDecisions()[0]?.id ?? null;
  return event;
}

export function addTask(event, name) {
  const task = { id: newId('task'), task: name, status: 'not_started', detail: '', changedOn: boardToday() };
  event.tasks.push(task);
  return task;
}

// Every status change is kept, with the quotes behind it or a note that the president did it.
export function setStatus(task, status, proof) {
  task.status = status;
  task.changedOn = boardToday();
  delete task.conflict;
  delete task.choices;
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
  state.undo = null;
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

// One entry in `changes` per task change, per event date and per message that changed nothing.
// `to` is where it goes: an event's ID, 'new' or 'skip'. Nothing on the board moves until applyReview().
// `from` says where the messages came from: { source, mine, slack, now, question }.
export function startReview({ messages, updates, notice, dates = [] }, from = { source: state.source }) {
  const old = (message) => Boolean(from.slack) && readBefore(message);
  const changes = updates.map((update) => {
    const known = update.quotes.every(old) || (update.task && alreadyKnown(taskFor(findEvent(update.event), update), update.quotes));
    return { update, messages: update.quotes, to: known ? 'skip' : update.event, newName: update.new_event, check: update.check };
  });
  for (const { event, name, date, quote, check } of dates) {
    if (!old(quote)) changes.push({ date, messages: [quote], to: event, newName: name || null, check });
  }
  for (const message of messages) {
    if (!changes.some((c) => c.messages.some((m) => m.id === message.id))) changes.push({ messages: [message], to: 'skip', newName: null });
  }
  changes.forEach((change) => { change.was = change.to; });
  // A second Slack pull repeats most of the first one. Don't show those again.
  const shown = changes.filter((c) => c.to !== 'skip' || !c.messages.every(old));
  const lastId = (change) => Math.max(...change.messages.map((m) => m.id));
  shown.sort((a, b) => lastId(a) - lastId(b)); // so the latest message has the last word
  state.review = { messages, notice, changes: shown, names: {}, from };
}

export function moveChange(index, to) {
  const { changes } = state.review;
  const suggested = changes.find((c) => c.to === 'new');
  changes[index].newName = to === 'new' ? (changes[index].newName || suggested?.newName || 'New event') : changes[index].newName;
  changes[index].to = to;
}

// Slack messages that aren't on the board yet. Lines look like "[#events Thu 14:02] Lin: text".
export function countNewLines(text) {
  const read = new Set(Object.values(state.chats).filter((chat) => chat.slack)
    .flatMap((chat) => chat.messages.map((m) => `[${m.time}] ${m.who}: ${m.text}`)));
  return text.split('\n').filter((line) => line.trim() && !read.has(line.trim())).length;
}

const sameQuote = (a, b) => a.who === b.who && a.time === b.time && a.text === b.text;

// True if this task already holds the quote, so pasting the same chat twice changes nothing.
function hasQuote(task, message) {
  const proofs = (task.history || []).flatMap((h) => h.proof || []);
  if (task.decision) proofs.push(...findDecision(task.decision).proof);
  return proofs.some((p) => sameQuote(readProof(p).message, message));
}

// Did the president have the last word on this task?
function presidentSpoke(task) {
  if (isOpen(task)) {
    const { settled } = findDecision(task.decision);
    return Boolean(settled && readProof(settled.proof[0]).chat.mine);
  }
  const last = (task.history || []).slice(-1)[0];
  return Boolean(task.decision || (last && (!last.proof || readProof(last.proof[0]).chat.mine)));
}

// Was this message in an earlier chat? Two Slack pulls on one day share most of their messages.
const readBefore = (message, chat) => Object.entries(state.chats)
  .some(([id, other]) => id !== chat && other.messages.some((m) => sameQuote(m, message)));

function alreadyKnown(task, messages, chat) {
  if (!task) return false;
  // Old messages can't overrule the president. New ones can.
  return messages.every((m) => hasQuote(task, m)) || (presidentSpoke(task) && messages.every((m) => readBefore(m, chat)));
}

const PLACE = /\b(room|venue|location|place)\b|场地|地点|教室/i;

// The task an update is about, or undefined if it's a new one.
export function taskFor(event, update) {
  if (!event) return undefined;
  return event.tasks.find((t) => t.id === update.taskId)
    || event.tasks.find((t) => t.task.toLowerCase() === update.task.toLowerCase())
    // Moved here by the president: one event's "Room" is another's "Venue".
    || (update.event !== event.id && PLACE.test(update.task) ? event.tasks.find((t) => PLACE.test(t.task)) : undefined);
}

// What an update does to a task's status. Only the president closes a decision.
export function nextStatus(task, update) {
  if ((task && isOpen(task)) || update.decision) return 'needs_you';
  // Needs you without a decision has nothing to decide.
  return update.status === 'needs_you' ? 'asked' : update.status;
}

export const settles = (update) => update.status === 'confirmed' || update.status === 'done';

// `moved` means the president put it here, so it counts even if it looks like old news.
function applyUpdate(event, update, messages, chat, moved) {
  let task = taskFor(event, update);
  if (!moved && alreadyKnown(task, messages, chat)) return null;
  const { mine, now, source } = state.review.from;
  const proof = messages.map((m) => ({ chat, index: m.id - 1 }));
  task ||= addTask(event, update.task);
  task.fromChat = !mine;
  task.changedAt = Date.now();
  if (update.deadline) Object.assign(task, { deadline: update.deadline, asOf: now });

  if (isOpen(task)) {
    // The chat just adds to it, so keep the original detail.
    const decision = findDecision(task.decision);
    decision.proof.push(...proof);
    task.added = update.detail || task.added;
    task.changedOn = boardToday();
    if (update.deadline) Object.assign(decision, { deadline: update.deadline, asOf: now });
    // If the chat says it's settled, offer that. If a later chat reopens it, take the offer back.
    decision.settled = settles(update) ? { status: update.status, detail: update.detail || clip(messages[0].text), proof } : null;
    return decision.settled ? { settled: decision.id } : {};
  }
  if (update.decision) {
    const decision = {
      due: '', to: messages[0].who || 'them', stakes: `Raised in ${source}.`,
      deadline: update.deadline || null, asOf: now,
      ...copy(update.decision), id: newId('decision'), proof,
    };
    state.decisions.unshift(decision);
    task.decision = decision.id;
    task.detail = update.detail || decision.title;
    setStatus(task, 'needs_you', proof);
    return { decision: decision.id };
  }
  setStatus(task, nextStatus(task, update), proof);
  task.detail = update.detail || clip(messages[0].text);
  if (update.conflict) Object.assign(task, { conflict: true, choices: update.choices || [] });
  return {};
}

// A message with no known task becomes its own task, so it can't overwrite another one.
function fileMessage(event, message, chat) {
  if (event.tasks.some((t) => hasQuote(t, message))) return false;
  const task = addTask(event, 'From ' + (message.who || 'chat'));
  task.detail = clip(message.text);
  task.fromChat = true;
  task.changedAt = Date.now();
  setStatus(task, 'not_started', [{ chat, index: message.id - 1 }]);
  return true;
}

export function applyReview() {
  const { messages, changes, names, from } = state.review;
  const chat = newId('paste');
  state.chats[chat] = { title: from.source, mine: Boolean(from.mine), slack: Boolean(from.slack), pastedOn: realToday(), messages };
  const firstEvents = !state.events.length;
  const added = [];

  const nameOf = (change) => (names[change.newName] ?? change.newName ?? '').trim() || 'New event';
  const eventNamed = (name) => state.events.find((e) => e.name.toLowerCase() === name.toLowerCase());
  const eventFor = (change) => {
    if (change.to !== 'new') return findEvent(change.to);
    const found = eventNamed(nameOf(change));
    if (found) return found;
    const event = addEvent(nameOf(change));
    added.push(event);
    if (!firstEvents) event.suggestedAt = Date.now(); // on an empty board every event is new, so it says nothing
    return event;
  };

  const touched = new Set();
  let newDecision = null;
  let settled = null;
  const touch = (event) => {
    touched.add(event.id);
    delete event.staleSince;
    event.updatedFrom = from.source;
    event.updatedOn = realToday();
  };

  const kept = changes.filter((c) => c.to !== 'skip');
  for (const change of kept.filter((c) => !c.date)) {
    const event = eventFor(change);
    if (change.update?.task) {
      const changed = applyUpdate(event, change.update, change.messages, chat, change.to !== change.was);
      if (changed) touch(event);
      if (changed?.decision) newDecision = changed.decision;
      if (changed?.settled) settled = changed.settled;
    } else {
      for (const message of change.messages) if (fileMessage(event, message, chat)) touch(event);
    }
  }
  for (const change of kept.filter((c) => c.date)) {
    // A date alone doesn't start an event. It fills a gap, unless the president moved it here.
    const event = change.to === 'new' ? eventNamed(nameOf(change)) : findEvent(change.to);
    if (!event || (event.date && change.to === change.was)) continue;
    event.date = change.date;
    event.dateProof = { chat, index: change.messages[0].id - 1 };
    touch(event);
  }

  // In a new event everything is new, so marking each task "Updated" would say nothing.
  for (const task of added.flatMap((event) => event.tasks)) delete task.changedAt;

  state.pastes += from.mine ? 0 : 1;
  if (from.mine) {
    state.note = '';
  } else if (from.slack) {
    state.waiting = null;
  } else {
    state.pastedOn = realToday();
    state.text = '';
  }
  state.review = null;
  const show = newDecision || settled;
  if (show) state.open = show;
  state.flash = show;
  state.view = show ? 'decisions' : 'events';
  return { touched: [...touched], newDecision };
}
