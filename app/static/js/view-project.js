// A project: what has to be true and by when on the left, How we work or What I'm doing on the right.
// Events and other work use the same layout.
import { state, boardToday, findProject, rulesFor, planFor } from './board.js';
import { cardKind, isLate, keyStep } from './rank.js';
import { esc, dateLabel, daysBetween, monthDay } from './format.js';

// The left column: "Done", "Missed" or the due date.
function whenText(step, today) {
  if (step.missed) return 'Missed';
  if (step.status === 'done') return 'Done';
  if (step.status === 'confirmed' && step.due && daysBetween(step.due, today) >= 0) return 'Done';
  return step.due ? dateLabel(step.due) : 'No date';
}

// The owner chip, then the status chip. Flags (No owner, Late, Needs you) sit on top of the status.
function chips(step, today) {
  const kind = cardKind(step, today);
  const out = [];
  if (step.missed) return `<span class="chip amber">${esc(step.missed)}</span>`;
  if (!step.owner) out.push(`<span class="chip red">No owner</span>`);
  else out.push(`<span class="chip ${step.status === 'done' ? 'green' : 'soft'}">${esc(step.owner)}</span>`);
  if (isLate(step)) out.push('<span class="chip amber">Late</span>');
  else if (kind === 'decision' || kind === 'stuck') out.push('<span class="chip red">Needs you</span>');
  else if (step.status === 'tentative') out.push('<span class="chip blue">Tentative</span>');
  else if (step.status === 'confirmed') out.push('<span class="chip green">Confirmed</span>');
  else if (step.status === 'asked') out.push('<span class="chip soft">Asked</span>');
  // Not started is the quiet default, and Done shows in the left column.
  return out.join('');
}

// How the highlighted step is tinted: red when it needs someone, amber when it's late.
function tint(step, today) {
  const kind = cardKind(step, today);
  if (kind === 'no_owner' || kind === 'stuck' || kind === 'decision') return ' hl red';
  if (isLate(step)) return ' hl amber';
  return ' hl';
}

function stepHtml(step, today, key) {
  const note = step.decision && step.decision.chosen === undefined ? step.decision.question : step.note || step.why;
  return `<li class="step${key ? tint(step, today) : ''}">
    <span class="when">${esc(whenText(step, today))}</span>
    <div><p class="ttl"><b>${esc(step.title)}</b>${chips(step, today)}</p>
    ${note ? `<p class="note">${esc(note)}</p>` : ''}
    ${step.proof ? `<p class="proof">“${esc(step.proof.text)}”${step.proof.who ? ` <span>${esc(step.proof.who)}${step.proof.from ? ', ' + esc(step.proof.from) : ''}</span>` : ''}</p>` : ''}</div>
  </li>`;
}

function rulesPanel(project) {
  const rules = rulesFor(project);
  return `${rules.length ? rules.map((r) => `<div class="rule"><p>${esc(r.text)}</p><p class="src">${esc(r.source)}</p></div>`).join('')
    : '<p class="rule muted">No club rules apply here yet.</p>'}
    <p class="edit">Wrong or missing? <button class="link" data-go="rules">Edit it.</button> Your edits always win.</p>`;
}

function doingPanel(project) {
  const plan = planFor(project);
  const latest = project.latest
    ? `<p class="latest">Latest from ${esc(project.latest.who)}, ${esc(monthDay(project.latest.on))}: "${esc(project.latest.text)}"</p>` : '';
  if (!plan.length && !latest) return '<p class="rule muted">Nothing planned. I\'ll add things here as Slack and your updates come in.</p>';
  return plan.map((a) => `<div class="rule"><p>${esc(a.action)}</p>${a.why ? `<p class="src">${esc(a.why)}</p>` : ''}</div>`).join('') + latest;
}

function panelHtml(project) {
  const which = state.panel || (project.type === 'event' ? 'rules' : 'doing');
  const tab = (id, label) => `<button class="tab${which === id ? ' on' : ''}" data-panel="${id}"${which === id ? ' aria-pressed="true"' : ''}>${label}</button>`;
  return `<aside class="side-panel">
    <div class="tabs">${tab('rules', 'How we work')}${tab('doing', 'What I\'m doing')}</div>
    ${which === 'rules' ? rulesPanel(project) : doingPanel(project)}
  </aside>`;
}

export function projectHtml(id) {
  const project = findProject(id);
  const today = boardToday();
  const key = keyStep(project, today);
  return `<h1 class="big">${esc(project.name)}</h1>
    ${project.runs ? `<p class="runs">${esc(project.runs)}</p>` : ''}
    <div class="two">
      <section>
        <p class="sec">What has to be true, and by when</p>
        ${project.steps.length ? `<ul class="steps">${project.steps.map((s) => stepHtml(s, today, s === key)).join('')}</ul>`
          : '<p class="empty">No steps yet.</p>'}
      </section>
      ${panelHtml(project)}
    </div>`;
}
