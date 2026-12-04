// The side panel: paste a chat, review how it was sorted, read the chat behind a quote, or start over.
import { state, findDecision, isOpen, readProof } from './state.js';
import { SORTER_LABEL } from './api.js';
import { esc, dayOf, STATUS } from './format.js';

const header = (title) => `<div class="sh2"><span class="ctx">${esc(title)}</span><button class="x" data-close aria-label="Close">×</button></div>`;

// ---------- paste ----------

export function pasteHtml() {
  if (state.sorting) {
    return `${header('Paste a chat')}<div class="sb"><h2><span class="spin"></span>Sorting ${esc(state.source)}</h2>
      <p class="muted">Matching each message to a thread and skipping small talk.</p></div>`;
  }
  if (state.review) return reviewHtml();
  const empty = !state.text.trim();
  return `${header('Paste a chat')}<div class="sb"><div><h2>Paste the whole chat</h2>
    <p class="muted">Big group chats are fine. Docket keeps what belongs to your threads and skips the rest. You check it before anything changes.</p></div>
    <div class="field"><label class="lbl" for="source">Which chat</label><input id="source" value="${esc(state.source)}"></div>
    <div class="field"><label class="lbl" for="chat">Messages</label><textarea class="paste" id="chat" placeholder="Select all in WeChat, copy, paste here.">${esc(state.text)}</textarea>
    ${empty ? '<button class="link" data-sample>Use a sample group chat</button>' : ''}</div>
    ${state.needsCode ? '<div class="field"><label class="lbl" for="code">Access code</label><input id="code" type="password" autocomplete="off"></div>' : ''}
    ${state.error ? `<p class="error" role="alert">${esc(state.error)}</p>` : ''}
    <p class="muted small">Your chat is sent to an AI provider that doesn't keep data. Only paste chats your group is okay sharing.</p>
    <div class="actions"><button class="primary" data-sort${empty ? ' disabled' : ''}>Sort messages</button><button class="ghost" data-close>Cancel</button>
    <span class="muted how">${esc(SORTER_LABEL)}</span></div></div>`;
}

// ---------- review ----------

function rowHtml(row, i) {
  const option = (value, name) => `<option value="${esc(value)}"${row.to === value ? ' selected' : ''}>${esc(name)}</option>`;
  return `<div class="m"><div><span class="who"><b>${esc(row.message.who || 'Message')}</b> ${esc(row.message.time)}</span><p>${esc(row.message.text)}</p></div>
    <label for="move-${i}" hidden>Move message</label><select id="move-${i}" data-move="${i}">
    ${state.events.map((e) => option(e.id, e.name)).join('')}${option('new', 'New thread')}${option('skip', 'Skip')}</select></div>`;
}

// One line on what applying this group will do.
function previewText(rows) {
  const lines = rows.flatMap((row) => {
    const known = row.updates.filter((u) => u.task);
    if (!known.length) return [`Adds a task from ${row.message.who || 'this message'}`];
    return known.map((u) => {
      if (u.change) return u.change;
      if (u.conflict) return `Messages disagree on ${u.task}. Asked, with both quotes`;
      if (u.decision) return `A new call for you, ${u.decision.title}`;
      if (u.status === 'needs_you') return `Adds context to your ${u.task} call`;
      const task = state.events.find((e) => e.id === row.to)?.tasks.find((t) => t.id === u.taskId);
      if (task && isOpen(task)) return `${u.status === 'asked' || u.status === 'not_started' ? 'Adds context to' : 'May settle'} your ${u.task} call`;
      return `${u.task} is now ${STATUS[u.status].label.toLowerCase()}${u.detail ? `, ${u.detail.replace(/[.。]$/, '')}` : ''}`;
    });
  });
  return [...new Set(lines)].join('. ') + '.';
}

function reviewHtml() {
  const { messages, rows, names, notice } = state.review;
  const list = (wanted) => rows.map((row, i) => (wanted(row) ? rowHtml(row, i) : '')).join('');
  const kept = new Set(rows.filter((r) => r.to !== 'skip').map((r) => r.message.id)).size;
  const skipped = rows.filter((r) => r.to === 'skip').length;

  const groups = state.events.map((event) => {
    const mine = rows.filter((r) => r.to === event.id);
    return mine.length ? `<div class="grp"><h3>${esc(event.name)}<span>${mine.length}</span></h3><p class="eff">${esc(previewText(mine))}</p>${list((r) => r.to === event.id)}</div>` : '';
  }).join('');

  const newNames = [...new Set(rows.filter((r) => r.to === 'new').map((r) => r.newName))];
  const suggestions = newNames.map((name, i) => `<div class="sugg"><b>Looks like something new</b><p class="muted small">None of your threads cover this. Start one?</p>
    <p class="eff">${esc(previewText(rows.filter((r) => r.to === 'new' && r.newName === name)))}</p>
    ${list((r) => r.to === 'new' && r.newName === name)}
    <div class="field"><label class="lbl" for="name-${i}">Thread name</label><input id="name-${i}" data-new-name="${esc(name)}" value="${esc(names[name] ?? name)}"></div></div>`).join('');

  return `${header('Check before it\'s filed')}<div class="sb"><div><h2>${kept} of ${messages.length} messages are about your threads</h2>
    <p class="muted">Wrong thread? Move it. Nothing changes until you apply.</p></div>${notice ? `<p class="notice" role="status">${esc(notice)}</p>` : ''}${groups}${suggestions}
    ${skipped ? `<details class="skip"><summary>Skipped<span>${skipped} message${skipped === 1 ? '' : 's'} of small talk or old news. Show</span></summary>${list((r) => r.to === 'skip')}</details>` : ''}
    <div class="actions"><button class="primary" data-apply>Apply to my threads</button><button class="ghost" data-back>Back</button></div></div>`;
}

// ---------- the chat behind a quote ----------

export function chatHtml(decisionId, proofIndex) {
  const proof = findDecision(decisionId).proof[proofIndex];
  const { chat } = readProof(proof);
  return `${header(chat.pastedOn ? `Pasted ${dayOf(chat.pastedOn)}` : chat.sub)}<div class="sb"><h2>${esc(chat.title)}</h2><div class="msgs">
    ${chat.messages.map((m, i) => `<div class="dm${i === proof.index ? ' hl' : ''}"><span class="who"><b>${esc(m.who || 'Message')}</b>${esc(m.time)}</span><p>${esc(m.text)}</p></div>`).join('')}</div>
    <p class="muted small">${chat.sub === 'Slack' ? 'In the real product this opens the thread in Slack.' : 'Kept from what you pasted, so you can always check.'}</p></div>`;
}

// ---------- start over ----------

export function startOverHtml() {
  const events = state.events.length;
  return `${header('Start over')}<div class="sb"><div><h2>Clear your board?</h2>
    <p class="muted">This deletes ${events} event${events === 1 ? '' : 's'}, every decision and the chats you pasted from this browser. You can't undo it.</p></div>
    <div class="actions"><button class="primary" data-clear="empty">Clear the board</button><button class="ghost" data-close>Cancel</button></div>
    <p class="muted small">Just trying Docket? <button class="link" data-clear="sample">Replace it with the sample club</button></p></div>`;
}
