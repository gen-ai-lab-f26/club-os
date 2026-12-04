// Backup for when the server can't be reached. Uses the sample rules in data.json, so it only
// really understands chats like the sample. app.py has the same logic: change both together.
import { data } from './data.js';
import { clip } from './format.js';

// "[Mon 22:12] Lin: text", all on one line.
const BRACKET = /^\s*\[([^\]]+)\]\s*([^:：]+?)\s*[:：]\s*(.*)$/;
// WeChat on a Mac: "Lin 2026/12/1 22:12" on one line, the message on the next.
const WECHAT = /^\s*(\S.{0,39}?)\s+((?:(?:\d{4}[/-]\d{1,2}[/-]\d{1,2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|(?:\d{4}年)?\d{1,2}月\d{1,2}日|昨天|今天|星期[一二三四五六日天]|周[一二三四五六日]|Yesterday|Today|(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*),?\s*)?(?:上午|下午|晚上|凌晨|中午)?\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?)\s*$/;

export function parseChat(text) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const brackets = lines.some((line) => BRACKET.test(line));
  const headers = lines.map((line) => line.match(WECHAT));
  const hasDate = (header) => header && !/^\d{1,2}:/.test(header[2]);
  const dated = headers.some(hasDate);
  // Otherwise "meet at 7:00" would look like a person called "meet at".
  const wechat = !brackets && (dated || Boolean(headers[0]));
  const messages = [];
  let waiting = false; // a header was just read, so its message comes next
  lines.forEach((line, i) => {
    const match = brackets && line.match(BRACKET);
    const header = wechat && !waiting && i + 1 < lines.length && (!dated || hasDate(headers[i])) && headers[i];
    if (match) {
      messages.push({ time: match[1], who: match[2], text: match[3] });
    } else if (header) {
      messages.push({ time: header[2].trim(), who: header[1], text: '' });
      waiting = true;
    } else if (messages.length && (brackets || wechat)) {
      const last = messages[messages.length - 1];
      last.text = waiting ? line : `${last.text}\n${line}`;
      waiting = false;
    } else {
      messages.push({ time: '', who: '', text: line });
    }
  });
  return messages.map((message, i) => ({ ...message, id: i + 1 }));
}

function findEvent(text, events) {
  const low = text.toLowerCase();
  const match = events.find((event) => {
    const nameWords = event.name.toLowerCase().split(/\s+/).filter((word) => word.length > 3 && word !== 'with');
    return [...(event.keywords || []), ...nameWords].some((word) => low.includes(word));
  });
  if (match) return match;
  return new RegExp(data.newEventWords, 'i').test(text) ? 'new' : null;
}

export function keywordSort(text, events) {
  const messages = parseChat(text);
  const updates = [];
  for (const message of messages) {
    const event = findEvent(message.text, events);
    if (!event) continue;
    const isNew = event === 'new';
    let match = null;
    const rule = data.sortRules.find((r) => {
      const rightEvent = isNew ? r.event === 'new' : r.event === event.id || r.new_event === event.name;
      match = rightEvent && message.text.match(new RegExp(r.pattern, 'i'));
      return match;
    });
    const fill = (template) => template.replace(/\{(\d)\}/g, (_, n) => match[n]);
    const update = {
      event: isNew ? 'new' : event.id,
      new_event: isNew ? (rule ? rule.new_event : 'New thread') : null,
      task: rule ? rule.task : null, // null: file the message as its own task
      status: rule ? rule.status : 'not_started',
      conflict: false,
      detail: rule ? fill(rule.detail) : clip(message.text),
      change: rule ? fill(rule.change) : '',
      decision: (rule && rule.decision) || null,
      quotes: [message],
    };
    const same = rule && updates.find((u) => u.event === update.event && u.task === update.task);
    if (!same) {
      updates.push(update);
    } else {
      same.quotes.push(message);
      // Two different rooms. Keywords can't tell which is right, so ask.
      if (rule.detail.includes('{1}') && same.detail !== update.detail) {
        Object.assign(same, { status: 'asked', conflict: true, change: '', detail: 'Two different answers in the chat.' });
      }
    }
  }
  return { messages, updates };
}
