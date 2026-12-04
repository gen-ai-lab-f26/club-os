// Every "smart" call goes through this file. The rest of the app doesn't know how sorting works.
import { keywordSort } from './keyword-sorter.js';
import { STATUS } from './format.js';
import { fullDetail } from './state.js';
import { readCode } from './storage.js';

export const SORTER_LABEL = 'Sorted by AI through OpenRouter';

const keyOf = (label) => Object.keys(STATUS).find((key) => STATUS[key].label === label);

// Only what the sorter needs. Quotes and history stay in the browser.
function toRequest(text, events) {
  return {
    text,
    events: events.map((event) => ({
      id: event.id,
      name: event.name,
      date: event.date || null,
      keywords: event.keywords || [],
      tasks: event.tasks.map((t) => ({ id: t.id, name: t.task, status: STATUS[t.status].label, detail: fullDetail(t) })),
    })),
  };
}

// The server's answer in the shape the review step uses. New events become updates to 'new'.
function fromResponse({ messages, updates, new_events: newEvents, notice }) {
  const find = (quote) => messages.find((m) => m.id === quote.message_id);
  return {
    messages,
    notice,
    updates: [
      ...updates.map((u) => ({
        event: u.event_id,
        new_event: null,
        taskId: u.task_id,
        task: u.task_name,
        status: keyOf(u.new_status),
        conflict: u.conflict,
        detail: u.detail,
        change: u.change,
        decision: u.decision,
        quotes: u.quotes.map(find),
      })),
      ...newEvents.map((e) => ({
        event: 'new',
        new_event: e.name,
        task: e.task_name,
        status: 'not_started',
        detail: e.detail,
        change: e.task_name ? `Starts with ${e.task_name}` : '',
        decision: null,
        quotes: e.messages.map(find),
      })),
    ],
  };
}

/**
 * Sort a pasted chat into events.
 *
 * text:   the whole pasted chat
 * events: the events in state.js
 *
 * Resolves to { messages, updates, notice }. Messages that no update quotes are small talk and
 * show under Skipped. `notice` says when keyword rules were used or a suggestion was left out.
 * Rejects with an Error the president can read when the chat itself is the problem.
 */
export async function sortChat(text, events) {
  let response;
  try {
    response = await fetch('/api/sort', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Access-Code': encodeURIComponent(readCode()) },
      body: JSON.stringify(toRequest(text, events)),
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
