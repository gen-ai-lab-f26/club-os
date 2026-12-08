// What needs the president, decided in code so it's the same every time. Nothing here touches the page.
// Each card is one thing to do in one tap. If Docket can't offer that, it isn't a card.
import { daysBetween, dateLabel, shortDay } from './format.js';

export const STATUSES = {
  not_started: 'Not started',
  asked: 'Asked',
  tentative: 'Tentative',
  confirmed: 'Confirmed',
  done: 'Done',
};

// The order cards are shown in. Ties go to whatever is due first.
const KIND_ORDER = ['no_owner', 'decision', 'stuck', 'late'];
export const KIND_LABEL = { no_owner: 'No owner', decision: 'Decision', stuck: 'Stuck', late: 'Late' };
export const MAX_CARDS = 3;
const NO_OWNER_DAYS = 5; // a step due this soon with nobody on it needs someone now

const settled = (step) => step.status === 'done' || step.status === 'confirmed';
const open = (step) => !settled(step) && !step.missed;

export const isLate = (step) => Boolean(step.wasDue) && step.status !== 'done' && !step.missed;

// Which card a step would make, or null. A step makes at most one card.
export function cardKind(step, today) {
  if (step.decision) return step.decision.chosen === undefined && !step.decision.deferred ? 'decision' : null;
  if (!open(step)) return null;
  if (!step.owner && step.due && daysBetween(today, step.due) <= NO_OWNER_DAYS) return 'no_owner';
  if (isLate(step)) return step.ack ? null : 'late';
  const pastDue = step.due && daysBetween(step.due, today) > 0;
  const nothingNew = !step.changedOn || step.changedOn <= step.due;
  if (pastDue && nothingNew && !step.handled) return 'stuck';
  return null;
}

// The day a card is about: the event's date for an event, else when the step is due.
function cardDay(project, step, kind) {
  if (kind === 'decision') return step.due ? 'By ' + shortDay(step.due, project.today) : '';
  if (kind === 'late') return '';
  const day = project.type === 'event' && project.when?.date ? project.when.date : step.due;
  return shortDay(day, project.today);
}

function cardText(project, step, kind, people) {
  const ask = step.ask || {};
  if (kind === 'decision') {
    const d = step.decision;
    const best = d.options.findIndex((o) => o.recommended);
    return {
      headline: d.question,
      options: d.options,
      fact: d.fact || step.note || '',
      buttons: [
        { label: d.options[best >= 0 ? best : 0].label, action: 'decide', value: best >= 0 ? best : 0 },
        { label: d.later || 'Talk it over', action: 'later' },
      ],
    };
  }
  if (kind === 'no_owner') {
    const who = ask.suggest && people.some((p) => p.name === ask.suggest) ? ask.suggest : null;
    return {
      headline: ask.headline || `${step.title} has no owner.`,
      fact: ask.fact || step.note || `Due ${dateLabel(step.due)}.`,
      offer: who ? `Make ${who} the owner? ${ask.after || `I'll remind ${who} before it's due.`}`
        : 'Pick an owner? I\'ll remind them before it\'s due.',
      buttons: who ? [{ label: `Assign ${who}`, action: 'assign', value: who }, { label: 'Pick someone', action: 'pick' }]
        : [{ label: 'Pick someone', action: 'pick' }],
    };
  }
  if (kind === 'late') {
    return {
      headline: ask.headline || `${step.title} is running late.`,
      fact: ask.fact || `Was due ${dateLabel(step.wasDue)}. ${step.owner} says ${dateLabel(step.due)}.`,
      offer: ask.offer || `I'll check with ${step.owner} on ${shortDay(step.due, project.today)}, so you don't have to.`,
      buttons: [{ label: 'Sounds good', action: 'ack' }, { label: 'I\'ll handle it', action: 'handle' }],
    };
  }
  return { // stuck
    headline: ask.headline || `${step.title} is past its date.`,
    fact: ask.fact || `Was due ${dateLabel(step.due)}. Nothing new since.`,
    offer: `Check in with ${step.owner}? I'll write the message asking for a new date.`,
    buttons: [{ label: `Ask ${step.owner}`, action: 'nudge' }, { label: 'I\'ll handle it', action: 'handle' }],
  };
}

// Every card on the board, best first. The overview shows the first MAX_CARDS.
export function needsYou(board) {
  const today = board.today;
  const cards = [];
  for (const project of board.projects) {
    for (const step of project.steps) {
      const kind = cardKind(step, today);
      if (!kind) continue;
      cards.push({
        kind,
        project: project.id,
        step: step.id,
        name: project.name,
        day: cardDay({ ...project, today }, step, kind),
        due: step.due || '9999-12-31',
        ...cardText(project, step, kind, board.people || []),
      });
    }
  }
  return cards.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.due.localeCompare(b.due));
}

// The status on the right of a project's row.
export function projectStatus(project, today) {
  const kinds = project.steps.map((s) => cardKind(s, today)).filter(Boolean);
  if (kinds.some((k) => k !== 'late')) return 'needs';
  if (project.steps.some(isLate)) return 'late';
  if (project.steps.length && project.steps.every((s) => s.status === 'done' || s.missed)) return 'done';
  return 'ok';
}

export function headline(count) {
  if (!count) return ['All on track.', 'Nothing needs you.'];
  return ['Mostly on track.', `${count} thing${count === 1 ? '' : 's'} need${count === 1 ? 's' : ''} you.`];
}

// Sidebar and overview order: soonest first, ASAP before anything dated.
export function byDate(projects) {
  const key = (p) => (p.when?.kind === 'asap' || !p.when?.date ? '0000' : p.when.date);
  return [...projects].sort((a, b) => key(a).localeCompare(key(b)));
}

// The step that matters most: marked in the data, else the first card, else the next open step.
export function keyStep(project, today) {
  return project.steps.find((s) => s.key && !settled(s))
    || project.steps.find((s) => cardKind(s, today))
    || project.steps.find(open)
    || null;
}
