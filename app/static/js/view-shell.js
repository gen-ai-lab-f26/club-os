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

export function sidebarHtml(saveFailed) {
  const events = projectItems('event');
  const other = projectItems('other');
  return `<div class="logo"><i></i>Docket</div>
    ${navItem('overview', 'Overview')}
    <p class="lbl">Projects <button class="plus" data-new-project aria-label="New project">+</button></p>
    ${events ? `<p class="sub">Events</p>${events}` : ''}
    ${other ? `<p class="sub">Other work</p>${other}` : ''}
    ${!events && !other ? '<p class="none">No projects yet.</p>' : ''}
    <div class="gap"></div>
    ${navItem('rules', 'How we work')}
    <div class="grow"></div>
    ${saveFailed ? '<p class="error" role="alert">Not saved. Your browser\'s storage is full or off.</p>' : ''}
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

// "Slack read 9:02", the real time of the last read. Tapping it reads again. Messages that are
// still waiting for a review are offered right next to it: "Review 9 new".
function syncHtml() {
  if (!state.slackOn) return '<span class="sync off"><i></i>Slack not connected</span>';
  if (state.slackBusy) return '<span class="sync busy" role="status"><i></i>Reading Slack…</span>';
  if (state.slackError) return `<button class="sync err" data-sync title="${esc(state.slackError)}"><i></i>Slack couldn't be read. Try again</button>`;
  const waiting = state.slackInbox?.text ? state.slackInbox.count || 1 : 0;
  const review = waiting ? `<button class="sync new" data-up-slack title="Review what Slack brought in">Review ${waiting} new</button>` : '';
  return state.slackAt
    ? `<button class="sync" data-sync title="Read Slack again"><i></i>Slack read ${esc(clockOf(state.slackAt))}</button>${review}`
    : '<button class="sync off" data-sync><i></i>Slack not read yet</button>';
}
