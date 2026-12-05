// What Docket knows right now, and every way a tap can change it. Nothing here touches the page.
// main.js saves the board in the browser after each change. The rest of `state` is only what's on screen.
import { seed } from './data.js';
import { realToday, shortDay } from './format.js';

const copy = (value) => JSON.parse(JSON.stringify(value));

// A board is everything worth keeping after a refresh.
export const emptyBoard = () => ({
  club: '',
  today: null,       // only the sample pretends it's another day
  slackAt: null,     // when Slack was last read, as a timestamp
  slackInbox: null,  // what that read brought back, until slice 4 sorts it: { text, links, channels, missing }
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
  Object.assign(state, emptyBoard(), copy(board), { picking: null, panel: null, draft: null, confirmClear: false, undo: null });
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

function plan(project, action, when = '') {
  state.agentPlan.push({ project, action, when, why: 'You approved reminders to the e-board.' });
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
  plan(projectId, suggested || `Reminding ${name} about "${step.title}" before ${shortDay(step.due, boardToday())}.`);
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
  plan(projectId, step.ask?.plan || `Checking in with ${step.owner} on ${shortDay(step.due, boardToday())}.`);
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
  plan(projectId, `Asking ${step.owner} for a new date for "${step.title}".`);
  return `I'll ask ${step.owner} for a new date.`;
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
      status: 'not_started',
      note: '',
      ...(s.why ? { why: s.why } : {}),
      ...(s.source ? { source: s.source } : {}),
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
  const project = addProject({ name: spot.name, type: spot.type, note: `Spotted in ${spot.channel}` });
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
