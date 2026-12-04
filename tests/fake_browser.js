// A tiny stand-in for a browser, so the page's real files can run in macOS's JavaScript engine.
// test_saving.py fills in SETUP. It can't check how anything looks.
const SETUP = JSON.parse(readFile(globalThis.arguments[0]));
const storage = SETUP.storage;
const listeners = {};
const elements = {};
const root = SETUP.root;

function element(id) {
  const classes = new Set();
  return { id, innerHTML: '', textContent: '', isConnected: true, focus() {}, setAttribute() {}, scrollIntoView() {},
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
globalThis.setTimeout = () => 0;
globalThis.clearTimeout = () => {};
globalThis.URL = function URL() {}; // only used to find data.json
globalThis.localStorage = {
  getItem: (key) => storage[key] ?? null,
  setItem(key, value) { if (SETUP.storageFull) throw new Error('QuotaExceededError'); storage[key] = value; },
};

const answers = [...SETUP.answers];
let request = null; // a sort this run has no answer for yet
globalThis.fetch = async (url, options) => {
  if (!options) return { json: async () => JSON.parse(readFile(root + '/data.json')) };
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
  async addEvent(name, date) {
    if (!html().includes('data-setup-event')) throw new Error('No form for the first events');
    const fields = { input: { value: name }, '[type="date"]': { value: date } };
    listeners.submit.forEach((f) => f({ preventDefault() {}, target: { dataset: { setupEvent: '' }, querySelector: (s) => fields[s] } }));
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
const text = (id) => (elements[id]?.innerHTML || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
print('RESULT' + JSON.stringify({ request, storage, html: elements.view.innerHTML, view: text('view'), sheet: text('sheet'), sidebar: text('slack') + ' ' + text('srcline'), panel: elements.sheet?.innerHTML || '',
  toast: text('toast'), date: elements.today.textContent, panelOpen: elements.sheet?.classList.contains('on') || false }));
