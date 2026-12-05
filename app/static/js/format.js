// Small helpers for turning data into text on the page.

// `cls` is the CSS class for the status colour.
export const STATUS = {
  not_started: { label: 'Not started', cls: 'open', mark: '' },
  asked: { label: 'Asked', cls: 'wait', mark: '' },
  confirmed: { label: 'Confirmed', cls: 'ok', mark: '✓' },
  done: { label: 'Done', cls: 'done', mark: '✓' },
  needs_you: { label: 'Needs you', cls: 'no', mark: '!' },
};
// Needs you isn't in the menu: it's only set when there's a decision to make.
export const MENU_STATUSES = ['not_started', 'asked', 'confirmed', 'done'];

// Everything typed or pasted goes through esc() before it reaches the page.
export function esc(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// The order of tasks on a card: what needs doing first, what's finished last.
export const STATUS_ORDER = ['needs_you', 'asked', 'not_started', 'confirmed', 'done'];

export function clip(text) {
  return text.length > 70 ? text.slice(0, 68) + '…' : text;
}

export function realToday() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

const noon = (iso) => new Date(iso + 'T12:00:00');

export function dateLabel(iso) {
  if (!iso) return 'No date';
  return noon(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export const daysBetween = (from, to) => (from && to ? Math.round((noon(to) - noon(from)) / 864e5) : 0);

// "Fri 9:02", the way an answer or a note is dated.
export function timeStamp() {
  return clockTime(Date.now(), true);
}

// "9:02", with the weekday if it wasn't today: "Thu 21:10".
export function clockTime(ms, withDay = false) {
  const then = new Date(ms);
  const day = withDay || then.toDateString() !== new Date().toDateString();
  return `${day ? then.toLocaleDateString('en-US', { weekday: 'short' }) + ' ' : ''}${then.getHours()}:${String(then.getMinutes()).padStart(2, '0')}`;
}

// The next day a name mentions, such as "Friday mixer". Null if it doesn't.
export function nextWeekday(name, today) {
  const index = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
    .findIndex((day) => new RegExp(`\\b${day}[a-z]*day\\b`, 'i').test(name));
  if (index < 0) return null;
  const day = noon(today);
  day.setDate(day.getDate() + ((index - day.getDay() + 7) % 7));
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

// "2026-12-09T12:00" becomes "Wed 12pm", or "Dec 15" when it's more than a week away.
export function deadlineLabel(deadline, today) {
  const [day, time] = deadline.split('T');
  const left = daysBetween(today, day);
  if (left < 0) return 'Past due';
  const [hour, minute] = (time || '').split(':').map(Number);
  const clock = time ? ` ${hour % 12 || 12}${minute ? ':' + String(minute).padStart(2, '0') : ''}${hour < 12 ? 'am' : 'pm'}` : '';
  if (left === 0) return 'Today' + clock;
  return noon(day).toLocaleDateString('en-US', left <= 7 ? { weekday: 'short' } : { month: 'short', day: 'numeric' }) + clock;
}

// "today", or "on Thu, Dec 3".
export const dayOf = (iso) => (iso === realToday() ? 'today' : `on ${dateLabel(iso)}`);

export function daysLeft(iso, today) {
  if (!iso) return '';
  const days = Math.round((noon(iso) - noon(today)) / 864e5);
  if (days < 0) return ' · past';
  return days === 0 ? ' · today' : days === 1 ? ' · tomorrow' : ` · in ${days} days`;
}

// "Thu" for a day in the coming week, else "Dec 10".
export function shortDay(iso, today) {
  if (!iso) return '';
  const left = daysBetween(today, iso);
  return noon(iso).toLocaleDateString('en-US', left >= 0 && left < 7 ? { weekday: 'short' } : { month: 'short', day: 'numeric' });
}

// "Friday, December 4".
export const longDate = (iso) => noon(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

// "Nov 30".
export const monthDay = (iso) => noon(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

// "2026-12-04T09:02" or a timestamp becomes "9:02".
export function clockOf(value) {
  const then = new Date(value);
  return `${then.getHours()}:${String(then.getMinutes()).padStart(2, '0')}`;
}

// A project's `when`: "Thu, Dec 10", "Nov 30 – Dec 13" or "ASAP".
export function whenLabel(when) {
  if (!when || when.kind === 'asap' || !when.date) return 'ASAP';
  if (when.kind === 'range' && when.end && when.end !== when.date) return `${monthDay(when.date)} – ${monthDay(when.end)}`;
  return dateLabel(when.date);
}
