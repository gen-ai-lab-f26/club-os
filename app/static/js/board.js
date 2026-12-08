// What Docket knows right now, and every way a tap can change it. Nothing here touches the page.
// main.js saves the board in the browser after each change. The rest of `state` is only what's on screen.
import { seed } from './data.js';
import { realToday, shortDay, dateLabel, daysBetween } from './format.js';
import { dayOfDeadline } from './update.js';

const copy = (value) => JSON.parse(JSON.stringify(value));

// A board is everything worth keeping after a refresh.
export const emptyBoard = () => ({
  club: '',
  today: null,       // only the sample pretends it's another day
  slackAt: null,     // when Slack was last read, as a timestamp
  slackInbox: null,  // what that read brought back and Add update hasn't reviewed yet: { text, links, channels, missing, count }
  slackSeen: [],     // links to the Slack messages already reviewed, so a later read only brings what's new
  people: [],        // the e-board: { name, role }
  rules: [],         // How we work: { id, text, source }
  past: [],          // past projects a step can cite: { id, name, when }
  projects: [],
  agentPlan: [],     // what Docket will do next: { project, action, when, why }
  spotted: [],       // projects Docket noticed in Slack, waiting for a yes or no
  question: null,    // at most one small question
  log: [],           // everything Docket did or was told to do, newest last
  nextId: 1,
});

export const sampleBoard = () => {
  const { _about, ...board } = copy(seed);
  return { ...emptyBoard(), ...board };
};

export const state = {
  ...sampleBoard(),
  // what's on screen
  page: 'overview',  // 'overview', 'rules', 'settings' or 'project:<id>'
  picking: null,     // the step whose owner is being picked, as { project, step }
  panel: null,       // the project page's right panel when switched by hand: 'rules' or 'doing'
  update: null,      // the Add update modal while it's open. See main.js
  reply: null,       // the drafted reply or message shown after a tap: { to, text, kind }
  draft: null,       // the New project modal while it's open. See main.js
  flash: null,       // the project just added, highlighted in the sidebar once
  slackOn: false,    // the server has a Slack token
  slackBusy: false,
  slackError: '',
  confirmClear: false,
  undo: null,        // the board before the last tap
};

export const currentBoard = () => Object.fromEntries(Object.keys(emptyBoard()).map((key) => [key, state[key]]));

export function useBoard(board) {
  Object.assign(state, emptyBoard(), copy(board), { picking: null, panel: null, draft: null, update: null, reply: null, confirmClear: false, undo: null });
  if (state.page.startsWith('project:') && !findProject(state.page.slice(8))) state.page = 'overview';
}

// A saved board is only used if it has the v2 shape.
export const isBoard = (board) => Boolean(board) && Array.isArray(board.projects) && Array.isArray(board.rules);

export const boardToday = () => state.today || realToday();
export const findProject = (id) => state.projects.find((p) => p.id === id);
export const findStep = (projectId, stepId) => findProject(projectId)?.steps.find((s) => s.id === stepId);

function remember() {
  state.undo = copy(currentBoard());
}

export function undo() {
  if (!state.undo) return false;
  useBoard(state.undo);
  return true;
}

function log(project, text) {
  state.log.push({ on: boardToday(), project, text });
}

// A plan can name the step it's about, so it goes away when the step is settled.
function plan(project, action, when = '', step = null) {
  state.agentPlan.push({ project, action, when, why: 'You approved reminders to the e-board.', ...(step ? { step } : {}) });
}

function touch(step) {
  step.changedOn = boardToday();
}

// ---------- the one-tap answers on the overview ----------
// Each returns the line the toast shows.

export function assign(projectId, stepId, name) {
  remember();
  const step = findStep(projectId, stepId);
  step.owner = name;
  touch(step);
  log(projectId, `Made ${name} the owner of "${step.title}".`);
  const suggested = step.ask?.suggest === name && step.ask.plan;
  plan(projectId, suggested || `Reminding ${name} about "${step.title}" before ${shortDay(step.due, boardToday())}.`, '', stepId);
  return `${name} owns it now.`;
}

export function decide(projectId, stepId, index) {
  remember();
  const step = findStep(projectId, stepId);
  const option = step.decision.options[index];
  step.decision.chosen = index;
  step.status = 'done';
  step.note = `Decided: ${option.label}.`;
  touch(step);
  log(projectId, `You decided: ${option.label}.`);
  if (option.plan) plan(projectId, option.plan);
  return `Decided: ${option.label}.`;
}

export function later(projectId, stepId) {
  remember();
  const step = findStep(projectId, stepId);
  step.decision.deferred = true;
  touch(step);
  plan(projectId, `Adding "${step.decision.question}" to the next e-board meeting.`);
  return 'Added to the next e-board meeting.';
}

// "Sounds good" on a late step: Docket follows up so the president doesn't.
export function ack(projectId, stepId) {
  remember();
  const step = findStep(projectId, stepId);
  step.ack = true;
  plan(projectId, step.ask?.plan || `Checking in with ${step.owner} on ${shortDay(step.due, boardToday())}.`, '', stepId);
  return 'Got it. I\'ll follow up.';
}

export function handle(projectId, stepId) {
  remember();
  const step = findStep(projectId, stepId);
  step.ack = true;
  step.handled = true;
  log(projectId, `You're handling "${step.title}".`);
  return 'Okay, it\'s yours. I won\'t follow up.';
}

// "Ask them" on a stuck step.
export function nudge(projectId, stepId) {
  remember();
  const step = findStep(projectId, stepId);
  step.status = 'asked';
  touch(step);
  plan(projectId, `Asking ${step.owner} for a new date for "${step.title}".`, '', stepId);
  return `Marked as asked. The message for ${step.owner} is ready.`;
}

// The message to send after "Assign" or "Ask them". Docket changed the board, but the person it's
// about hasn't heard yet, and an outside tester asked for help with exactly that. It is written from
// what's on the board, with no AI, so it can only say what the board says. Docket never sends it.
export function messageFor(action, projectId, stepId) {
  const project = findProject(projectId);
  const step = findStep(projectId, stepId);
  if (!project || !step?.owner) return null;
  const task = `"${step.title}" for ${project.name}`;
  const late = daysBetween(boardToday(), step.due) < 0;
  if (action === 'assign') {
    const due = step.due ? ` It ${late ? 'was' : 'is'} due ${dateLabel(step.due)}.` : '';
    return { to: step.owner, text: `Hi ${step.owner}, can you own ${task}?${due} Tell me if that doesn't work for you.` };
  }
  if (action === 'nudge') {
    const due = step.due ? `was due ${dateLabel(step.due)}` : 'is still open';
    return { to: step.owner, text: `Hi ${step.owner}, ${task} ${due} and I haven't seen an update. What new date works for you? If something is in the way, tell me.` };
  }
  return null;
}

// The rules a project's steps cite, in the order the steps cite them.
export function rulesFor(project) {
  const ids = [...new Set(project.steps.map((s) => s.source).filter(Boolean))];
  return ids.map((id) => state.rules.find((r) => r.id === id)).filter(Boolean);
}

export const planFor = (project) => state.agentPlan.filter((a) => a.project === project.id);

const COLORS = ['#C7B3E0', '#9CC2E6', '#E4C25E', '#E8A98C', '#9CC79A', '#D9B38C'];

// Words that make a project an event when nobody said. breakdown.py has the same list for its
// templates: change both together.
const EVENT_WORDS = /\b(social|gm|general meeting|meeting|panel|mixer|night|party|talk|workshop|kickoff|formal|gala|fair|trip|dinner|lunch|event|conference|competition|case comp|hackathon|info session|speaker)\b/i;
export const guessType = (name, note = '') => (EVENT_WORDS.test(`${name} ${note}`) ? 'event' : 'other');

// Steps come from the New project modal: { title, due, owner, why, source }.
export function addProject({ name, type = 'other', note = '', when = { kind: 'asap' }, steps = [] }) {
  const id = 'p' + state.nextId++;
  const project = {
    id,
    name,
    type,
    color: COLORS[state.projects.length % COLORS.length],
    note,
    runs: '',
    when,
    line: '',
    steps: steps.map((s, i) => ({
      id: `${id}-s${i + 1}`,
      title: s.title,
      due: s.due || null,
      owner: s.owner || '',
      status: s.status || 'not_started',
      note: s.note || '',
      ...(s.why ? { why: s.why } : {}),
      ...(s.source ? { source: s.source } : {}),
      ...(s.decision ? { decision: s.decision } : {}),
      ...(s.proof ? { proof: s.proof } : {}),
    })),
  };
  state.projects.push(project);
  return project;
}

// The New project modal's "Add project".
export function createProject(draft) {
  remember();
  const when = draft.when === 'asap' || !draft.d1 ? { kind: 'asap' }
    : draft.when === 'range' ? { kind: 'range', date: draft.d1, end: draft.d2 || draft.d1 }
      : { kind: 'deadline', date: draft.d1 };
  const project = addProject({
    name: draft.name.trim(),
    type: draft.type || guessType(draft.name, draft.note),
    note: draft.note.trim(),
    when,
    steps: draft.steps.filter((s) => s.title.trim()).map((s) => ({ ...s, title: s.title.trim() })),
  });
  log(project.id, `Added ${project.name}${draft.ai ? ' with steps Docket drafted' : ''}.`);
  return project;
}

export function addSpotted(id) {
  remember();
  const spot = state.spotted.find((s) => s.id === id);
  state.spotted = state.spotted.filter((s) => s.id !== id);
  const project = addProject({ name: spot.name, type: spot.type, note: `Spotted in ${spot.channel}`,
    when: spot.date ? { kind: 'deadline', date: spot.date } : { kind: 'asap' }, steps: spot.steps || [] });
  project.line = 'Just added';
  log(project.id, `Added ${spot.name}, spotted in ${spot.channel}.`);
  if (spot.plan) plan(project.id, spot.plan);
  return `${spot.name} added.`;
}

export function skipSpotted(id) {
  remember();
  const spot = state.spotted.find((s) => s.id === id);
  state.spotted = state.spotted.filter((s) => s.id !== id);
  log(null, `"${spot.name}" isn't a project.`);
  return 'Okay, I\'ll leave it.';
}

export function answer(index) {
  remember();
  const q = state.question;
  const picked = q.answers[index];
  const step = findStep(q.project, q.step);
  if (step) {
    if (picked.status) step.status = picked.status;
    if (picked.owner) step.owner = picked.owner;
    if (picked.note) step.note = picked.note;
    touch(step);
  }
  log(q.project, `You answered "${q.text}" with "${picked.label}".`);
  state.question = null;
  return 'Thanks, noted.';
}

// ---------- Add update: what a reviewed chat changes ----------
// main.js calls this only after the president has looked at every change. `changes` come from update.js.

const lastQuote = (change) => change.quotes[change.quotes.length - 1] || null;
const proofOf = (quote, from) => (quote ? { who: quote.who, time: quote.time, text: quote.text, from } : null);

// The sorter's decision, in the shape the overview's Decision card draws.
function decisionFrom(decision, detail, quote) {
  const asker = quote?.who || '';
  return {
    question: decision.title,
    fact: decision.why || detail || '',
    options: decision.options.map((o) => ({
      label: o.label,
      why: o.consequence,
      draft: o.draft,
      plan: `Reply ${asker ? `to ${asker} ` : ''}drafted: "${o.draft}"`,
    })),
    later: 'Talk it over',
    ...(asker ? { asker } : {}),
  };
}

// Hand-written card text describes the project as it was. Once a chat changes the project, the
// cards go back to what the steps say, so nothing on the overview is out of date.
function refresh(project, quote) {
  project.line = '';
  if (quote) project.latest = { who: quote.who || 'the chat', on: boardToday(), text: quote.text.length > 120 ? quote.text.slice(0, 118) + '…' : quote.text };
  for (const step of project.steps) {
    if (step.ask) step.ask = step.ask.suggest ? { suggest: step.ask.suggest } : undefined;
  }
}

function applyStep(project, change, from) {
  const quote = lastQuote(change);
  let step = change.step ? project.steps.find((s) => s.id === change.step) : null;
  if (!step) {
    step = { id: `${project.id}-u${state.nextId++}`, title: change.title, due: null, owner: '', status: 'not_started', note: '' };
    project.steps.push(step);
  }
  if (change.conflict) {
    step.status = change.picked ? 'confirmed' : 'asked';
    step.note = change.picked ? `${change.picked}. You picked it.` : `Two answers in the chat: ${change.choices.join(' or ') || 'check which is right'}.`;
  } else if (change.status === 'needs_you' && change.decision) {
    step.decision = decisionFrom(change.decision, change.detail, quote);
    step.owner = step.owner || 'You';
    step.due = dayOfDeadline(change.deadline) || step.due || project.when?.date || null;
    if (change.detail) step.note = change.detail;
  } else if (change.status !== 'needs_you') {
    step.status = change.status;
    if (change.detail) step.note = change.detail;
    if (change.deadline && !step.due) step.due = dayOfDeadline(change.deadline);
  }
  if (quote) step.proof = proofOf(quote, from);
  touch(step);
  // A settled step doesn't need its reminder, or the question that asked about it.
  if (step.status === 'confirmed' || step.status === 'done') {
    state.agentPlan = state.agentPlan.filter((a) => a.step !== step.id);
  }
  if (state.question?.step === step.id) state.question = null;
  refresh(project, quote);
  log(project.id, `${from}: ${step.title} is ${change.conflict && !change.picked ? 'unclear' : change.status === 'needs_you' ? 'waiting on you' : STATUS_WORD[step.status]}.`);
}

const STATUS_WORD = { not_started: 'not started', asked: 'asked', tentative: 'tentative', confirmed: 'confirmed', done: 'done' };

// The steps a chat found for a project that isn't on the board yet.
function stepsFound(change, from) {
  return change.steps.map((s) => ({
    title: s.title,
    status: s.status === 'needs_you' ? 'not_started' : s.status,
    note: s.note,
    due: dayOfDeadline(s.deadline),
    owner: s.status === 'needs_you' && s.decision ? 'You' : '',
    ...(s.status === 'needs_you' && s.decision ? { decision: decisionFrom(s.decision, s.note, s.quotes[s.quotes.length - 1]) } : {}),
    ...(s.quotes.length ? { proof: proofOf(s.quotes[s.quotes.length - 1], from) } : {}),
  }));
}

function spotFrom(change, from) {
  const steps = stepsFound(change, from);
  const said = lastQuote(change);
  return {
    id: 'spot-' + state.nextId++,
    type: guessType(change.name),
    name: change.name,
    channel: from,
    headline: `Looks like there's something new: ${change.name}.`,
    fact: steps.map((s) => s.note).filter(Boolean).slice(0, 2).join(' ') || (said ? `"${said.text}"` : ''),
    offer: `Add it as a project? I'll bring ${steps.length === 1 ? 'the step' : `the ${steps.length} steps`} I found.`,
    date: change.date,
    steps,
  };
}

// Applies the changes the president kept. Returns how many, for the toast.
export function applyUpdate(changes, from = 'your update') {
  remember();
  let count = 0;
  for (const change of changes) {
    if (!change.on) continue;
    if (change.kind === 'project' && change.direct) {
      // The president named this project in the review, so it goes straight onto the board.
      const steps = stepsFound(change, from);
      const added = addProject({ name: change.name, type: guessType(change.name), note: `From ${from.toLowerCase()}`,
        when: change.date ? { kind: 'deadline', date: change.date } : { kind: 'asap' }, steps });
      added.steps.forEach(touch);
      log(added.id, `${from}: added ${change.name} with ${steps.length} step${steps.length === 1 ? '' : 's'}.`);
      count += 1;
      continue;
    }
    if (change.kind === 'project') {
      state.spotted.push(spotFrom(change, from));
      log(null, `${from}: spotted ${change.name}.`);
      count += 1;
      continue;
    }
    const project = findProject(change.project);
    if (!project) continue;
    if (change.kind === 'date') {
      project.when = { kind: 'deadline', date: change.date };
      refresh(project, lastQuote(change));
      log(project.id, `${from}: ${project.name} is on ${change.date}.`);
    } else {
      applyStep(project, change, from);
    }
    count += 1;
  }
  return count;
}

// Slack messages that have been reviewed, kept or not, don't come back on the next read.
export function markSlackSeen() {
  const links = state.slackInbox?.links || [];
  state.slackSeen = [...new Set([...state.slackSeen, ...links])].slice(-800);
  state.slackInbox = null;
}

// Keeps only the Slack messages that haven't been reviewed yet. The lines and links are in the same order.
export function keepNewSlack({ text, links = [], channels = [], missing = [] }) {
  const seen = new Set(state.slackSeen);
  const lines = text ? text.split('\n') : [];
  // A message with a line break in it would shift the pairs, so then nothing is filtered.
  const paired = lines.length === links.length;
  const fresh = lines.map((line, i) => ({ line, link: paired ? links[i] : null })).filter((m) => !m.link || !seen.has(m.link));
  return { text: fresh.map((m) => m.line).join('\n'), links: paired ? fresh.map((m) => m.link) : links, channels, missing, count: fresh.length };
}
