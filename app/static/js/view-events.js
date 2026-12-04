// The Events screen: a card per event, with its tasks and the status menu.
import { state, isOpen, fullDetail, readProof } from './state.js';
import { esc, clip, dateLabel, dayOf, daysLeft, realToday, STATUS, MENU_STATUSES } from './format.js';

// Newest first, so the top entry explains the current status.
function historyHtml(task) {
  const entries = [...(task.history || [])].reverse().map(({ status, proof }) => {
    const label = STATUS[status].label;
    if (!proof) return `<div class="ssrc">${label}. Set by you.</div>`;
    return `<div class="ssrc">${label}. Set from chat.${proof.map((p) => {
      const { message } = readProof(p);
      return ` ${esc([message.who, message.time].filter(Boolean).join(', '))}<q>${esc(clip(message.text))}</q>`;
    }).join('')}</div>`;
  });
  return entries.length ? `<div class="hist">${entries.join('')}</div>` : '';
}

function menuHtml(task, key) {
  return `<div class="smenu" role="menu" aria-label="Status of ${esc(task.task)}">${MENU_STATUSES.map((status) =>
    `<button role="menuitemradio" aria-checked="${task.status === status}" data-set="${key}:${status}"><i class="sd ${STATUS[status].cls}"></i>${STATUS[status].label}</button>`).join('')}
    ${historyHtml(task)}</div>`;
}

function taskHtml(event, task, i) {
  const key = `${esc(event.id)}:${i}`;
  const { label, cls, mark } = STATUS[task.status];
  const waiting = isOpen(task);
  const menuOpen = state.menu === `${event.id}:${i}`;
  const right = waiting ? `<button class="needs" data-goto="${esc(task.decision)}">Decide</button>`
    : task.decision ? `<button class="link" data-reopen="${esc(task.decision)}">Reopen</button>`
      : `<button class="rm" data-remove-task="${key}" aria-label="Remove ${esc(task.task)}">×</button>`;
  return `<li class="ci ${cls}"><button class="box ${cls}" data-menu="${key}" aria-haspopup="menu" aria-expanded="${menuOpen}"
    aria-label="${esc(task.task)}, ${label}. Change status"${waiting ? ' disabled' : ''}>${mark}</button>
    <span><b>${esc(task.task)}</b>${task.fromChat ? '<span class="chg">from chat</span>' : ''}
    <span class="d"><span class="stw ${cls}">${label}</span>${fullDetail(task) ? ' · ' + esc(fullDetail(task)) : ''}</span></span>${right}${menuOpen ? menuHtml(task, key) : ''}</li>`;
}

function pillHtml(event) {
  if (event.staleSince) return '<span class="pill n">Out of date</span>';
  if (event.tasks.some(isOpen)) return '<span class="pill">Needs you</span>';
  if (event.mine && event.tasks.some((t) => t.fromChat)) return '<span class="pill n">New</span>';
  const ready = event.tasks.length && event.tasks.every((t) => t.status === 'confirmed' || t.status === 'done');
  return ready ? '<span class="pill ok">Ready</span>' : '';
}

function eventHtml(event) {
  const id = esc(event.id);
  const today = state.today || realToday();
  const from = event.staleSince ? `Not updated since ${esc(event.staleSince)}`
    : event.updatedFrom ? `Updated from ${esc(event.updatedFrom)} ${dayOf(event.updatedOn)}`
      : event.mine ? 'You made this' : `From ${esc(event.source)}`;
  return `<article class="bc${event.tasks.some(isOpen) ? ' r' : ''}" id="event-${id}"><div class="bh"><h3>${esc(event.name)}</h3>${pillHtml(event)}</div>
    <label class="bd"><span>${esc(dateLabel(event.date) + daysLeft(event.date, today))}</span><input type="date" data-date="${id}" value="${esc(event.date)}" min="${today}" aria-label="Date for ${esc(event.name)}"></label>
    <ul class="cl">${event.tasks.map((task, i) => taskHtml(event, task, i)).join('')}</ul>
    <form class="addtask" data-add-task="${id}"><label for="add-${id}" hidden>Add a task</label><input id="add-${id}" placeholder="+ Add a task" autocomplete="off"></form>
    <div class="bf"><span>${from}</span>${event.staleSince ? '<button class="link" data-paste>Paste a chat</button>' : `<button class="link" data-remove-event="${id}">Remove</button>`}</div></article>`;
}

// The first thing a new board shows. Knowing the events up front makes the first paste sort better.
export function setupHtml() {
  const added = state.events.map((event) => `<li><b>${esc(event.name)}</b><span>${esc(dateLabel(event.date))}</span>
    <button class="rm" data-remove-event="${esc(event.id)}" aria-label="Remove ${esc(event.name)}">×</button></li>`).join('');
  return `<section class="setup"><div class="sh"><h1>What's on this week?</h1><p>Add your events first, so Docket knows where each message belongs.</p></div>
    ${added ? `<ul>${added}</ul>` : ''}
    <form data-setup-event><div class="field"><label class="lbl" for="setup-name">Event</label><input id="setup-name" placeholder="Friday mixer" autocomplete="off" required></div>
    <div class="field"><label class="lbl" for="setup-date">Date</label><input id="setup-date" type="date" min="${realToday()}"></div>
    <button class="${added ? 'ghost' : 'primary'}">Add event</button></form>
    <div class="actions">${added ? '<button class="primary" data-setup-done>Next, paste a chat</button>' : '<button class="link" data-setup-done>Skip, I\'ll just paste a chat</button>'}</div>
    ${added ? '' : '<p class="muted small">Just looking? <button class="link" data-clear="sample">Try the sample club</button></p>'}</section>`;
}

export function eventsHtml() {
  const soonest = [...state.events].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  return `<section><div class="sh"><h1>Events</h1><p>Everything coming up, soonest first. Pasted chats keep each one current.</p></div>
    <div class="board">${soonest.map(eventHtml).join('')}
    <form class="bc newc" data-add-event><b>New thread</b><label for="new-event" hidden>Thread name</label><input id="new-event" placeholder="An event or project" autocomplete="off"><button class="primary">Add</button></form></div></section>`;
}
