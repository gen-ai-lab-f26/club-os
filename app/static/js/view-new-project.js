// The New project modal, from design/mocks/new-project.html: a form, the thinking box, then the steps.
import { state } from './board.js';
import { esc, dateLabel } from './format.js';

const WHENS = [['deadline', 'Deadline'], ['range', 'Date range'], ['asap', 'ASAP']];

function whenHtml(d) {
  const seg = `<div class="seg">${WHENS.map(([id, label]) => `<button type="button" data-when="${id}" class="${d.when === id ? 'on' : ''}"${d.when === id ? ' aria-pressed="true"' : ''}>${label}</button>`).join('')}</div>`;
  const date = (id, value, label) => `<input class="inp" type="date" id="${id}" value="${esc(value)}" aria-label="${label}">`;
  if (d.when === 'asap') return seg + '<p class="asap">No fixed date. I\'ll plan for this week and keep it near the top.</p>';
  if (d.when === 'range') return seg + `<div class="row2">${date('np-d1', d.d1, 'Starts')}<span class="muted">to</span>${date('np-d2', d.d2, 'Ends')}</div>`;
  return seg + `<div class="row2">${date('np-d1', d.d1, 'Date')}</div>`;
}

function formHtml(d) {
  return `<h2>New project</h2><p class="hint">An event, a post, a hire, anything the club is working on.</p>
    <div class="f"><label for="np-name">Name</label><input class="inp" id="np-name" value="${esc(d.name)}" placeholder="Holiday social" autocomplete="off"></div>
    ${d.error ? `<p class="error" role="alert">${esc(d.error)}</p>` : ''}
    <div class="f"><label for="np-note">What is it about <span>(optional)</span></label><textarea class="inp" id="np-note" placeholder="End-of-semester social for members, about 60 people">${esc(d.note)}</textarea></div>
    <div class="f"><label>When</label>${whenHtml(d)}</div>
    <div class="foot"><button class="link" data-manual-steps>I'll add steps myself</button><button class="aibtn" data-break-down><span><span class="spark">✦</span> Break it down for me</span></button></div>`;
}

export function thinkingLines(d) {
  const past = state.past.length;
  return [
    `Reading what "${d.name}" is about`,
    `Looking at how ${state.club || 'the club'} ran ${past} past project${past === 1 ? '' : 's'}`,
    'Checking How we work',
    'Drafting steps and dates',
  ];
}

function thinkingHtml(d) {
  const lines = thinkingLines(d).map((line, i) => {
    const cls = i < d.line ? 'tl dn' : i === d.line && !d.error ? 'tl run' : 'tl';
    return `<div class="${cls}"><span class="d"></span>${esc(line)}</div>`;
  }).join('');
  const failed = d.error ? `<p class="error" role="alert">${esc(d.error)}</p>
    <div class="foot"><button class="link" data-manual-steps>I'll add steps myself</button><span class="btns"><button class="btn line" data-np-back>Back</button><button class="btn dark" data-break-down>Try again</button></span></div>` : '';
  return `<h2>${esc(d.name)}</h2>${d.note ? `<p class="hint">${esc(d.note)}</p>` : ''}
    <div class="think${d.error ? ' stopped' : ''}" role="status">${lines}</div>${failed}`;
}

function stepRow(s, i, d) {
  const people = state.people.map((p) => `<option${s.owner === p.name ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
  return `<div class="dstep"${d.animate ? ` style="animation-delay:${(i * 0.12).toFixed(2)}s"` : ' style="animation:none"'}>
    <span class="w">${esc(s.due ? dateLabel(s.due) : 'Set date')}</span>
    <div><input class="t" value="${esc(s.title)}" data-step-title="${i}" aria-label="Step name">
      <select class="own${s.owner ? '' : ' none'}" data-step-owner="${i}" aria-label="Owner"><option value="">Add owner</option>${people}</select>
      ${s.why && s.tag ? `<br><span class="why"><span class="gt">✦</span><b>${esc(s.tag)}</b> ${esc(s.why)}</span>` : ''}
    </div>
    <button class="x" data-del-step="${i}" aria-label="Remove ${esc(s.title)}">×</button>
  </div>`;
}

function stepsHtml(d) {
  const count = `${d.steps.length} step${d.steps.length === 1 ? '' : 's'}`;
  const heading = d.ai ? `<span class="gt">✦ Drafted from how ${esc(state.club || 'the club')} works</span>` : 'Steps';
  return `<h2>${esc(d.name)}</h2>${d.note ? `<p class="hint">${esc(d.note)}</p>` : ''}
    <p class="dsec"><span>${heading}</span><span class="n">${count}</span></p>
    ${d.notice ? `<p class="notice">${esc(d.notice)}</p>` : ''}
    <div class="dsteps">${d.steps.map((s, i) => stepRow(s, i, d)).join('') || '<p class="empty">No steps yet. Add the first one below.</p>'}
      <form class="addstep" data-add-step><span class="muted">+</span><input id="np-new-step" placeholder="Add a step" autocomplete="off"></form>
    </div>
    <div class="foot"><button class="link" data-np-back>Back</button><span class="btns"><button class="btn line" data-close>Cancel</button><button class="btn dark" data-np-add>Add project</button></span></div>`;
}

export function newProjectHtml(d) {
  if (d.phase === 'thinking') return thinkingHtml(d);
  if (d.phase === 'steps') return stepsHtml(d);
  return formHtml(d);
}
