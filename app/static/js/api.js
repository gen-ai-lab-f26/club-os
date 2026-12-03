// Every "smart" call goes through this file. The rest of the app doesn't know how sorting works.
import { keywordSort } from './keyword-sorter.js';

// Shown next to the Sort button, so nobody mistakes the stand-in for AI.
export const SORTER_LABEL = 'Keyword sorting, no AI yet';

/**
 * Sort a pasted chat into events.
 *
 * text:   the whole pasted chat
 * events: [{ id, name, date, tasks: [{ task, status, detail }] }]
 *
 * Resolves to:
 * {
 *   messages: [{ id, who, time, text }],     every message, in order
 *   updates: [{                              one per task the chat changes
 *     event: an event id or 'new',  new_event: name when event is 'new',
 *     task, status, detail,
 *     change: optional short line for the review step,
 *     decision: null or { title, why, options: [{ label, consequence, draft }] },
 *     quotes: [messages that prove it]
 *   }]
 * }
 * Messages that no update quotes are treated as small talk.
 * Rejects with an Error whose message can be shown to the president.
 */
export async function sortChat(text, events) {
  await new Promise((done) => setTimeout(done, 900)); // so the "Sorting" step is visible
  return keywordSort(text, events);

  // Tomorrow, replace the two lines above with:
  //
  // const response = await fetch('/api/sort', {
  //   method: 'POST',
  //   headers: { 'Content-Type': 'application/json' },
  //   body: JSON.stringify({ chat: text, events }),
  // });
  // const result = await response.json();
  // if (!response.ok) throw new Error(result.error || 'Sorting failed. Nothing was changed.');
  // return result;
}
