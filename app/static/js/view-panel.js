// The side panel: paste a chat, add a note, review changes, read the chat behind a quote, or start over.
import { state, findDecision, isOpen, nextStatus, readProof, settles, taskFor } from './state.js';
import { SORTER_LABEL } from './api.js';
import { esc, dateLabel, dayOf, deadlineLabel, realToday, STATUS } from './format.js';

const header = (title) => `<div class="sh2"><span class="ctx">${esc(title)}</span><button class="x" data-close aria-label="Close">×</button></div>`;

// ---------- paste or note ----------

function problemHtml() {
  return `${state.needsCode ? '<div class="field"><label class="lbl" for="code">Access code</label><input id="code" type="password" autocomplete="off"></div>' : ''}
    ${state.error ? `<p class="error" role="alert">${esc(state.error)}</p>` : ''}`;
}

function noteHtml() {
  return `${header('Quick note')}<div class="sb"><div><h2>What did you find out?</h2>
    <p class="muted">For calls and things people told you. You check it before anything changes.</p></div>
    <form class="field" data-note><label class="lbl" for="note">Quick note</label><div class="noterow"><input id="note" value="${esc(state.note)}" maxlength="500" placeholder="Called KMC, room booked" autocomplete="off" required><button class="primary">Add note</button></div></form>
    ${problemHtml()}<p class="muted small">Your note is sent to an AI provider that doesn't keep data.</p></div>`;
}

function pasteForm() {
  const empty = !state.text.trim();
  return `${header('Paste a chat')}<div class="sb"><div><h2>What's new?</h2>
    <p class="muted">For WeChat and texts. Docket keeps what's about your events and skips the rest. You check it before anything changes.</p></div>
    <div class="field"><label class="lbl" for="source">Which chat</label><input id="source" value="${esc(state.source)}"></div>
    <div class="field"><label class="lbl" for="chat">Messages</label><textarea class="paste" id="chat" placeholder="Select all in WeChat, copy, paste here.">${esc(state.text)}</textarea>
    ${empty ? '<button class="link" data-sample>Use a sample group chat</button>' : ''}</div>
    ${problemHtml()}<p class="muted small">Your chat is sent to an AI provider that doesn't keep data. Only paste chats your group is okay sharing.</p>
    <div class="actions"><button class="primary" data-sort${empty ? ' disabled' : ''}>Sort messages</button><button class="ghost" data-close>Cancel</button>
    <span class="muted how">${esc(SORTER_LABEL)}</span></div></div>`;
}

export function pasteHtml() {
  if (state.sorting) {
    return `${header(state.noting ? 'Quick note' : 'Paste a chat')}<div class="sb"><h2><span class="spin"></span>${esc(state.sorting)}</h2>
      <p class="muted">Matching each message to an event and skipping small talk.</p></div>`;
  }
  if (state.review) return reviewHtml();
  return state.noting ? noteHtml() : pasteForm();
}

// ---------- review ----------

// "Venue  Not started → Confirmed", and what it says now.
function changeLine({ update, date, messages }, event) {
  const line = (name, before, after, detail, due = '') => `<p class="cline"><b>${esc(name)}</b> <span class="move">${before ? `${esc(before)} → ` : ''}<strong>${esc(after)}</strong></span>${due ? ` <em class="due">${esc(due)}</em>` : ''}${detail ? `<span class="cd">${esc(detail)}</span>` : ''}</p>`;
  if (date) return line('Date', event?.date ? dateLabel(event.date) : 'No date', dateLabel(date), '');
  if (!update?.task) return line(`From ${messages[0].who || 'chat'}`, 'New task', STATUS.not_started.label, '');
  const task = taskFor(event, update);
  const before = task ? STATUS[task.status].label : 'New task';
  const after = STATUS[nextStatus(task, update)].label;
  const due = update.deadline && !settles(update) ? deadlineLabel(update.deadline, state.review.from.now || realToday()) : '';
  let detail = update.conflict ? `Messages disagree. ${update.detail}` : update.decision?.title || update.detail;
  if (task && isOpen(task)) detail = `${settles(update) ? 'May be settled, your call.' : 'More about your decision.'} ${update.detail}`;
  return before === after ? line(update.task, '', `${after}, updated`, detail, due) : line(update.task, before, after, detail, due);
}

function checkHtml({ check, to, was }) {
  if (!check || to !== was) return ''; // moved, so the president has already looked
  const text = check.name ? `Check: this may belong to ${check.name}` : `Check: the message says ${dateLabel(check.day)}, not this event's day`;
  return `<p class="check">${esc(text)}</p>`;
}

function changeHtml(change, i, event) {
  const option = (value, name) => `<option value="${esc(value)}"${change.to === value ? ' selected' : ''}>${esc(name)}</option>`;
  const quotes = change.messages.map((m) => `<div class="cq"><q>${esc(m.text)}</q><span class="who">${esc([m.who || 'Message', m.time].filter(Boolean).join(', '))}</span></div>`).join('');
  return `<div class="m${checkHtml(change) ? ' odd' : ''}">${change.to === 'skip' ? '' : changeLine(change, event)}${checkHtml(change)}${quotes}
    <select data-move="${i}" aria-label="Where this goes">${state.events.map((e) => option(e.id, e.name)).join('')}${option('new', change.to === 'new' || change.newName ? state.review.names[change.newName] ?? change.newName : 'New event')}${option('skip', 'Skip')}</select></div>`;
}

const channelList = (names) => names.slice(0, 5).map((name) => '#' + name).join(', ') + (names.length > 5 ? ` and ${names.length - 5} more` : '');

// Which channels Slack gave us, and which it can't because nobody invited the bot.
function slackHtml({ slack }) {
  if (!slack) return '';
  return `<p class="muted small">Read ${esc(channelList(slack.channels))}.${slack.missing.length
    ? ` Docket isn't in ${esc(channelList(slack.missing))}. To include a channel, type /invite @Docket in it.` : ''}</p>`;
}

function reviewHtml() {
  const { changes, names, notice, from } = state.review;
  const kept = changes.filter((c) => c.to !== 'skip');
  const skipped = changes.filter((c) => c.to === 'skip');
  const list = (wanted, event) => changes.map((c, i) => (wanted(c) ? changeHtml(c, i, event) : '')).join('');

  const groups = state.events.filter((event) => kept.some((c) => c.to === event.id)).map((event) =>
    `<section class="grp"><h3>${esc(event.name)}</h3>${list((c) => c.to === event.id, event)}</section>`).join('');
  const newNames = [...new Set(kept.filter((c) => c.to === 'new').map((c) => c.newName))];
  const suggested = newNames.map((name, i) => `<section class="grp"><div class="sname"><label for="name-${i}" hidden>Event name</label><input id="name-${i}" data-new-name="${esc(name)}" value="${esc(names[name] ?? name)}"><span class="pill n">New event</span></div>
    ${list((c) => c.to === 'new' && c.newName === name)}</section>`).join('');

  const apply = `<button class="primary" data-apply>${kept.length ? 'Apply' : 'Done'}</button>`;
  const count = kept.length ? `${kept.length} change${kept.length === 1 ? '' : 's'} to check` : 'Nothing changes';
  return `${header(from.slack ? `Slack, ${from.slack.count} new message${from.slack.count === 1 ? '' : 's'}` : `From ${from.source}`)}<div class="sb"><div><div class="top"><h2>${count}</h2>${apply}</div>
    <p class="muted">Wrong event? Move it. Nothing changes until you apply.</p></div>${notice ? `<p class="notice" role="status">${esc(notice)}</p>` : ''}${slackHtml(from)}${groups}${suggested}
    ${skipped.length ? `<details class="skip"><summary>Skipped<span>${skipped.length} of small talk or old news. Show</span></summary>${list((c) => c.to === 'skip')}</details>` : ''}
    <div class="actions">${apply}${from.slack ? '<button class="ghost" data-close>Later</button>' : '<button class="ghost" data-back>Back</button>'}</div></div>`;
}

// ---------- the chat behind a quote ----------

export function chatHtml(decisionId, proofIndex) {
  const proof = findDecision(decisionId).proof[proofIndex];
  const { chat } = readProof(proof);
  return `${header(chat.pastedOn ? `Pasted ${dayOf(chat.pastedOn)}` : chat.sub)}<div class="sb"><h2>${esc(chat.title)}</h2><div class="msgs">
    ${chat.messages.map((m, i) => `<div class="dm${i === proof.index ? ' hl' : ''}"><span class="who"><b>${esc(m.who || 'Message')}</b>${esc(m.time)}</span><p>${esc(m.text)}</p></div>`).join('')}</div>
    <p class="muted small">Kept from what Docket read, so you can always check.</p></div>`;
}

// ---------- start over ----------

export function startOverHtml() {
  const events = state.events.length;
  return `${header('Start over')}<div class="sb"><div><h2>Clear your board?</h2>
    <p class="muted">This deletes ${events} event${events === 1 ? '' : 's'}, every decision and the chats you pasted from this browser. You can't undo it.</p></div>
    <div class="actions"><button class="primary" data-clear="empty">Clear the board</button><button class="ghost" data-close>Cancel</button></div>
    <p class="muted small">Just trying Docket? <button class="link" data-clear="sample">Replace it with the sample club</button></p></div>`;
}
