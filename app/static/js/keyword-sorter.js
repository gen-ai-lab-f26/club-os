// Stand-in for the model: matches keywords and the sample rules in data.js.
// It only really understands the sample chat. api.js is the only file that uses it.
import { data } from './data.js';

const LINE = /^\s*\[([^\]]+)\]\s*([^:：]+?)\s*[:：]\s*(.*)$/;

// "[time] name: text" starts a message. Any other line continues the message above it.
export function parseChat(text) {
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  const recognised = lines.some((line) => LINE.test(line));
  const messages = [];
  for (const line of lines) {
    const match = line.match(LINE);
    if (match) messages.push({ time: match[1], who: match[2], text: match[3] });
    else if (recognised && messages.length) messages[messages.length - 1].text += '\n' + line.trim();
    else messages.push({ time: '', who: '', text: line.trim() });
  }
  return messages.map((message, i) => ({ id: i + 1, ...message }));
}

function findEvent(text, events) {
  const low = text.toLowerCase();
  const match = events.find((event) => {
    const nameWords = event.name.toLowerCase().split(/\s+/).filter((word) => word.length > 3 && word !== 'with');
    return [...(event.keywords || []), ...nameWords].some((word) => low.includes(word));
  });
  if (match) return match;
  return data.newEventWords.test(text) ? 'new' : null;
}

export function keywordSort(text, events) {
  const messages = parseChat(text);
  const updates = [];
  for (const message of messages) {
    const event = findEvent(message.text, events);
    if (!event) continue;
    const rule = data.sortRules.find((r) => r.match.test(message.text)
      && (r.event === (event.id || event) || r.new_event === event.name));
    updates.push({
      event: event.id || 'new',
      new_event: event === 'new' ? (rule ? rule.new_event : 'New thread') : null,
      task: rule ? rule.task : null, // null: file the message as its own task
      status: rule ? rule.status : 'not_started',
      detail: rule ? rule.detail : '',
      change: rule ? rule.change : '',
      decision: (rule && rule.decision) || null,
      quotes: [message],
    });
  }
  return { messages, updates };
}
