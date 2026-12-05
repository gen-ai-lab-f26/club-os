// A tiny stand-in for a browser, so the page's real files can run in macOS's JavaScript engine.
// test_saving.py fills in SETUP. It can't check how anything looks.
const SETUP = JSON.parse(readFile(globalThis.arguments[0]));
const storage = SETUP.storage;
const listeners = {};
const elements = {};
const root = SETUP.root;

function element(id) {
  const classes = new Set();
  return { id, innerHTML: '', textContent: '', hidden: id === 'shade' || id === 'toast', isConnected: true, focus() {}, setAttribute() {}, scrollIntoView() {},
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
    querySelector: () => ({ focus() {}, disabled: false, scrollTop: 0 }) };
}
const listen = (type, callback) => (listeners[type] ||= []).push(callback);
globalThis.document = { getElementById: (id) => (elements[id] ||= element(id)), addEventListener: listen,
  querySelector: () => ({ focus() {}, disabled: false }), activeElement: null };
globalThis.window = { addEventListener: listen, scrollTo() {} };
globalThis.navigator = { clipboard: { writeText: async () => {} } };
globalThis.console = { log: print, warn() {} };
globalThis.AbortSignal = { timeout: () => null };
// Timers only run when a test asks, with the "wait" step, so a toast or animation never races the test.
const timers = new Map();
let timerId = 0;
globalThis.setTimeout = (callback) => { timers.set(++timerId, callback); return timerId; };
globalThis.clearTimeout = (id) => timers.delete(id);
globalThis.URL = function URL(path) { this.path = path; }; // only used to find the JSON files
globalThis.localStorage = {
  getItem: (key) => storage[key] ?? null,
  setItem(key, value) { if (SETUP.storageFull) throw new Error('QuotaExceededError'); storage[key] = value; },
};

const answers = [...SETUP.answers];
let request = null; // a sort this run has no answer for yet
globalThis.fetch = async (url, options) => {
  if (!options) return { json: async () => JSON.parse(readFile(root + '/' + url.path.split('/').pop())) };
  if (options.method === 'GET') return { ok: true, status: 200, json: async () => ({ on: SETUP.slack }) };
  if (!answers.length) { request = options.body; return new Promise(() => {}); }
  const answer = answers.shift();
  return { ok: !answer.status, status: answer.status || 200, json: async () => answer };
};

const tick = async () => { for (let i = 0; i < 50; i += 1) await null; };
const html = () => readFile(root + '/index.html') + Object.values(elements).map((e) => e.innerHTML).join('\n');
const camel = (name) => name.replace(/-(.)/g, (_, c) => c.toUpperCase());

const actions = {
  // Clicks a button, but only if it's really on the page.
  async click(name, value = '') {
    const attribute = value ? `data-${name}="${value}"` : `data-${name}`;
    if (!html().includes(attribute)) throw new Error('No button ' + attribute);
    const button = { dataset: { [camel(name)]: value } };
    listeners.click.forEach((f) => f({ target: { id: '', closest: (s) => (s === 'button' ? button : null) } }));
  },
  async move(index, to) { listeners.change.forEach((f) => f({ target: { value: to, dataset: { move: String(index) } } })); },
  async type(id, value) { listeners.input.forEach((f) => f({ target: { id, value, dataset: {} } })); },
  // Types into a field found by its data attribute, such as a step's name.
  async edit(name, value, text) {
    if (!html().includes(`data-${name}="${value}"`)) throw new Error(`No field data-${name}="${value}"`);
    listeners.input.forEach((f) => f({ target: { id: '', value: text, dataset: { [camel(name)]: value } } }));
  },
  // Picks an option in a select found by its data attribute.
  async choose(name, value, to) {
    if (!html().includes(`data-${name}="${value}"`)) throw new Error(`No select data-${name}="${value}"`);
    listeners.change.forEach((f) => f({ target: { value: to, dataset: { [camel(name)]: value } } }));
  },
  // Lets time pass: runs every timer, and any timers those start.
  async wait() {
    for (let round = 0; round < 50 && timers.size; round += 1) {
      const due = [...timers.values()];
      timers.clear();
      due.forEach((callback) => callback());
      await tick();
    }
  },
  // Types into a form found by its data attribute, then submits it.
  async submit(name, value, text) {
    const attribute = value ? `data-${name}="${value}"` : `data-${name}`;
    if (!html().includes(attribute)) throw new Error('No form ' + attribute);
    listeners.submit.forEach((f) => f({ preventDefault() {}, target: { dataset: { [camel(name)]: value }, querySelector: () => ({ value: text }) } }));
  },
  async otherTab(saved) {
    storage['docket-board'] = saved;
    listeners.storage.forEach((f) => f({ key: 'docket-board' }));
  },
};

await import(root + '/js/main.js');
await tick();
for (const [name, ...values] of SETUP.steps) {
  if (request) break; // the page is waiting for an answer, so the test loads it again with one
  await actions[name](...values);
  await tick();
}
const text = (id) => (elements[id]?.innerHTML || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
print('RESULT' + JSON.stringify({ request, storage, html: elements.view.innerHTML, view: text('view'), side: text('side'), top: text('top'),
  dlg: text('dlg'), toast: text('toast'), modalOpen: !document.getElementById('shade').hidden }));
