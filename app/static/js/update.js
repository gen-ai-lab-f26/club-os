// Turns the server's sorted chat into the changes the review screen shows.
// Nothing here touches the page or the board: board.js applies what the president keeps.
import { STATUSES } from './rank.js';

const KEY = { 'Not started': 'not_started', Asked: 'asked', Confirmed: 'confirmed', Done: 'done', 'Needs you': 'needs_you' };
const LABEL = { ...STATUSES, needs_you: 'Needs you' };

// The sorter only knows five statuses. Tentative travels as Asked, with the word in the detail.
const SORT_STATUS = { not_started: 'Not started', asked: 'Asked', tentative: 'Asked', confirmed: 'Confirmed', done: 'Done' };

export const isOpenDecision = (step) => Boolean(step.decision) && step.decision.chosen === undefined;

// The board the way POST /api/sort wants it: projects as events, steps as tasks.
export function projectsForSort(projects) {
  return projects.map((p) => ({
    id: p.id,
    name: p.name,
    date: p.when?.date || null,
    keywords: [],
    tasks: p.steps.filter((s) => !s.missed).map((s) => ({
      id: s.id,
      name: s.title,
      status: isOpenDecision(s) ? 'Needs you' : SORT_STATUS[s.status] || 'Not started',
      detail: [s.status === 'tentative' ? 'Tentative.' : '', s.note || ''].filter(Boolean).join(' '),
    })),
  }));
}

// The chat shapes the server reads: "[Thu 10:01] Dana: text", a "Dana 10:01" line with the message
// under it (how WeChat on a Mac and Slack copy out), and a name, then "2026年12月1日 22:12" on its
// own line, then the message (WeChat from a phone). Anything else is the president's own note or
// meeting notes, so each line is sent as theirs and the sorter is told to trust it.
const BRACKET = /^\s*\[[^\]]+\]\s*[^:：]+?\s*[:：]/;
const HEADER = /^\s*\S.{0,39}?\s+(?:(\d{4}[/-]\d{1,2}[/-]\d{1,2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|(?:\d{4}年)?\d{1,2}月\d{1,2}日|昨天|今天|星期[一二三四五六日天]|周[一二三四五六日]|Yesterday|Today|(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*),?\s*)?(?:上午|下午|晚上|凌晨|中午)?\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?\s*$/;

const STAMP = /^(?:\d{4}年\d{1,2}月\d{1,2}日|\d{4}[/-]\d{1,2}[/-]\d{1,2})\s+\d{1,2}:\d{2}(?::\d{2})?$/;

export function looksLikeChat(text) {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  if (lines.some((line) => BRACKET.test(line))) return true;
  if (lines.some((line, i) => i > 0 && STAMP.test(line) && !STAMP.test(lines[i - 1]))) return true;
  const headers = lines.map((line) => HEADER.exec(line));
  if (headers.some((h) => h && h[1])) return true; // a header with a date on it
  // "Mixer at 7:00" as the first line of a note isn't a person, so one such line isn't enough.
  return Boolean(headers[0]) && headers.filter(Boolean).length >= 2;
}

export function asChat(text, stamp) {
  if (looksLikeChat(text)) return text;
  return text.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => `[${stamp}] You: ${line}`).join('\n');
}

export function statusLabel(step) {
  if (!step) return null;
  return isOpenDecision(step) ? 'Needs you' : STATUSES[step.status] || 'Not started';
}

const quoteOf = (q) => ({ n: q.message_id, who: q.sender || '', time: q.time || '', text: q.quote });

function stepChange(update, project) {
  const step = project.steps.find((s) => s.id === update.task_id) || null;
  const status = KEY[update.new_status] || 'not_started';
  return {
    kind: 'step',
    on: true,
    project: project.id,
    projectName: project.short || project.name,
    step: step ? step.id : null,
    title: step ? step.title : update.task_name,
    before: statusLabel(step),
    status,
    after: update.conflict ? 'Two answers' : LABEL[status],
    detail: update.detail || '',
    quotes: update.quotes.map(quoteOf),
    decision: status === 'needs_you' ? update.decision || null : null,
    deadline: update.deadline || null,
    conflict: Boolean(update.conflict),
    choices: update.choices || [],
    picked: null,
    check: update.check || null,
  };
}

function newStep(task) {
  const status = KEY[task.new_status] || 'not_started';
  return {
    title: task.task_name,
    status,
    note: task.detail || '',
    decision: status === 'needs_you' ? task.decision || null : null,
    deadline: task.deadline || null,
    quotes: task.quotes.map(quoteOf),
  };
}

// Every change the review shows, in the server's order: steps, then dates, then new projects.
export function changesFrom(result, projects) {
  const byId = new Map(projects.map((p) => [p.id, p]));
  const changes = [];
  for (const update of result.updates || []) {
    const project = byId.get(update.event_id);
    if (project) changes.push(stepChange(update, project));
  }
  for (const found of result.dates || []) {
    const project = byId.get(found.event_id);
    if (!project || !found.date || project.when?.date) continue;
    changes.push({ kind: 'date', on: true, project: project.id, projectName: project.short || project.name, title: 'Date',
      before: 'No date', date: found.date, quotes: found.date_quote ? [quoteOf(found.date_quote)] : [], check: found.check || null });
  }
  for (const event of result.new_events || []) {
    changes.push({ kind: 'project', on: true, name: event.name, date: event.date || null, title: event.name,
      projectName: 'New project', quotes: (event.messages || []).map(quoteOf), steps: (event.tasks || []).map(newStep) });
  }
  return changes;
}

// Which change each message backs, by message number. A message nothing quotes was skipped.
export function usedBy(changes) {
  const used = new Map();
  changes.forEach((change, index) => {
    const quotes = [...change.quotes, ...(change.steps || []).flatMap((s) => s.quotes)];
    quotes.forEach((q) => { if (!used.has(q.n)) used.set(q.n, index); });
  });
  return used;
}

// "2026-12-09T12:00" or "2026-12-09": the day part.
export const dayOfDeadline = (deadline) => (deadline ? String(deadline).slice(0, 10) : null);
