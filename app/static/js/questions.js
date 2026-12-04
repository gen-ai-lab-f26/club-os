// Up to three questions for the president after a sort. Fixed rules pick them, so there's no AI here.
// A question is only a pointer, { type, event, task, since }. Its words come from the board.
import { state, addSource, boardToday, findDecision, isOpen, setStatus, snapshot, TOLD } from './state.js';
import { dateLabel, daysBetween, nextWeekday, realToday } from './format.js';

const MOST = 3;
const QUIET_DAYS = 2; // no news for this long is worth a question, and so is the wait before asking again

const questionKey = (q) => `${q.type}:${q.task || q.event}`;

function look(q) {
  const event = state.events.find((e) => e.id === q.event);
  return { event, task: event?.tasks.find((t) => t.id === q.task) };
}

// Would an answer still change the board? It may have been settled since the question was picked.
function stillOpen(q) {
  const { event, task } = look(q);
  if (!event || (q.task && !task)) return false;
  if (q.type === 'date') return !event.date;
  if (q.type === 'conflict') return task.status === 'asked' && Boolean(task.conflict);
  return isWaiting(task) && task.changedOn === q.since;
}

function isWaiting(task) {
  if (isOpen(task)) return !findDecision(task.decision).settled;
  return task.status === 'asked' && !task.conflict;
}

// Conflicts first, then missing dates, then tasks with no news. The soonest event first within each.
export function chooseQuestions() {
  const today = boardToday();
  const found = [];
  for (const event of state.events.filter((e) => !e.date || e.date >= today)) {
    if (!event.date) found.push({ type: 'date', event: event.id });
    for (const task of event.tasks) {
      if (task.status === 'asked' && task.conflict) found.push({ type: 'conflict', event: event.id, task: task.id });
      else if (isWaiting(task) && daysBetween(task.changedOn, today) >= QUIET_DAYS) {
        found.push({ type: 'quiet', event: event.id, task: task.id, since: task.changedOn });
      }
    }
  }
  const order = ['conflict', 'date', 'quiet'];
  const dateOf = (q) => look(q).event.date || '9999';
  const lately = (q) => state.asked[questionKey(q)] && daysBetween(state.asked[questionKey(q)], today) < QUIET_DAYS;
  state.questions = found.filter((q) => !lately(q))
    .sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || dateOf(a).localeCompare(dateOf(b)))
    .slice(0, MOST);
  state.questionsOn = realToday();
}

// Yesterday's questions are gone, so they can't pile up.
export const openQuestions = () => (state.questionsOn === realToday() ? state.questions.filter(stillOpen) : []);

// ---------- the words ----------

const ASK = { label: 'I\'ll ask them', ask: true };

export function describe(q) {
  const { event, task } = look(q);
  if (q.type === 'date') {
    const day = nextWeekday(event.name, boardToday()); // "Friday mixer" already says it
    return { title: `When is ${event.name}?`, hint: '', input: 'date',
      answers: [...(day ? [{ label: dateLabel(day), date: day }] : []), { label: 'No date yet' }, ASK] };
  }
  const name = `${task.task} for ${event.name}`;
  if (q.type === 'conflict') {
    return { title: `${name}. Which is right?`, hint: 'The chat gives two answers.', input: 'text',
      answers: [...(task.choices || []).map((label) => ({ label })), ASK] };
  }
  const days = daysBetween(q.since, boardToday());
  return { title: `Any news on ${name}?`, hint: `Nothing new for ${days} days.`, input: 'text',
    answers: [{ label: 'It\'s confirmed', confirmed: true }, { label: 'Still waiting' }, ASK] };
}

function draftFor(q) {
  const { event, task } = look(q);
  const last = (task?.history || []).flatMap((h) => h.proof || []).slice(q.type === 'conflict' ? -2 : -1);
  const people = [...new Set(last.map((p) => state.chats[p.chat]).map((chat, i) => !chat.mine && chat.messages[last[i].index].who).filter(Boolean))];
  const hi = people.length ? `Hi ${people.join(' and ')}, ` : 'Hi, ';
  if (q.type === 'date') return `${hi}do we have a date for ${event.name} yet?`;
  if (q.type === 'conflict' && task.choices?.length > 1) return `${hi}which is right for ${event.name}, ${task.choices.join(' or ')}?`;
  return `${hi}any update on ${task.task.toLowerCase()} for ${event.name}?`;
}

// ---------- answering ----------

// Asked or answered, so don't ask again for a while.
export function finish(q) {
  state.asked[questionKey(q)] = boardToday();
  state.questions = state.questions.filter((other) => other !== q);
}

export const skipQuestions = () => openQuestions().forEach(finish);

export function setDate(q, date) {
  snapshot();
  const { event } = look(q);
  event.date = date;
  event.dateProof = addSource(dateLabel(date));
  finish(q);
}

// Returns false if it only opened a draft, so there's nothing to undo yet.
export function answer(q, picked) {
  const { task } = look(q);
  if (picked.ask) {
    q.draft = draftFor(q);
    return false;
  }
  if (picked.date) {
    setDate(q, picked.date);
    return true;
  }
  snapshot();
  if (q.type === 'conflict') {
    setStatus(task, 'confirmed', [addSource(picked.label)]);
    task.detail = picked.label;
    task.fromChat = false;
  } else if (picked.confirmed && isOpen(task)) {
    // Only Mark confirmed closes a decision. This just offers it.
    const proof = [addSource(picked.label)];
    const decision = findDecision(task.decision);
    decision.proof.push(...proof);
    decision.settled = { status: 'confirmed', detail: TOLD, proof };
    task.changedOn = boardToday();
    state.open = decision.id;
  } else if (picked.confirmed) {
    setStatus(task, 'confirmed', [addSource(picked.label)]);
    task.detail = TOLD;
    task.fromChat = false;
  } else if (q.type === 'quiet') {
    (task.history ||= []).push({ status: task.status, proof: [addSource(picked.label)] });
    task.changedOn = boardToday();
  }
  finish(q);
  return true;
}

// A typed answer is sorted like a quick note, so it needs to say what it's about.
export function asNote(q, text) {
  const { event, task } = look(q);
  return `About ${task.task} for ${event.name}. ${text}`;
}
