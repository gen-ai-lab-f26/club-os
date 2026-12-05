// The simpler pages: How we work and Settings.
import { state } from './board.js';
import { esc } from './format.js';
import { readCode } from './storage.js';

export function rulesHtml() {
  return `<h1 class="big">How we work</h1>
    <p class="runs">The club's rules. Docket uses them when it plans.</p>
    ${state.rules.length ? `<div class="panel">${state.rules.map((r) => `<div class="rule"><p>${esc(r.text)}</p><p class="src">${esc(r.source)}</p></div>`).join('')}</div>`
      : '<p class="empty">No rules yet.</p>'}`;
}

export function settingsHtml() {
  const confirm = state.confirmClear
    ? `<div class="panel warn">
        <p><b>Clear your board?</b> Projects, rules and everything Docket learned will be gone from this browser.</p>
        <div class="btns"><button class="btn dark" data-clear="sample">Load the sample club</button><button class="btn line" data-clear="empty">Start empty</button><button class="btn line" data-keep>Keep my board</button></div>
      </div>`
    : '<button class="btn line" data-start-over>Start over</button>';
  return `<h1 class="big">Settings</h1>
    <p class="sec">Access code</p>
    <p class="runs">Only needed for the online version.</p>
    <input class="inp" id="code" type="password" autocomplete="off" value="${esc(readCode())}" placeholder="Access code">
    <p class="sec">Start over</p>
    <p class="runs">For handing the laptop to the next person.</p>
    ${confirm}`;
}
