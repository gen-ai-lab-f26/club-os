// Every "smart" call goes through this file. The rest of the app doesn't know how sorting works.
import { keywordSort } from './keyword-sorter.js';
import { STATUS } from './format.js';
import { readCode } from './storage.js';

export const SORTER_LABEL = 'Sorted by AI through OpenRouter';

// A task's detail with what was added by hand. Same as the old state.js; slice 4 replaces both.
function taskDetail({ detail, added }) {
  if (!detail || !added) return detail || added || '';
  return `${detail}${/[.!?。！？]$/.test(detail) ? '' : '.'} ${added}`;
}

const keyOf = (label) => Object.keys(STATUS).find((key) => STATUS[key].label === label);

// Only what the sorter needs. Quotes and history stay in the browser.
function toRequest(text, events, now = null) {
  return {
    text,
    now,
    events: events.map((event) => ({
      id: event.id,
      name: event.name,
      date: event.date || null,
      keywords: event.keywords || [],
      tasks: event.tasks.map((t) => ({ id: t.id, name: t.task, status: STATUS[t.status].label, detail: taskDetail(t) })),
    })),
  };
}

// The server's answer in the shape the review step uses. New events become updates to 'new'.
function fromResponse({ messages, updates, new_events: newEvents, dates = [], notice }) {
  const find = (quote) => messages.find((m) => m.id === quote.message_id);
  const read = (u, newEvent) => ({
    event: u.event_id,
    new_event: newEvent,
    taskId: u.task_id,
    task: u.task_name,
    status: keyOf(u.new_status),
    conflict: u.conflict,
    detail: u.detail,
    change: u.change,
    decision: u.decision,
    deadline: u.deadline,
    choices: u.choices,
    check: u.check,
    quotes: u.quotes.map(find),
  });
  return {
    messages,
    notice,
    dates: [
      ...dates.map((d) => ({ event: d.event_id, date: d.date, check: d.check, quote: find(d.date_quote) })),
      ...newEvents.filter((e) => e.date).map((e) => ({ event: 'new', name: e.name, date: e.date, quote: find(e.date_quote) })),
    ],
    updates: [
      ...updates.map((u) => read(u, null)),
      // An event with no tasks comes from the keyword rules. Its messages are filed as they are.
      ...newEvents.flatMap((e) => (e.tasks.length ? e.tasks.map((t) => read(t, e.name))
        : [{ event: 'new', new_event: e.name, task: null, quotes: e.messages.map(find) }])),
    ],
  };
}

const headers = () => ({ 'Content-Type': 'application/json', 'X-Access-Code': encodeURIComponent(readCode()) });

// True if the server has a Slack token.
export async function slackReady() {
  try {
    const response = await fetch('/api/slack', { method: 'GET', headers: headers() });
    return response.ok && (await response.json()).on;
  } catch {
    return false;
  }
}

// Recent Slack messages: { text, links, channels, missing }. The text looks like a pasted chat.
// Only reads, never posts.
export async function pullSlack() {
  let response;
  let body;
  try {
    response = await fetch('/api/slack', { method: 'POST', headers: headers(), body: '{}', signal: AbortSignal.timeout(40000) });
    body = await response.json();
  } catch {
    throw new Error('Docket\'s server couldn\'t be reached. Nothing was changed.');
  }
  if (!response.ok) throw Object.assign(new Error(body.detail), { needsCode: response.status === 401 });
  return body;
}

/**
 * Sort a pasted chat into events.
 *
 * text:   the whole pasted chat
 * events: the events in state.js
 * now:    today, so "Thursday" can become a date
 *
 * Resolves to { messages, updates, dates, notice }. Messages that no update quotes are small talk and
 * show under Skipped. `notice` says when keyword rules were used or a suggestion was left out.
 * Rejects with an Error the president can read when the chat itself is the problem.
 */
export async function sortChat(text, events, now) {
  let response;
  try {
    response = await fetch('/api/sort', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(toRequest(text, events, now)),
      signal: AbortSignal.timeout(70000), // the server makes up to two 30-second requests
    });
    if (response.ok) return fromResponse(await response.json());
  } catch (error) {
    console.warn('Sorting on the server failed:', error);
  }
  if (response?.status === 401) throw Object.assign(new Error((await response.json()).detail), { needsCode: true });
  if (response?.status === 413) throw new Error((await response.json()).detail);
  return {
    ...keywordSort(text, events),
    notice: 'Docket\'s server couldn\'t sort this, so this used keyword rules instead. Check it carefully.',
  };
}

/**
 * Sort an update (a pasted chat, meeting notes, a typed note or what Slack brought in) into the
 * board's projects. `events` comes from projectsForSort() in update.js.
 *
 * Resolves to the server's answer: { source, notice, updates, new_events, dates, skipped, messages }.
 * The server checks every quote against the chat and falls back to keyword rules itself, so this
 * only rejects when the server can't be reached or refuses. Nothing on the board changes here.
 */
export async function sortUpdate(text, events, now) {
  let response;
  let body;
  try {
    response = await fetch('/api/sort', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ text, events, now }),
      signal: AbortSignal.timeout(70000), // the server makes up to two 30-second requests
    });
    body = await response.json();
  } catch {
    throw new Error('Docket\'s server couldn\'t be reached. Nothing was changed.');
  }
  if (response.status === 401) throw Object.assign(new Error(`${body.detail} Add it in Settings.`), { needsCode: true });
  if (!response.ok) throw new Error(typeof body.detail === 'string' ? body.detail : 'That couldn\'t be read. Nothing was changed.');
  return body;
}

/**
 * Break a new project into steps. Resolves to { type, steps, source, notice }, where source is
 * "ai" or "template". The server checks every step's source and falls back to a template itself,
 * so this only rejects when the server can't be reached or refuses.
 */
export async function breakDown({ name, note, when, rules, past, now }) {
  let response;
  let body;
  try {
    response = await fetch('/api/breakdown', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ name, note, when, rules, past, now }),
      signal: AbortSignal.timeout(70000), // the server makes up to two 30-second requests
    });
    body = await response.json();
  } catch {
    throw new Error('Docket\'s server couldn\'t be reached. Try again, or add the steps yourself.');
  }
  if (response.status === 401) throw Object.assign(new Error(`${body.detail} Add it in Settings.`), { needsCode: true });
  if (!response.ok) throw new Error(typeof body.detail === 'string' ? body.detail : 'That didn\'t work. Try again, or add the steps yourself.');
  return body;
}
