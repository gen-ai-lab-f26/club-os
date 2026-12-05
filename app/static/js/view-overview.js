// The landing page: what needs the president, then everything they're running.
import { state, boardToday } from './board.js';
import { needsYou, projectStatus, headline, byDate, KIND_LABEL, MAX_CARDS } from './rank.js';
import { esc, whenLabel } from './format.js';

// A button that answers a card. The value is "action|project|step|extra".
const cardButton = (card, button, i) => `<button class="btn ${i === 0 ? 'dark' : 'line'}" data-act="${esc([button.action, card.project, card.step, button.value ?? ''].join('|'))}">${esc(button.label)}</button>`;

function optionsHtml(card) {
  return `<div class="opts">${card.options.map((o, i) => `
    <button class="opt${o.recommended ? ' best' : ''}" data-act="${esc(['decide', card.project, card.step, i].join('|'))}">
      <b>${esc(o.label)}</b>${o.tag ? ` <span class="tag">${esc(o.tag)}</span>` : ''}
      <span>${esc(o.why || '')}</span>
    </button>`).join('')}</div>`;
}

function cardHtml(card) {
  const label = [KIND_LABEL[card.kind], card.name, card.day].filter(Boolean).join(' · ');
  return `<article class="card k-${card.kind}" data-card="${esc(card.step)}">
    <p class="klbl">${esc(label)}</p>
    <h3>${esc(card.headline)}</h3>
    ${card.options ? optionsHtml(card) : `<p class="fact">${esc(card.fact)}</p>`}
    <div class="offer">
      <p>${esc(card.options ? card.fact : card.offer)}</p>
      <div class="btns">${card.buttons.map((b, i) => cardButton(card, b, i)).join('')}</div>
    </div>
  </article>`;
}

function spottedHtml(spot) {
  return `<article class="card spotted">
    <p class="klbl">New project? · Spotted in ${esc(spot.channel)}</p>
    <h3>${esc(spot.headline)}</h3>
    <p class="fact">${esc(spot.fact)}</p>
    <div class="offer">
      <p>${esc(spot.offer)}</p>
      <div class="btns"><button class="btn dark" data-add-spot="${esc(spot.id)}">Add it</button><button class="btn line" data-skip-spot="${esc(spot.id)}">Not a project</button></div>
    </div>
  </article>`;
}

const STATUS_HTML = {
  needs: '<span class="pill">Needs you</span>',
  late: '<span class="st">Late</span>',
  done: '<span class="st">Done</span>',
  ok: '<span class="st">On track</span>',
};

function rowHtml(project, today) {
  const next = project.steps.find((s) => s.status !== 'done' && s.status !== 'confirmed' && !s.missed);
  const calm = project.line || (next ? `Next: ${next.title}` : project.steps.length ? 'All steps done' : 'No steps yet');
  const line = [project.type === 'event' ? whenLabel(project.when) : '', calm].filter(Boolean).join(' · ');
  return `<button class="row" data-go="project:${esc(project.id)}">
    <i class="dot" style="background:${esc(project.color)}"></i>
    <span class="nm">${esc(project.short || project.name)}</span>
    <span class="ln">${esc(line)}</span>
    ${STATUS_HTML[projectStatus(project, today)]}
  </button>`;
}

function questionHtml(q) {
  const project = state.projects.find((p) => p.id === q.project);
  return `<div class="ask">
    <div><p class="muted small">One question, when you have a sec</p>
    <p>${project ? esc(project.short || project.name) + ' · ' : ''}${esc(q.text)}</p></div>
    <div class="btns">${q.answers.map((a, i) => `<button class="btn line sm" data-answer="${i}">${esc(a.label)}</button>`).join('')}</div>
  </div>`;
}

export function overviewHtml() {
  const today = boardToday();
  const cards = needsYou({ ...state, today });
  const [calm, hot] = headline(cards.length);
  const projects = byDate(state.projects);
  return `<h1>${esc(calm)} <span class="${cards.length ? 'hot' : ''}">${esc(hot)}</span></h1>
    <section class="cards">
      ${state.spotted.slice(0, 1).map(spottedHtml).join('')}
      ${cards.slice(0, MAX_CARDS).map(cardHtml).join('')}
    </section>
    ${projects.length ? `<p class="sec">Everything you're running</p><div class="rows">${projects.map((p) => rowHtml(p, today)).join('')}</div>`
      : '<p class="empty">Nothing here yet. Add a project with the + next to Projects.</p>'}
    ${state.question ? questionHtml(state.question) : ''}`;
}
