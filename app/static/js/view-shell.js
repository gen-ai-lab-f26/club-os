// The sidebar and the top bar, the same on every page.
import { state, boardToday, findProject } from './board.js';
import { byDate } from './rank.js';
import { esc, clockOf, longDate, whenLabel } from './format.js';

const navItem = (page, label, dot = '', extra = '') => `<button class="nav${state.page === page ? ' on' : ''}${extra}" data-go="${esc(page)}"${state.page === page ? ' aria-current="page"' : ''}>${dot}<span>${esc(label)}</span></button>`;

function projectItems(type) {
  return byDate(state.projects.filter((p) => (p.type === 'event') === (type === 'event')))
    .map((p) => navItem('project:' + p.id, p.short || p.name, `<i class="dot" style="background:${esc(p.color)}"></i>`, state.flash === p.id ? ' newitem' : ''))
    .join('');
}

// The club's rules sit small at the bottom, next to Settings. An outside tester found them in the
// way between the projects, and every project already shows the rules its own steps cite.
export function sidebarHtml(saveFailed) {
  const events = projectItems('event');
  const other = projectItems('other');
  return `<div class="logo"><i></i>Docket</div>
    ${navItem('overview', 'Overview')}
    <p class="lbl">Projects <button class="plus" data-new-project aria-label="New project">+</button></p>
    ${events ? `<p class="sub">Events</p>${events}` : ''}
    ${other ? `<p class="sub">Other work</p>${other}` : ''}
    ${!events && !other ? '<p class="none">No projects yet.</p>' : ''}
    <div class="grow"></div>
    ${saveFailed ? '<p class="error" role="alert">Not saved. Your browser\'s storage is full or off.</p>' : ''}
    ${navItem('rules', 'How we work', '', ' quiet')}
    ${navItem('settings', 'Settings')}`;
}

// The left side of the top bar: today on the overview, context on a project.
function context() {
  if (state.page.startsWith('project:')) {
    const p = findProject(state.page.slice(8));
    if (!p) return longDate(boardToday());
    return [p.type === 'event' ? whenLabel(p.when) : 'Other work', p.note].filter(Boolean).join(' · ');
  }
  if (state.page === 'rules') return 'Club rules';
  if (state.page === 'settings') return 'Settings';
  return longDate(boardToday());
}

export function topHtml() {
  return `<p class="ctx" id="ctx">${esc(context())}</p>
    <div class="topright">${syncHtml()}<button class="btn dark" data-add-update>+ Add update</button></div>`;
}

// The Slack button. An outside tester couldn't find where to sync, because it used to be a line of
// grey text. Now it's a button that says what it does, with the real time of the last read next to
// it. Messages that are still waiting for a review are offered right beside it: "Review 9 new".
function syncHtml() {
  if (!state.slackOn) return '<button class="btn line sm slackbtn off" data-slack-help><i></i>Connect Slack</button>';
  if (state.slackBusy) return '<span class="sync busy" role="status"><i></i>Reading Slack…</span>';
  const button = '<button class="btn line sm slackbtn" data-sync title="Read Slack again"><i></i>Sync Slack</button>';
  if (state.slackError) return `${button}<span class="readat err" title="${esc(state.slackError)}">Slack couldn't be read. Try again.</span>`;
  const waiting = state.slackInbox?.text ? state.slackInbox.count || 1 : 0;
  const review = waiting ? `<button class="sync new" data-up-slack title="Review what Slack brought in">Review ${waiting} new</button>` : '';
  return `${button}<span class="readat">${state.slackAt ? `Last read ${esc(clockOf(state.slackAt))}` : 'Not read yet'}</span>${review}`;
}

// "Connect Slack" can't connect anything from the page: the token lives on the computer that runs
// Docket. So it says that, and points at the way in that always works.
export function slackHelpHtml() {
  return `<h2>Connect Slack</h2>
    <p class="hint">Slack isn't connected on this copy of Docket, so there's nothing to sync yet.</p>
    <p class="help">When it's connected, Docket reads the last day of the public channels it was invited to and shows what it found behind <b>Review N new</b>. It only reads. It can't post.</p>
    <p class="help">To connect it, whoever runs Docket on their own computer puts a Slack bot token in the <code>.env</code> file as <code>SLACK_BOT_TOKEN</code> and refreshes the page. The README has the steps. The online copy has Slack switched off.</p>
    <p class="help">Until then, paste a chat or type a note with <b>+ Add update</b>. It goes through the same review.</p>
    <div class="foot"><span></span><span class="btns"><button class="btn line" data-close>Close</button><button class="btn dark" data-add-update>+ Add update</button></span></div>`;
}
