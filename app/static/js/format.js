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

// "today", or "on Thu, Dec 3".
export const dayOf = (iso) => (iso === realToday() ? 'today' : `on ${dateLabel(iso)}`);

export function daysLeft(iso, today) {
  if (!iso) return '';
  const days = Math.round((noon(iso) - noon(today)) / 864e5);
  if (days < 0) return '';
  return days === 0 ? ' · today' : days === 1 ? ' · tomorrow' : ` · in ${days} days`;
}
