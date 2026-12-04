// The Events screen: a card per event, with its tasks and the status menu.
import { state, boardToday, inOrder, isOpen, isUpdated, findDecision, fullDetail, readProof, taskDue } from './state.js';
import { esc, dateLabel, dayOf, daysLeft, realToday, STATUS, MENU_STATUSES } from './format.js';

function sourceHtml(label, proof) {
  const quotes = proof.map((p) => {
    const { message } = readProof(p);
    const link = message.link ? ` <a class="link" href="${esc(message.link)}" target="_blank" rel="noopener">Open in Slack</a>` : '';
    return ` ${esc([message.who, message.time].filter(Boolean).join(', '))}<q>${esc(message.text)}</q>${link}`;
  });
  return `<div class="ssrc">${label}${quotes.join('')}</div>`;
}

// Newest first, so the top entry explains the current status.
function historyHtml(task) {
  const entries = [...(task.history || [])].reverse().map(({ status, proof }) => {
    const label = STATUS[status].label;
    if (!proof) return sourceHtml(`${label}. Set by you.`, []);
    return sourceHtml(`${label}. ${readProof(proof[0]).chat.mine ? 'You told Docket.' : 'Set from chat.'}`, proof);
  });
  // A decision also keeps quotes that came in after it was raised.
  const shown = new Set((task.history || []).flatMap((h) => h.proof || []).map((p) => `${p.chat}:${p.index}`));
  const more = task.decision ? findDecision(task.decision).proof.filter((p) => !shown.has(`${p.chat}:${p.index}`)) : [];
  if (more.length) entries.unshift(sourceHtml('About this decision.', more));
  return entries.join('');
}

// Everything the card leaves out: the full text, the quotes and the way to change or remove a task.
function menuHtml(task, key) {
  const detail = fullDetail(task);
  const statuses = isOpen(task) ? '' : MENU_STATUSES.map((status) =>
    `<button role="menuitemradio" aria-checked="${task.status === status}" data-set="${key}:${status}"><i class="sd ${STATUS[status].cls}"></i>${STATUS[status].label}</button>`).join('');
  const last = task.decision && !isOpen(task) ? `<button class="quiet" data-reopen="${esc(task.decision)}">Reopen decision</button>`
    : task.decision ? '' : `<button class="quiet" data-remove-task="${key}">Remove task</button>`;
  return `<div class="smenu" role="menu" aria-label="${esc(task.task)}">${statuses}
    <div class="hist">${detail ? `<p class="full">${esc(detail)}</p>` : ''}${historyHtml(task)}</div>${last}</div>`;
}

function taskHtml(event, task, i) {
  const key = `${esc(event.id)}:${i}`;
  const { label, cls, mark } = STATUS[task.status];
  const menuOpen = state.menu === `${event.id}:${i}`;
  const detail = task.added || task.detail;
  const due = taskDue(task);
  return `<li class="ci ${cls}${menuOpen ? ' on' : ''}"><button class="tk" data-menu="${key}" aria-haspopup="menu" aria-expanded="${menuOpen}">
    <span class="box ${cls}">${mark}</span><span class="tt"><span class="tn"><b>${esc(task.task)}</b>${due ? `<em class="due">${esc(due)}</em>` : ''}${isUpdated(task) ? '<em class="chg">Updated</em>' : ''}</span>
    <span class="d"><span class="stw ${cls}">${label}</span>${detail ? ' · ' + esc(detail) : ''}</span></span></button>
    ${isOpen(task) ? `<button class="needs" data-goto="${esc(task.decision)}">Decide</button>` : ''}${menuOpen ? menuHtml(task, key) : ''}</li>`;
}

function pillsHtml(event) {
  return (event.tasks.some(isOpen) ? '<span class="pill">Needs you</span>' : '')
    + (event.suggestedAt > state.visitFrom ? '<span class="pill n">Suggested</span>' : '');
}

function dateHtml(event) {
  const id = esc(event.id);
  let source = '';
  if (event.dateProof) {
    const { message } = readProof(event.dateProof);
    source = `Date from ${[message.who || 'the chat', message.time].filter(Boolean).join(', ')}: ${message.text}`;
  }
  const text = event.date ? dateLabel(event.date) + daysLeft(event.date, boardToday()) : 'Add date';
  return `<label class="bd${event.date ? '' : ' none'}" title="${esc(source)}"><span>${esc(text)}</span>
    <input type="date" data-date="${id}" value="${esc(event.date)}" min="${boardToday()}" aria-label="Date for ${esc(event.name)}"></label>`;
}

function footHtml(event) {
  const id = esc(event.id);
  if (state.removing === event.id) {
    return `<div class="bf sure"><span>Remove ${esc(event.name)}?</span><span><button class="link" data-remove-event="${id}">Remove</button> <button class="link" data-keep-event>Keep</button></span></div>`;
  }
  const from = event.staleSince ? `Not updated since ${esc(event.staleSince)}`
    : event.updatedFrom ? `Updated from ${esc(event.updatedFrom)} ${dayOf(event.updatedOn)}` : '';
  return `<div class="bf"><span>${from}</span><button class="quiet" data-ask-remove="${id}" aria-label="Remove ${esc(event.name)}">Remove</button></div>`;
}

function eventHtml(event) {
  const id = esc(event.id);
  return `<article class="bc${event.tasks.some(isOpen) ? ' r' : ''}" id="event-${id}"><div class="bh"><h3>${esc(event.name)}</h3>${pillsHtml(event)}</div>
    ${dateHtml(event)}
    <ul class="cl">${inOrder(event.tasks).map(({ task, i }) => taskHtml(event, task, i)).join('')}</ul>
    <form class="addtask" data-add-task="${id}"><label for="add-${id}" hidden>Add a task</label><input id="add-${id}" placeholder="+ Add a task" autocomplete="off"></form>
    ${footHtml(event)}</article>`;
}

// The first thing a new board shows. Knowing the events up front makes the first paste sort better.
export function setupHtml() {
  const next = state.slack ? 'Next, read Slack' : 'Next, paste a chat';
  const added = state.events.map((event) => `<li><b>${esc(event.name)}</b><span>${esc(dateLabel(event.date))}</span>
    <button class="rm" data-remove-event="${esc(event.id)}" aria-label="Remove ${esc(event.name)}">×</button></li>`).join('');
  return `<section class="setup"><div class="sh"><h1>What's on this week?</h1><p>Add your events first, so Docket knows where each message belongs.</p></div>
    ${added ? `<ul>${added}</ul>` : ''}
    <form data-setup-event><div class="field"><label class="lbl" for="setup-name">Event</label><input id="setup-name" placeholder="Friday mixer" autocomplete="off" required></div>
    <div class="field"><label class="lbl" for="setup-date">Date</label><input id="setup-date" type="date" min="${realToday()}"></div>
    <button class="${added ? 'ghost' : 'primary'}">Add event</button></form>
    <div class="actions">${added ? `<button class="primary" data-setup-done>${next}</button>` : '<button class="link" data-setup-done>Skip this step</button>'}</div>
    ${added ? '' : '<p class="muted small">Just looking? <button class="link" data-clear="sample">Try the sample club</button></p>'}</section>`;
}

// Coming up first, soonest at the top. Then what's over, then what has no date.
function bySoonest(a, b) {
  const group = ({ date }) => (!date ? 2 : date < boardToday() ? 1 : 0);
  return group(a) - group(b) || (a.date || '').localeCompare(b.date || '');
}

export function eventsHtml() {
  return `<section><div class="sh"><h1>Events</h1><p>Soonest first. Tap a task for its source.</p></div>
    <div class="board">${[...state.events].sort(bySoonest).map(eventHtml).join('')}
    <form class="bc newc" data-add-event><b>New event</b><label for="new-event" hidden>Event name</label><input id="new-event" placeholder="An event or project" autocomplete="off"><button class="primary">Add</button></form></div></section>`;
}
