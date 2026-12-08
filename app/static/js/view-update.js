// The Add update modal: one box for everything, then a review of what would change.
// Nothing on the board changes until the president taps Apply.
import { state, boardToday, findProject } from './board.js';
import { usedBy } from './update.js';
import { STATUSES } from './rank.js';
import { esc, dateLabel, deadlineLabel } from './format.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// What Slack brought in since the last review, offered above the box.
function slackOffer() {
  const inbox = state.slackInbox;
  if (!inbox?.text) return '';
  return `<button class="slackin" data-up-slack><span><b>${plural(inbox.count, 'new message')} in Slack</b> since you last looked</span><span class="go">Review ${inbox.count === 1 ? 'it' : 'them'}</span></button>`;
}

function formHtml(u) {
  return `<h2>Add update</h2><p class="hint">Paste a chat, paste meeting notes, or just type. I'll figure out which projects it touches.</p>
    ${slackOffer()}
    <textarea class="inp uptext" id="up-text" aria-label="Your update" placeholder="[Thu 10:01] Dana: room is confirmed, KMC 2-60">${esc(u.text)}</textarea>
    ${u.error ? `<p class="error" role="alert">${esc(u.error)}</p>` : ''}
    <div class="foot"><span class="muted small">Nothing changes until you review it.</span><span class="btns"><button class="btn line" data-close>Cancel</button><button class="btn dark" data-up-read>Read it</button></span></div>`;
}

export function readingLines(u) {
  const n = state.projects.length;
  return [
    u.from === 'Slack' ? 'Reading what Slack brought in' : 'Reading what you gave me',
    n ? `Matching it to your ${plural(n, 'project')}` : 'Looking for projects in it',
    'Checking every change against the words',
  ];
}

function readingHtml(u) {
  const lines = readingLines(u).map((line, i) => {
    const cls = i < u.line ? 'tl dn' : i === u.line ? 'tl run' : 'tl';
    return `<div class="${cls}"><span class="d"></span>${esc(line)}</div>`;
  }).join('');
  return `<h2>Add update</h2><div class="think" role="status">${lines}</div>`;
}

// ---------- the review ----------

function quoteHtml(q) {
  return `<p class="cq">“${esc(q.text)}”${q.who ? ` <span>${esc(q.who)}</span>` : ''}</p>`;
}

// "Tentative → Confirmed", the line the president checks first.
function beforeAfter(c) {
  const arrow = '<span class="arr">→</span>';
  if (c.kind === 'project') return `New project ${arrow} <b>${plural(c.steps.length, 'step')} found</b>`;
  if (c.kind === 'date') return `No date ${arrow} <b>${esc(dateLabel(c.date))}</b>`;
  if (c.before === c.after) return `Still <b>${esc(c.after)}</b>`;
  return `${esc(c.before || 'New step')} ${arrow} <b>${esc(c.after)}</b>`;
}

function decisionHtml(c) {
  if (!c.decision) return '';
  const due = c.deadline ? ` Answer needed by ${esc(deadlineLabel(c.deadline, boardToday()))}.` : '';
  return `<p class="cd">You'll choose on the overview: ${c.decision.options.map((o) => esc(o.label)).join(' · ')}.${due}</p>`;
}

function conflictHtml(c, i) {
  if (!c.conflict) return '';
  const pick = (label, value) => `<button class="btn line sm${(c.picked || '') === value ? ' on' : ''}" data-up-pick="${esc(i + '|' + value)}"${(c.picked || '') === value ? ' aria-pressed="true"' : ''}>${esc(label)}</button>`;
  return `<p class="cd">The chat gives two answers. Which is right?</p>
    <div class="btns picks">${c.choices.map((choice) => pick(choice, choice)).join('')}${pick('Not sure yet', '')}</div>`;
}

function checkHtml(c, i) {
  const unnamed = c.unnamed ? `<p class="chk"><b>Check:</b> nothing you gave me names ${esc(c.projectName)}. Put it back only if that's what this is about.</p>` : '';
  return unnamed + wrongPlaceHtml(c, i);
}

// The server's own check: the quote names another project, or a day that isn't this project's.
function wrongPlaceHtml(c, i) {
  if (!c.check) return '';
  const other = c.check.event_id && c.check.event_id !== c.project ? findProject(c.check.event_id) : null;
  if (other) return `<p class="chk"><b>Check:</b> this may belong to ${esc(other.short || other.name)}. <button class="link" data-up-move="${i}">Move it there</button></p>`;
  if (c.check.name) return `<p class="chk"><b>Check:</b> this may belong to ${esc(c.check.name)}.</p>`;
  if (c.check.day) return `<p class="chk"><b>Check:</b> the message says ${esc(dateLabel(c.check.day))}, which isn't this project's date.</p>`;
  return '';
}

// A new project's steps, each with its status and the words behind it.
function foundSteps(c) {
  if (c.kind !== 'project' || !c.steps.length) return '';
  const lines = c.steps.map((s) => {
    const said = s.quotes[s.quotes.length - 1];
    return `<li><b>${esc(s.title)}</b> · ${esc(s.status === 'needs_you' ? 'Needs you' : STATUSES[s.status] || 'Not started')}${s.note ? `<br>${esc(s.note)}` : ''}${said ? quoteHtml(said) : ''}</li>`;
  }).join('');
  const where = c.direct ? 'It goes on your board when you apply.' : 'It goes to the overview as a suggestion, and you decide there.';
  return `<ul class="found">${lines}</ul><p class="cd">${where}</p>`;
}

function changeHtml(c, i) {
  const steps = foundSteps(c);
  return `<article class="chg${c.on ? '' : ' off'}" data-change="${i}">
    <div class="chead"><span class="num">${i + 1}</span><span class="klbl">${esc(c.projectName)}</span><button class="link" data-up-toggle="${i}">${c.on ? 'Leave out' : 'Put back'}</button></div>
    <p class="ct"><b>${esc(c.title)}</b></p>
    <p class="ba">${beforeAfter(c)}</p>
    ${c.detail ? `<p class="cd">${esc(c.detail)}</p>` : ''}${steps}${decisionHtml(c)}${conflictHtml(c, i)}
    ${c.quotes.slice(0, 3).map(quoteHtml).join('')}${checkHtml(c, i)}
  </article>`;
}

function messageHtml(m, used) {
  const index = used.get(m.id);
  const who = [m.who, m.time].filter(Boolean).join(' · ');
  return `<div class="msg${index === undefined ? ' skip' : ''}">
    ${index === undefined ? '' : `<span class="num">${index + 1}</span>`}
    <div>${who ? `<p class="mw">${esc(who)}</p>` : ''}<p>${esc(m.text)}</p></div>
  </div>`;
}

// Changes left out because nothing names their project, or no changes at all: the text may be
// about something that isn't on the board. The president names it and Docket reads again.
function somethingNewHtml(u) {
  const unnamed = u.changes.filter((c) => c.unnamed);
  const found = u.changes.some((c) => c.kind === 'project');
  if (u.named && !found) return `<p class="notice">I read it again with ${esc(u.named)} in mind and found nothing for it. You can add it yourself with + New project.</p>`;
  if (u.named || found || (!unnamed.length && u.changes.length)) return '';
  const why = unnamed.length
    ? `I left ${plural(unnamed.length, 'change')} out, because nothing here names ${esc([...new Set(unnamed.map((c) => c.projectName))].join(' or '))}.`
    : 'Nothing here matched a project on your board.';
  return `<div class="newp"><p><b>Is this about something that isn't on your board yet?</b> ${why} Name it and I'll read it again.</p>
    <div class="row"><input class="inp" id="up-name" aria-label="Name of the new project" placeholder="Spring gala" value="${esc(u.name || '')}"><button class="btn line" data-up-again>Read it again</button></div></div>`;
}

// A copied chat only says "[图片]" where a picture was. Docket can't see it, and says so.
const PICTURE = /^\[(?:图片|照片|视频|文件|Image|Photo|Video|File)\]/i;

function reviewHtml(u) {
  const pictures = u.messages.filter((m) => PICTURE.test(m.text)).length;
  const kept = u.changes.filter((c) => c.on).length;
  const used = usedBy(u.changes);
  const skipped = u.messages.filter((m) => !used.has(m.id)).length;
  const title = u.changes.length ? `I found ${plural(u.changes.length, 'update')}` : 'Nothing here changes your projects';
  const missing = u.missing?.length
    ? `<p class="notice">I can't read ${u.missing.map((c) => '#' + esc(c)).join(', ')}. Type /invite @Docket there to add ${u.missing.length === 1 ? 'it' : 'them'}.</p>` : '';
  return `<h2>${esc(title)}</h2>
    <p class="hint">From ${u.from === 'Slack' ? 'Slack' : 'what you gave me'}. Nothing changes until you apply.</p>
    ${u.notice ? `<p class="notice">${esc(u.notice)}</p>` : ''}${missing}
    ${pictures ? `<p class="notice">${plural(pictures, 'picture')} in this chat can't be read. If one shows a decision or a confirmation, add it as a line of your own.</p>` : ''}
    ${somethingNewHtml(u)}
    <div class="rev">
      <section class="revchat"><p class="dsec"><span>What you gave me</span><span class="n">${skipped ? `${plural(skipped, 'message')} skipped` : ''}</span></p>
        <div class="msgs">${u.messages.map((m) => messageHtml(m, used)).join('')}</div></section>
      <section class="revchanges"><p class="dsec"><span>Changes</span><span class="n">${u.changes.length ? `${kept} of ${u.changes.length} kept` : ''}</span></p>
        ${u.changes.map(changeHtml).join('') || '<p class="empty">Small talk, or things the board already knows.</p>'}</section>
    </div>
    <div class="foot">${u.from === 'Slack' ? '<span></span>' : '<button class="link" data-up-back>Back</button>'}<span class="btns"><button class="btn line" data-close>${u.changes.length ? 'Discard' : 'Close'}</button><button class="btn dark" data-up-apply>${kept ? `Apply ${plural(kept, 'change')}` : 'Done'}</button></span></div>`;
}

export function updateHtml(u) {
  if (u.phase === 'reading') return readingHtml(u);
  if (u.phase === 'review') return reviewHtml(u);
  return formHtml(u);
}

// A drafted message, offered right after a tap. Either the reply to a decision that came from a chat,
// or the note to the person a step was just given to or asked about. Docket never sends it.
export function replyHtml(reply) {
  const note = reply.kind === 'message';
  const hint = note
    ? `Written from what's on the board, not by AI. I don't send anything: copy it and send it to ${esc(reply.to)} yourself.`
    : 'Drafted from your decision. I don\'t send anything: copy it and paste it where the question came from.';
  return `<h2>${note ? 'Message' : 'Reply'}${reply.to ? ` to ${esc(reply.to)}` : ''}</h2>
    <p class="hint">${hint}</p>
    <textarea class="inp uptext short" id="reply-text" aria-label="${note ? 'Message' : 'Reply'}">${esc(reply.text)}</textarea>
    ${reply.error ? `<p class="error" role="alert">${esc(reply.error)}</p>` : ''}
    <div class="foot"><span></span><span class="btns"><button class="btn line" data-close>Not now</button><button class="btn dark" data-copy-reply>Copy ${note ? 'message' : 'reply'}</button></span></div>`;
}
