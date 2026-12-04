// The small "A few questions" block at the top of Decisions.
import { openQuestions, describe } from './questions.js';
import { esc } from './format.js';

function questionHtml(q, i) {
  const { title, hint, answers, input } = describe(q);
  const body = q.draft !== undefined
    ? `<div class="draft"><div class="to">You send this one</div><label for="ask-${i}" hidden>Message</label><textarea id="ask-${i}" data-ask="${i}">${esc(q.draft)}</textarea></div>
      <div class="actions"><button class="primary" data-copy-ask="${i}">Copy message</button><button class="ghost" data-back-ask="${i}">Back</button></div>`
    : `<div class="answers">${answers.map((a, j) => `<button data-answer="${i}:${j}">${esc(a.label)}</button>`).join('')}
      <form data-say="${i}"><label for="say-${i}" hidden>${input === 'date' ? 'Pick a date' : 'Something else'}</label>
      <input id="say-${i}" type="${input}" ${input === 'text' ? 'placeholder="Something else" maxlength="200" ' : ''}autocomplete="off" required><button class="link">${input === 'date' ? 'Set date' : 'Send'}</button></form></div>`;
  return `<li><b>${esc(title)}</b>${hint ? `<span class="muted small">${esc(hint)}</span>` : ''}${body}</li>`;
}

export function questionsHtml() {
  const questions = openQuestions();
  if (!questions.length) return '';
  return `<section class="ask"><div class="askh"><h2>A few questions</h2><button class="link" data-skip-questions>Skip</button></div>
    <ul>${questions.map(questionHtml).join('')}</ul></section>`;
}
