// The Decisions screen: each call with its quotes, options and drafted reply.
import { state, openDecisions, placeOf, readProof } from './state.js';
import { esc, realToday, STATUS } from './format.js';

function quoteHtml(decision, proof, i) {
  const { chat, message } = readProof(proof);
  return `<div class="q"><blockquote>${esc(message.text)}</blockquote><div class="meta">
    <span><b>${esc(message.who || 'Message')}</b>, ${esc(chat.title)}${message.time ? ', ' + esc(message.time) : ''}${chat.pastedOn === realToday() ? '<span class="new">From today\'s paste</span>' : ''}</span>
    <button class="link" data-chat="${esc(decision.id)}:${i}">Open the chat</button></div></div>`;
}

function optionHtml(decision, option, i) {
  return `<button class="opt" role="radio" data-option="${esc(decision.id)}:${i}" aria-checked="${state.picks[decision.id] === i}">
    <span class="rad"></span><span><b>${esc(option.label)}</b><span class="od">${esc(option.consequence)}</span></span><kbd>${i + 1}</kbd></button>`;
}

function replyHtml(decision) {
  const picked = decision.options[state.picks[decision.id]];
  if (!picked) return '<div class="actions"><span class="muted small">Pick one to see the reply.</span></div>';
  const id = esc(decision.id);
  const draft = picked.draft ? `<div class="draft"><div class="to">You send this one, to ${esc(decision.to)}</div>
    <label for="draft-${id}" hidden>Reply</label><textarea id="draft-${id}" data-draft="${id}">${esc(state.edits[decision.id] ?? picked.draft)}</textarea></div>` : '';
  return `${draft}<div class="actions"><button class="primary" data-decide="${id}">${picked.draft ? 'Copy reply' : 'Done'} <kbd>⌘↵</kbd></button>
    <button class="ghost" data-toggle="${id}">Later</button></div>`;
}

const SETTLED = 'The chat may have settled this';

function settledHtml({ id, settled }) {
  if (!settled) return '';
  const quotes = settled.proof.map((proof) => {
    const { message } = readProof(proof);
    return `<q>${esc(message.text)}</q> ${esc([message.who, message.time].filter(Boolean).join(', '))}`;
  }).join('<br>');
  return `<div class="settled"><b>${SETTLED}</b><span>${esc(settled.detail)}</span><span class="small">${quotes}</span>
    <button class="primary" data-accept="${esc(id)}">Mark ${STATUS[settled.status].label.toLowerCase()}</button></div>`;
}

function decisionHtml(decision) {
  const open = state.open === decision.id;
  const id = esc(decision.id);
  const body = open ? `<div class="db">
    <div class="why"><b>${esc(decision.why)}</b><span>${esc(decision.stakes)}</span></div>
    ${settledHtml(decision)}
    <div>${decision.proof.map((proof, i) => quoteHtml(decision, proof, i)).join('')}</div>
    <div class="opts" role="radiogroup" aria-label="Your call">${decision.options.map((o, i) => optionHtml(decision, o, i)).join('')}</div>
    ${replyHtml(decision)}</div>` : '';
  return `<article class="dec${open ? ' open' : ''}${state.flash === decision.id ? ' flash' : ''}" id="decision-${id}">
    <button class="dh" data-toggle="${id}" aria-expanded="${open}"><span class="tag">${esc(placeOf(decision.id).event.name)}</span>
    <span class="due">${esc(decision.due)}</span><span class="dt">${esc(decision.title)}</span><span class="one">${decision.settled ? `${SETTLED}.` : esc(decision.why)}</span></button>${body}</article>`;
}

export function decisionsHtml() {
  const open = openDecisions();
  const count = open.length === 0 ? 'Nothing is waiting on you.'
    : open.length === 1 ? 'One call is waiting on you.' : `${open.length} calls are waiting on you.`;
  return `<section><div class="sh"><h1>Good morning</h1><p>${count}</p></div><div class="decs">
    ${open.length ? open.map(decisionHtml).join('') : '<p class="clear">You\'re clear. Paste a chat when something new comes in.</p>'}</div></section>`;
}
