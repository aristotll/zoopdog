'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const {createPopupHarness} = require('./support/popup-harness');

const runtimePath = path.join(__dirname, '..', 'scripts', 'userscript', 'popupdict-local.runtime.js');
// popupdict-local.runtime.js was split verbatim into these fragments, concatenated in this order
// (LOCAL_RUNTIME_SOURCES in scripts/build-popupdict-userscript.js), with the runtime itself last.
const runtimeFragmentNames = [
  'local-server.js', 'local-explored-engines.js', 'local-explored-highlight.js', 'local-requests.js',
  'local-form-helpers.js', 'local-modal.js', 'local-selection-bar.js', 'local-nom-form.js',
  'local-nom-order-form.js', 'local-modal-build.js', 'popupdict-local.runtime.js'
];
const runtime = runtimeFragmentNames
  .map((name) => fs.readFileSync(path.join(__dirname, '..', 'scripts', 'userscript', name), 'utf8'))
  .join('\n');
const transport = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'userscript', 'local-transport.js'), 'utf8');
const selectionTools = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'userscript', 'local-selection.js'), 'utf8');
const modalGeometry = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'userscript', 'local-modal-geometry.js'), 'utf8');
const entryDiff = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'userscript', 'local-entry-diff.js'), 'utf8');
const modalGuard = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'userscript', 'local-modal-guard.js'), 'utf8');
const exploredTools = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'userscript', 'local-explored-tools.js'), 'utf8');
const aiSearch = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'userscript', 'local-ai-search.js'), 'utf8');

function element() {
  const listeners = {};
  let textContent = '';
  const node = {
    children: [],
    classList: {add() {}, remove() {}},
    setAttribute() {},
    closest() { return null; },
    dataset: {},
    hidden: false,
    value: '',
    disabled: false,
    checked: false,
    addEventListener(type, listener) { (listeners[type] || (listeners[type] = [])).push(listener); },
    dispatch(type, init = {}) {
      const event = {type, preventDefault() { event.defaultPrevented = true; }, stopPropagation() {}, ...init};
      (listeners[type] || []).forEach((listener) => listener(event));
      return event;
    },
    appendChild(child) { this.children.push(child); },
    querySelector() { return null; },
    get childElementCount() { return this.children.length; }
  };
  Object.defineProperty(node, 'textContent', {
    get() { return textContent; },
    set(value) { textContent = String(value); node.children.length = 0; }
  });
  return node;
}

// What the browser fires when the user presses Enter in a form: a trusted keydown, then the submit.
function userSubmit(form) {
  form.dispatch('keydown', {isTrusted: true, key: 'Enter'});
  return form.dispatch('submit');
}

function createHarness(request) {
  const elements = new Map();
  const document = {
    getElementById(id) { return elements.get(id) || null; },
    createElement() { return element(); },
    // zooWireNotesAll's result rows append plain text nodes alongside the
    // "engines: " <strong> label -- exercised now that zooOpenNomModal
    // auto-runs "Refresh all" on open, not only by a manual button click.
    createTextNode(data) { return {nodeType: 3, textContent: String(data)}; },
    addEventListener() {},
    querySelectorAll() { return []; }
  };
  const context = vm.createContext({
    Promise, JSON, Error, Object, String, Array, Math, Date, isFinite,
    clearTimeout, setTimeout, URL, atob, document,
    setInterval(fn, ms) { const timer = setInterval(fn, ms); timer.unref(); return timer; },
    GM_xmlhttpRequest: request,
    escapeHtml(value) { return String(value); }
  });
  vm.runInContext(transport + '\n' + selectionTools + '\n' + modalGeometry + '\n' + entryDiff + '\n' + modalGuard + '\n' + exploredTools + '\n' + aiSearch + '\n' + runtime, context, {filename: runtimePath});
  return {context, elements, add(id) { const node = element(); elements.set(id, node); return node; }};
}

test('local request rejects when manager drops every callback', async () => {
  const {context} = createHarness(() => {});
  context.ZOO_LOCAL_REQUEST_TIMEOUT = 10;
  await assert.rejects(Promise.race([
    context.zooGetJSON('/healthz'),
    new Promise((resolve, reject) => setTimeout(() => reject(new Error('watchdog missing')), 60))
  ]), /timed out/);
});

test('local request resolves on success, rejects startup exceptions, and ignores late callbacks', async () => {
  let options;
  const {context} = createHarness((next) => { options = next; });
  const request = context.zooGetJSON('/healthz');
  options.onload({status: 200, responseText: '{"ok":true}'});
  options.onerror();
  assert.deepEqual(await request, {ok: true});

  const broken = createHarness(() => { throw new Error('startup failed'); });
  await assert.rejects(broken.context.zooGetJSON('/healthz'), /startup failed/);
});

test('a resized Chữ Nôm modal is saved per site and restored on open', () => {
  const harness = createHarness(() => {});
  const {context} = harness;
  const store = new Map();
  context.location = {hostname: 'www.example.co.uk'};
  context.window = {innerWidth: 1200, innerHeight: 800};
  context.GM_setValue = (key, value) => store.set(key, value);
  context.GM_getValue = (key, fallback) => (store.has(key) ? store.get(key) : fallback);
  const classes = new Set();
  const panel = element();
  panel.style = {};
  panel.classList = {add: (name) => classes.add(name)};
  const modal = {querySelector: () => panel};
  harness.elements.set('m', modal);
  context.document.querySelector = (selector) => (selector === '#m .zd-modal' ? panel : null);
  const events = {};
  panel.addEventListener = (type, fn) => { events[type] = fn; };
  context.document.addEventListener = () => {};
  panel.offsetWidth = 400; panel.offsetHeight = 300;

  context.zooMakeModalResizable('m');
  assert.equal(classes.has('zd-modal-resizable'), true);
  events.pointerdown(); events.pointerup();
  assert.equal(store.size, 0, 'an unchanged size is not stored');
  events.pointerdown(); panel.offsetWidth = 640; panel.offsetHeight = 480; events.pointerup();
  assert.deepEqual([...store.keys()], ['zd-modal-size:example.co.uk:m']);
  assert.deepEqual(JSON.parse(store.get('zd-modal-size:example.co.uk:m')), {width: 640, height: 480});

  panel.style = {};
  context.zooRestoreModalSize('m', panel);
  assert.equal(panel.style.width, '640px');
  assert.equal(panel.style.height, '480px');
});

test('local Chữ Nôm suggestions match characters anywhere in a rendering', () => {
  const {context} = createHarness(() => {});
  assert.deepEqual(
    Array.from(context.zooFilterContainingSuggestions(['𥪝𠊛', '𥪝人', '中人'], '𠊛')),
    ['𥪝𠊛'],
  );
  assert.deepEqual(
    Array.from(context.zooFilterContainingSuggestions(['𥪝𠊛', '𥪝人', '中人'], '𥪝')),
    ['𥪝𠊛', '𥪝人'],
  );
});

test('local containing filter keeps native datalist option values', () => {
  const harness = createHarness(() => {});
  const input = harness.add('input');
  const datalist = harness.add('picker');
  harness.context.zooWireContainingDatalist(input, datalist);
  harness.context.zooFillDatalist('picker', ['𥪝𠊛', '𥪝人']);

  input.value = '𠊛';
  input.dispatch('input');
  assert.deepEqual(datalist.children.map((node) => node.value), ['𥪝𠊛']);
  assert.equal(datalist.children[0].label, '𠊛');
});

test('opening or editing a term clears generated Nôm state before the request settles', () => {
  const harness = createHarness((options) => options.onload({status: 200, responseText: '{}'}));
  const ids = harness.context.ZOO_MODAL_IDS.nom;
  Object.keys(ids).forEach((key) => harness.add(ids[key]));
  harness.context.zooWireNomForm();
  const suggestions = harness.elements.get(ids.suggestions);
  suggestions.appendChild(element());
  const nom = harness.elements.get(ids.nom);
  nom.value = '舊';
  nom.dataset.autofillDefault = '舊';

  harness.context.zooOpenNomModal('mới');
  assert.equal(suggestions.childElementCount, 0);
  assert.equal(nom.value, '');
  assert.equal(nom.dataset.autofillDefault, undefined);

  suggestions.appendChild(element());
  nom.value = '舊';
  nom.dataset.autofillDefault = '舊';
  harness.elements.get(ids.vi).dispatch('input');
  assert.equal(suggestions.childElementCount, 0);
  assert.equal(nom.value, '');
  assert.equal(nom.dataset.autofillDefault, undefined);
});

// The server's /v1/nom/form answer: what the modal renders for a term.
function nomForm(candidates, nextOrder) {
  return JSON.stringify({
    candidates, next_order: nextOrder || 'zoopdog', is_update: false, title: 'Add Chữ Nôm entry', existing_info: ''
  });
}

test('an older candidate response cannot overwrite a newer term', async () => {
  const requests = [];
  const harness = createHarness((options) => requests.push(options));
  const ids = harness.context.ZOO_MODAL_IDS.nom;
  Object.keys(ids).forEach((key) => harness.add(ids[key]));
  harness.context.zooWireNomForm();
  harness.context.zooNomFormState.refresh('cũ');
  harness.context.zooNomFormState.refresh('mới');
  const respond = (text, candidates) => requests
    .filter((request) => request.url.includes('/v1/nom/form') && request.url.includes('vi=' + encodeURIComponent(text)))
    .forEach((request) => request.onload({status: 200, responseText: nomForm(candidates)}));
  respond('mới', ['新']);
  await new Promise((resolve) => setImmediate(resolve));
  respond('cũ', ['舊']);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(harness.elements.get(ids.nom).value, '新');
  assert.equal(harness.elements.get(ids.suggestions).children[0].value, '新');
  requests.forEach((request) => request.onload({
    status: 200,
    responseText: request.url.includes('/v1/nom/form') ? nomForm([]) : '{"candidates":[]}'
  }));
});

test('empty candidates stay empty while failures show recovery guidance and re-enable Notes', async () => {
  let request;
  const harness = createHarness((options) => { request = options; });
  const ids = harness.context.ZOO_MODAL_IDS.nom;
  Object.keys(ids).forEach((key) => harness.add(ids[key]));
  harness.context.zooWireNomForm();
  harness.elements.get(ids.vi).value = 'nhân dân tệ';
  harness.elements.get(ids.notesRefresh).dispatch('click');
  request.onload({status: 200, responseText: '{"candidates":[],"engine":"test"}'});
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(harness.elements.get(ids.notesRefresh).disabled, false);
  assert.doesNotMatch(harness.elements.get(ids.status).textContent, /Reload the page/i);

  harness.elements.get(ids.notesRefresh).dispatch('click');
  request.onerror();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(harness.elements.get(ids.notesRefresh).disabled, false);
  assert.match(harness.elements.get(ids.status).textContent, /Reload the page/i);
});

test('the Chữ Nôm refresh button asks for the zoopdog order and refills the field', async () => {
  const requests = [];
  const harness = createHarness((options) => requests.push(options));
  const ids = harness.context.ZOO_MODAL_IDS.nom;
  Object.keys(ids).forEach((key) => harness.add(ids[key]));
  harness.context.zooWireNomForm();
  harness.elements.get(ids.vi).value = 'mới';
  harness.elements.get(ids.nomRefresh).dispatch('click');
  assert.equal(requests.length, 1);
  assert.match(requests[0].url, /\/v1\/nom\/form/);
  assert.match(requests[0].url, /order=zoopdog/);
  requests[0].onload({status: 200, responseText: nomForm(['乙', '甲'], 'default')});
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(harness.elements.get(ids.nom).value, '乙');
  assert.equal(harness.elements.get(ids.suggestions).children[0].value, '乙');
  // Second click toggles back to the default ranking; third is zoopdog order again.
  harness.elements.get(ids.nomRefresh).dispatch('click');
  assert.equal(requests.length, 2);
  assert.doesNotMatch(requests[1].url, /order=zoopdog/);
  requests[1].onload({status: 200, responseText: nomForm(['甲', '乙'], 'zoopdog')});
  await new Promise((resolve) => setImmediate(resolve));
  harness.elements.get(ids.nomRefresh).dispatch('click');
  assert.match(requests[2].url, /order=zoopdog/);
});

test('selection rect falls back to composed ranges only for shadow-root text', () => {
  const {context} = createHarness(() => {});
  const shadowRect = {width: 40, height: 10, left: 5, top: 6};
  context.document.createRange = () => ({
    setStart() {}, setEnd() {}, getBoundingClientRect() { return shadowRect; },
    cloneContents() { return 'fragment'; }
  });
  context.document.createElement = () => {
    const removed = [];
    return {
      appendChild() {},
      querySelectorAll() { return [{parentNode: {removeChild(n) { removed.push(n); }}}]; },
      get textContent() { return removed.length ? 'T\u1EEB g\u00F3c' : 'T\u1EEB\u81EA g\u00F3c'; }
    };
  };
  const shadowRoot = {nodeType: 11, children: []};
  const host = {nodeType: 1, shadowRoot, children: []};
  const container = {nodeType: 1, children: [host]};
  const seen = [];
  const selection = {
    getComposedRanges(options) {
      seen.push(options.shadowRoots);
      return [{startContainer: {}, startOffset: 0, endContainer: {}, endOffset: 1}];
    }
  };
  const composed = context.zooComposedSelection(selection, container);
  assert.equal(composed.rect, shadowRect);
  assert.equal(composed.text, 'T\u1EEB g\u00F3c');
  assert.equal(seen[0].length, 1);
  assert.equal(seen[0][0], shadowRoot);
  // No shadow roots: never asks the browser.
  assert.equal(context.zooComposedSelection(selection, {nodeType: 1, children: []}), null);
  assert.equal(seen.length, 1);
  // Browser without getComposedRanges keeps the old behaviour.
  assert.equal(context.zooComposedSelection({}, container), null);
});

test('the update preview draws the server diff: changed segment marked, text never parsed as markup', () => {
  const {context} = createHarness(() => {});
  const list = element();
  const changed = context.zooRenderEntryDiff(list, {
    changed: 1,
    rows: [
      {kind: 'key', field: 'VI', badge: 'entry', value: 'Sư thúc'},
      {kind: 'change', field: 'Chữ Nôm', badge: 'locked',
        old: [{text: 'a', changed: false}, {text: '<b>x</b>', changed: true}], new: []},
      {kind: 'context', field: 'Note', badge: 'unchanged', value: ''}
    ]
  });
  assert.equal(changed, 1);
  assert.equal(list.hidden, false);
  assert.equal(list.children.length, 3);
  const old = list.children[1].children[1];
  assert.equal(old.children[1].children[1].textContent, '<b>x</b>', 'changed run is its own node, set as text');
  assert.equal(list.children[1].children[2].children[1].children[0].textContent, '(empty)');
  assert.equal(context.zooRenderEntryDiff(element(), {changed: 0, rows: []}), 0);
});

test('the Chữ Nôm order modal renders the title, hint and default pick the server wrote', async () => {
  const requests = [];
  const harness = createHarness((options) => requests.push(options));
  const ids = harness.context.ZOO_MODAL_IDS.order;
  Object.keys(ids).forEach((key) => harness.add(ids[key]));
  harness.context.zooWireNomOrderForm();
  harness.elements.get(ids.vi).value = 'ba';
  harness.elements.get(ids.caseSensitive).dispatch('change');
  assert.match(requests[0].url, /\/v1\/nom\/order/);
  requests[0].onload({status: 200, responseText: JSON.stringify({
    exists: false, order: [], variants: ['巴', '𠀧', '三'], title: 'Set Chữ Nôm order', existing_info: '',
    current_hint: 'Currently shown as ruby: 巴 · 3 renderings known', pick: '𠀧'
  })});
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(harness.elements.get(ids.nom).value, '𠀧');
  assert.equal(harness.elements.get(ids.title).textContent, 'Set Chữ Nôm order');
  assert.equal(harness.elements.get(ids.current).textContent, 'Currently shown as ruby: 巴 · 3 renderings known');
  assert.equal(harness.elements.get(ids.existingInfo).hidden, true);
  assert.equal(harness.elements.get(ids.suggestions).children.length, 3);
});

test('a guarded save disables the modal actions until it settles and ignores a second submit', async () => {
  const {context} = createHarness(() => {});
  const attrs = {};
  const button = (cancel) => ({
    disabled: false,
    hasAttribute(name) { return cancel && name === 'data-zd-modal-cancel'; },
    matches(selector) { return selector === 'button'; }
  });
  const save = button(false);
  const confirm = button(false);
  const cancel = button(true);
  const modal = {
    querySelectorAll() { return [save, confirm, cancel]; },
    getAttribute(name) { return attrs[name] || null; },
    setAttribute(name, value) { attrs[name] = value; },
    removeAttribute(name) { delete attrs[name]; }
  };
  save.closest = () => modal;
  let release;
  let calls = 0;
  const guarded = context.zooGuard(() => {
    calls += 1;
    return new Promise((resolve) => { release = resolve; });
  });
  const event = {currentTarget: save, preventDefault() {}};
  guarded(event);
  assert.equal(save.disabled, true);
  assert.equal(confirm.disabled, true);
  assert.equal(cancel.disabled, false, 'Cancel stays usable');
  guarded(event);
  assert.equal(calls, 1, 'a second submit while busy is ignored');
  release();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(save.disabled, false);
  assert.equal(confirm.disabled, false);
  guarded(event);
  assert.equal(calls, 2);
});

// -- Reading a selection aloud ------------------------------------------------------------------

function readHarness(answers, confirmAnswer = true) {
  const requests = [];
  const harness = createHarness((options) => {
    requests.push({url: options.url, method: options.method, body: options.data && JSON.parse(options.data), headers: options.headers});
    const next = answers.shift();
    options.onload({status: next.status, responseText: JSON.stringify(next.body)});
  });
  const toast = harness.add('zoopdog-toast');
  const confirms = [];
  harness.context.window = {confirm(message) { confirms.push(message); return confirmAnswer; }};
  return {harness, requests, toast, confirms};
}

test('reading a selection posts it as JSON and toasts the finished label', async () => {
  const {harness, requests, toast} = readHarness([{status: 202, body: {status: 'queued', label: 'vi → en'}}]);
  await harness.context.zooReadSelection('  Hôm nay. The weather.  ');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].method, 'POST');
  assert.equal(requests[0].url, 'http://127.0.0.1:8770/v1/zoopdog/speak');
  assert.deepEqual(requests[0].body, {text: 'Hôm nay. The weather.', confirm: false});
  assert.equal(requests[0].headers['Content-Type'], 'application/json');
  assert.equal(toast.textContent, '🔊 vi → en');
});

test('a long selection asks the user and, on yes, resends with confirm', async () => {
  const {harness, requests, confirms} = readHarness([
    {status: 409, body: {status: 'confirm', reason: 'long_text', message: 'This selection is long (5,000 characters). Add it to the queue anyway?'}},
    {status: 202, body: {status: 'queued', label: 'en'}},
  ]);
  await harness.context.zooReadSelection('word '.repeat(1000));
  assert.deepEqual(confirms, ['This selection is long (5,000 characters). Add it to the queue anyway?']);
  assert.deepEqual(requests.map((request) => request.body.confirm), [false, true]);
});

test('declining the confirmation sends nothing more', async () => {
  const {harness, requests, toast} = readHarness([
    {status: 409, body: {status: 'confirm', reason: 'queue_long', message: '4 readings are already waiting in the queue. Add it to the queue anyway?'}},
  ], false);
  await harness.context.zooReadSelection('hello there');
  assert.equal(requests.length, 1);
  assert.equal(toast.textContent, '');
});

test('a refusal is shown as the server worded it, and empty text is never sent', async () => {
  const {harness, requests, toast} = readHarness([{status: 400, body: {status: 'error', message: 'Nothing to read in the selection.'}}]);
  await harness.context.zooReadSelection('   ');
  assert.equal(requests.length, 0);
  assert.equal(toast.textContent, 'Select some text first');
  await harness.context.zooReadSelection('...');
  assert.equal(toast.textContent, 'Nothing to read in the selection.');
});

test('Alt+R reads the selection by physical key and leaves other chords alone', async () => {
  const {harness, requests} = readHarness([{status: 202, body: {label: 'ja'}}]);
  harness.context.window.getSelection = () => ({toString: () => '今日は', rangeCount: 1});
  const press = (extra) => {
    let prevented = false;
    harness.context.zooHandleReadHotkey({altKey: true, code: 'KeyR', key: '®', preventDefault() { prevented = true; }, ...extra});
    return prevented;
  };
  assert.equal(press({ctrlKey: true}), false);
  assert.equal(press({code: 'KeyT'}), false);
  assert.equal(requests.length, 0);
  assert.equal(press({}), true);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(requests[0].body, {text: '今日は', confirm: false});
});

test('Refresh all retries a failing channel alone and shows it as an error next to the answered ones, once', async () => {
  const seen = [];
  const harness = createHarness((options) => {
    const url = new URL(options.url);
    const q = url.searchParams;
    seen.push(url.search);
    const reply = (body) => options.onload({status: 200, responseText: JSON.stringify(body)});
    if (q.get('engines')) return reply({engines: ['a', 'b']});
    if (q.get('engine') === '1' && !q.get('error')) return options.onerror();
    const answered = {engines: ['a'], label: 'a', text: 'ok'};
    if (q.get('error')) {
      return reply({rows: [answered, {engines: ['b'], label: 'error: b', text: '', error: true, message: '(request failed after 3 retries)'}]});
    }
    return reply({rows: [answered, {engines: ['b'], label: 'waiting: b', text: '', pending: true}]});
  });
  harness.context.ZOO_NOTES_ALL_BASE_DELAY_MS = 0;
  const rows = await harness.context.zooFetchNotesAll('nom-notes', 'a');
  assert.equal(seen.filter((search) => search.includes('engine=1')).length, 5); // 1 + 3 retries + error report
  assert.deepEqual(Array.from(rows, (row) => [row.label, row.text]), [['a', 'ok'], ['error: b', '']]);

  const down = createHarness((options) => options.onerror());
  down.context.ZOO_NOTES_ALL_BASE_DELAY_MS = 0;
  const unreachable = await down.context.zooFetchNotesAll('nom-notes', 'a');
  assert.match(unreachable[0].message, /unreachable/);
});

test('Refresh all draws the buttons the server put on a failing channel and sends its GET', async () => {
  const seen = [];
  const harness = createHarness((options) => {
    const q = new URL(options.url).searchParams;
    seen.push(q);
    const reply = (body) => options.onload({status: 200, responseText: JSON.stringify(body)});
    if (q.get('engines')) return reply({engines: ['ink']});
    if (q.get('channel')) return reply({channel: 'ink', disabled: true});
    return reply({rows: [{
      engines: ['ink'], label: 'failing: ink', text: '', message: '(failed 5 times in a row: HTTP 502)', failing: true,
      actions: [
        {label: 'Disable globally', path: '/v1/suggest', params: {channel: 'ink', disabled: 'global'}},
        {label: 'Disable for this process', path: '/v1/suggest', params: {channel: 'ink', disabled: '1'}}
      ]
    }]});
  });
  const button = harness.add('b');
  const list = harness.add('l');
  harness.context.zooWireNotesAll(button, list, 'nom-notes', () => 'a', 's').run();
  await new Promise((resolve) => setTimeout(resolve, 20));
  const li = list.children[0];
  const global = li.children.find((child) => child.textContent === 'Disable globally');
  const process = li.children.find((child) => child.textContent === 'Disable for this process');
  assert.ok(global && process, 'the row carries both server-made buttons');
  global.dispatch('click');
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(seen[seen.length - 1].get('disabled'), 'global');
  assert.equal(global.textContent, 'Done');
  process.dispatch('click');
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(seen[seen.length - 1].get('channel'), 'ink');
  assert.equal(seen[seen.length - 1].get('disabled'), '1');
});

test('Refresh all waits for a slow channel far longer than the generic request timeout', async () => {
  const timeouts = {};
  const harness = createHarness((options) => {
    const q = new URL(options.url).searchParams;
    timeouts[q.get('engines') ? 'list' : q.get('error') ? 'report' : 'channel'] = options.timeout;
    if (q.get('engines')) return options.onload({status: 200, responseText: JSON.stringify({engines: ['a']})});
    return options.onload({status: 200, responseText: JSON.stringify({rows: [{engines: ['a'], label: 'a', text: 'ok'}]})});
  });
  await harness.context.zooFetchNotesAll('nom-notes', 'a');
  assert.equal(timeouts.list, harness.context.ZOO_LOCAL_REQUEST_TIMEOUT);
  assert.ok(timeouts.channel >= 61000, `channel timeout ${timeouts.channel}`);
});

function googleResult(href) {
  const block = {style: {}, title: '', dataset: {}};
  const anchor = {href, getAttribute() { return href; }, querySelector(sel) { return /h3/.test(sel) ? {} : null; }, closest() { return block; }};
  return {anchor, block};
}

function link(href, extra) {
  const anchor = Object.assign({href, style: {}, dataset: {}, title: '', textContent: '', getAttribute() { return null; },
    querySelector() { return null; }, closest() { return null; }}, extra || {});
  return anchor;
}

test('zooAnchorKeys: the direct host, plus page hints for an opaque /goto link, never Google\'s own host', () => {
  const {context} = createHarness(() => {});
  assert.deepEqual(Array.from(context.zooAnchorKeys(link('https://lifestyle.zingnews.vn/a.html'))), ['lifestyle.zingnews.vn']);
  assert.deepEqual(Array.from(context.zooAnchorKeys(link('https://www.google.com/url?q=https%3A%2F%2Fvdict.com%2Fx'))), ['vdict.com']);
  assert.deepEqual(Array.from(context.zooAnchorKeys(link('https://www.google.com/search?q=x'))), []);
  const goto = link('https://www.google.com/goto?url=CAESx', {
    getAttribute: (name) => (name === 'aria-label' ? 'Tuổi Trẻ' : null),
    closest: () => ({innerText: 'Nhà thuốc Long Châu\nhttps://hellobacsi.com › tam-ly › thau-cam\nThấu cảm là gì?'})});
  const keys = Array.from(context.zooAnchorKeys(goto));
  assert.equal(keys[0], 'Tuổi Trẻ');
  assert.ok(keys.includes('Nhà thuốc Long Châu') && keys.includes('hellobacsi.com'));
});

test('zooPaintExplored paints what the server matched, per key, and clears stale marks', () => {
  const {context} = createHarness(() => {});
  const organic = googleResult('https://lifestyle.zingnews.vn/a.html');
  const wrapped = googleResult('https://www.google.com/url?q=https%3A%2F%2Fvdict.com%2Fx&sa=U');
  const miss = googleResult('https://example.org/');
  const chip = link('https://www.hellobacsi.com/a/b');                       // headingless: an overlay on a chip/card
  const doc = {querySelectorAll: () => [organic.anchor, wrapped.anchor, miss.anchor, chip]};
  const matches = {'lifestyle.zingnews.vn': {color: '#c8f7c5', label: 'Probably explored'}, 'vdict.com': {color: '#eadcff', label: 'Explored: research vdict'}, 'www.hellobacsi.com': {color: '#ffe9a8', label: 'Explored: tts hellobacsi'}};
  assert.equal(context.zooPaintExplored(doc, matches), 3);
  assert.equal(organic.block.style.background, '#c8f7c5');           // organic result: plain background on its block
  assert.equal(organic.block.title, 'Probably explored');
  assert.equal(wrapped.block.style.background, '#eadcff');
  assert.equal(miss.block.style.background, undefined);
  assert.equal(chip.style.mixBlendMode, 'multiply');                 // overlay: tinted and outlined, never covered
  assert.equal(chip.style.outline, '2px solid #ffe9a8');
  context.zooPaintExplored(doc, {});
  assert.equal(organic.block.style.background, '');
  assert.equal(chip.style.outline, '');
});

test('an opaque goto link is painted from the answer to any of its page hints', () => {
  const {context} = createHarness(() => {});
  const card = link('https://www.google.com/goto?url=CAESx', {
    getAttribute: (name) => (name === 'aria-label' ? 'Thấu cảm là gì? Lợi ích' : null),
    closest: () => ({innerText: 'Nhà thuốc Long Châu\nThấu cảm là gì?'})});
  const doc = {querySelectorAll: () => [card]};
  assert.equal(context.zooPaintExplored(doc, {'Nhà thuốc Long Châu': {color: '#c8f7c5', label: 'Explored: dict nhathuoclongchau'}}), 1);
  assert.equal(card.title, 'Explored: dict nhathuoclongchau');
  assert.equal(context.zooPaintExplored({querySelectorAll: () => [link('https://www.google.com/goto?url=CAESy', {getAttribute: () => 'Đăng nhập'})]}, {}), 0);
});

test('explored highlight runs only on a Google search page; keys are asked once, after the server answered', async () => {
  const asked = [];
  const harness = createHarness((options) => {
    const url = new URL(options.url);
    const keys = JSON.parse(url.searchParams.get('keys'));
    asked.push(keys);
    const matches = {};
    if (keys.includes('lifestyle.zingnews.vn')) matches['lifestyle.zingnews.vn'] = {color: '#c8f7c5', label: 'Probably explored (same site as znews.vn)'};
    options.onload({status: 200, responseText: JSON.stringify({version: 'v1', matches})});
  });
  harness.context.localStorage = {getItem: () => null, setItem() {}};
  const hit = googleResult('https://lifestyle.zingnews.vn/a.html');
  const doc = {body: null, querySelectorAll: () => [hit.anchor]};
  assert.equal(await harness.context.zooStartExploredHighlight(doc, {hostname: 'example.org', pathname: '/search'}), false);
  assert.equal(asked.length, 0);
  assert.equal(await harness.context.zooStartExploredHighlight(doc, {hostname: 'www.google.com', pathname: '/search'}), true);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(asked, [[], ['lifestyle.zingnews.vn']]);      // version probe first, then the page's key, once
  assert.equal(hit.block.style.background, '#c8f7c5');
  assert.match(hit.block.title, /Probably explored/);
});

test('explored highlight ignores prior-tab cache, retries failures and paints only answers confirmed by this document', async () => {
  let calls = 0;
  const asked = [];
  const storage = {'zooExploredMatches.v2': JSON.stringify({version: 'old', savedAt: Date.now(), matches: {'vdict.com': {color: '#eadcff', label: 'x'}}})};
  const harness = createHarness((options) => {
    calls += 1;
    if (calls === 1) return options.onerror();
    const keys = JSON.parse(new URL(options.url).searchParams.get('keys'));
    asked.push(keys);
    options.onload({status: 200, responseText: JSON.stringify({version: 'v2', matches: keys.includes('vdict.com') ? {'vdict.com': {color: '#c8f7c5', label: 'y'}} : {}})});
  });
  let oldRemoved = false;
  harness.context.localStorage = {
    getItem() { assert.fail('origin cache must not be read'); },
    setItem() { assert.fail('origin cache must not be written'); },
    removeItem(key) { assert.equal(key, 'zooExploredMatches'); oldRemoved = true; }
  };
  let sharedReads = 0, sharedWrites = 0;
  harness.context.GM_getValue = (k, fallback) => { sharedReads++; return storage[k] || fallback; };
  harness.context.GM_setValue = () => { sharedWrites++; };
  const hit = googleResult('https://vdict.com/x');
  const doc = {body: null, querySelectorAll: () => [hit.anchor]};
  const started = harness.context.zooStartExploredHighlight(doc, {hostname: 'www.google.com', pathname: '/search'});
  assert.notEqual(hit.block.style.background, '#eadcff'); // prior-tab cache, before any reply
  await started; // first attempt failed
  assert.equal(calls, 1);
  await new Promise((resolve) => setTimeout(resolve, 1700)); // first retry (1.5 s): version old -> v2 drops the answers
  assert.equal(calls >= 2, true);
  assert.deepEqual(asked[0], []);
  assert.deepEqual(asked[1], ['vdict.com']);
  assert.equal(hit.block.style.background, '#c8f7c5');
  assert.equal(sharedReads, 0);
  assert.equal(sharedWrites, 0);
  assert.equal(oldRemoved, true);
});

// A repaint that threw was swallowed with no trace ("retry on next tick"), so a page the painter
// cannot handle simply never got colours and nothing said why. It is now reported, once per
// distinct failure, and still retried.
test('explored highlight reports a repaint that throws, once, and keeps going', async () => {
  const harness = createHarness((options) => {
    options.onload({status: 200, responseText: JSON.stringify({version: 'v1', matches: {}})});
  });
  const logged = [];
  harness.context.console = {error: (...args) => logged.push(args)};
  harness.context.localStorage = {getItem: () => null, setItem() {}};
  const doc = {body: null, querySelectorAll() { throw new Error('page broke'); }};
  assert.equal(await harness.context.zooStartExploredHighlight(doc, {hostname: 'www.google.com', pathname: '/search'}), true);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(logged.length, 1, 'the first and the retried failure are the same: reported once');
  assert.equal(logged[0][0], '[Zoopdog explored]');
  assert.match(String(logged[0][1].message), /page broke/);
});

test('explored highlight clears legacy page data and keeps fresh answers only in this document', async () => {
  const page = {zooExploredMatches: JSON.stringify({version: 'v1', matches: {'vdict.com': {color: '#eadcff', label: 'x'}}})};
  const manager = {};
  const harness = createHarness((options) => {
    const keys = JSON.parse(new URL(options.url).searchParams.get('keys'));
    options.onload({status: 200, responseText: JSON.stringify({version: 'v1',
      matches: keys.includes('lifestyle.zingnews.vn') ? {'lifestyle.zingnews.vn': {color: '#c8f7c5', label: 'y'}} : {}})});
  });
  harness.context.localStorage = {getItem: (k) => (k in page ? page[k] : null), setItem: (k, v) => { page[k] = v; },
    removeItem: (k) => { delete page[k]; }};
  harness.context.GM_getValue = (k, fallback) => (k in manager ? manager[k] : fallback);
  harness.context.GM_setValue = (k, v) => { manager[k] = v; };
  const hit = googleResult('https://lifestyle.zingnews.vn/a.html');
  const doc = {body: null, querySelectorAll: () => [hit.anchor]};
  assert.equal(await harness.context.zooStartExploredHighlight(doc, {hostname: 'www.google.com', pathname: '/search'}), true);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(hit.block.style.background, '#c8f7c5');
  assert.equal('zooExploredMatches' in page, false); // the copy an older build left on the page is gone
  assert.deepEqual(manager, {});
});

test('local transport can run with an injected request adapter and preserves error payloads', async () => {
  const transportPath = path.join(__dirname, '..', 'scripts/userscript/local-transport.js');
  const code = fs.readFileSync(transportPath, 'utf8');
  const context = vm.createContext({Promise, Error, JSON, Object, encodeURIComponent, setTimeout, clearTimeout});
  vm.runInContext(code, context);
  let details;
  const request = context.createZooLocalTransport({baseUrl: 'http://127.0.0.1:8770',
    getTimeout: () => 100, send: options => {details = options;}});
  const pending = request('POST', '/v1/test', {word: 'tình cảm'}, '{"x":1}');
  assert.equal(details.url, 'http://127.0.0.1:8770/v1/test?word=t%C3%ACnh%20c%E1%BA%A3m');
  assert.equal(details.data, '{"x":1}');
  details.onload({status: 409, responseText: '{"error":"confirm","confirm":true}'});
  await assert.rejects(pending, error => error.status === 409 && error.payload.confirm);
});

test('order preview uses the same case-sensitive row as the confirmed save', async () => {
  const requests = [];
  const harness = createHarness(options => requests.push(options));
  const ids = harness.context.ZOO_MODAL_IDS.order;
  Object.keys(ids).forEach(key => harness.add(ids[key]));
  harness.context.zooWireNomOrderForm();
  harness.elements.get(ids.vi).value = 'Đỗ';
  harness.elements.get(ids.nom).value = '杜';
  harness.elements.get(ids.caseSensitive).checked = true;
  userSubmit(harness.elements.get(ids.form));
  assert.equal(requests.length, 1);
  assert.match(requests[0].url, /(?:\?|&)preview=1(?:&|$)/);
  assert.match(requests[0].url, /(?:\?|&)caseSensitive=1(?:&|$)/);
  harness.context.zooRenderEntryDiff = () => 1;
  requests[0].onload({status: 200, responseText: JSON.stringify({diff: {changed: 1, rows: [
    {kind: 'key', field: 'VI', value: 'Đỗ'},
    {kind: 'change', field: 'Nôm', new: [{text: '杜', changed: true}]}
  ]}})});
  await new Promise(resolve => setImmediate(resolve));
  harness.elements.get(ids.confirmBtn).dispatch('click', {isTrusted: true});
  assert.equal(requests.length, 2);
  assert.match(requests[1].url, /(?:\?|&)caseSensitive=1(?:&|$)/);
  assert.doesNotMatch(requests[1].url, /(?:\?|&)preview=/);
  assert.equal(new URL(requests[1].url).searchParams.has('revision'), false, 'legacy preview remains supported');
  requests[1].onerror();
});

test('a page script cannot submit or confirm the shard-store forms without the user', async () => {
  const requests = [];
  const harness = createHarness(options => requests.push(options));
  const order = harness.context.ZOO_MODAL_IDS.order;
  const blacklist = harness.context.ZOO_MODAL_IDS.blacklist;
  const nom = harness.context.ZOO_MODAL_IDS.nom;
  [order, blacklist, nom].forEach(ids => Object.keys(ids).forEach(key => harness.add(ids[key])));
  harness.add('zoopdog-toast');
  harness.context.zooBuildModals = () => {};
  harness.context.zooWireNomOrderForm();
  harness.context.zooWireBlacklistForm();
  harness.context.zooWireNomForm();
  harness.elements.get(order.vi).value = 'Đỗ';
  harness.elements.get(order.nom).value = '杜';
  harness.elements.get(blacklist.host).value = 'x.com';
  harness.elements.get(nom.vi).value = 'ba';
  harness.elements.get(nom.nom).value = '巴';
  requests.length = 0;                                    // the Nôm form's own suggestion lookups

  for (const ids of [order, blacklist, nom]) {
    const form = harness.elements.get(ids.form);
    const event = form.dispatch('submit');                // form.requestSubmit() from the page
    assert.equal(event.defaultPrevented, true, 'the page does not navigate either');
    form.dispatch('click', {isTrusted: false, target: {closest: () => ({type: 'submit'})}});
    form.dispatch('submit');                              // a scripted click on Save
    form.dispatch('keydown', {isTrusted: false, key: 'Enter'});
    form.dispatch('submit');
    if (!ids.confirmBtn) continue;                        // the blacklist form writes on submit alone
    harness.elements.get(ids.confirmBtn).dispatch('click');                    // confirmBtn.click()
    harness.elements.get(ids.confirmBtn).dispatch('click', {isTrusted: false});
  }
  assert.equal(requests.length, 0);

  const form = harness.elements.get(blacklist.form);
  form.dispatch('click', {isTrusted: true, target: {closest: () => ({type: 'submit'})}});
  form.dispatch('submit');                                // the user's own click on the submit button
  form.dispatch('submit');                                // ... does not let the page submit again
  assert.equal(requests.length, 1);
  assert.match(requests[0].url, /\/v1\/explored-sites\/blacklist/);
  harness.elements.get(order.confirmBtn).dispatch('click', {isTrusted: true});
  assert.equal(requests.length, 1, 'even a trusted click requires a preview');
  userSubmit(harness.elements.get(order.form));
  requests[1].onload({status: 200, responseText: JSON.stringify({
    revision: 'trusted-preview', key: {field: 'vi', value: 'Đỗ'},
    changes: [{field: 'preferred', from: '左', to: '杜'}], unchanged: []
  })});
  await new Promise(resolve => setImmediate(resolve));
  harness.elements.get(order.confirmBtn).dispatch('click', {isTrusted: false});
  assert.equal(requests.length, 2, 'preview does not allow a scripted click');
  harness.elements.get(order.confirmBtn).dispatch('click', {isTrusted: true});
  assert.equal(requests.length, 3, 'a trusted click on Confirm still writes');
  assert.equal(new URL(requests[2].url).searchParams.get('revision'), 'trusted-preview');
  requests[0].onerror();
  requests[2].onerror();
});

test('local suggestions accept legacy and current response fixtures', async () => {
  const contract = require('./fixtures/local-mode-contract.json');
  for (const response of [contract.examples.suggestLegacy, contract.examples.suggestCurrent]) {
    let request;
    const harness = createHarness(options => {request = options;});
    const pending = harness.context.zooFetchSuggestions('nom', 'ba');
    request.onload({status: 200, responseText: JSON.stringify(response)});
    assert.deepEqual(Array.from(await pending), ['巴']);
  }
});

test('local form surfaces the reader validation-error fixture', async () => {
  const contract = require('./fixtures/local-mode-contract.json');
  let request;
  const harness = createHarness(options => {request = options;});
  const pending = harness.context.zooFetchNomForm('ba');
  request.onload({status: 422, responseText: JSON.stringify(contract.examples.validationError)});
  await assert.rejects(pending, error => error.status === 422 && error.message === 'vi is required');
});

test('local selection wrappers use injected page caret and selection', () => {
  const {context} = createHarness(() => {});
  const node = {nodeType: 3, parentElement: {closest: () => ({closest: () => true})}};
  const selected = [];
  context.zdCaretFromPoint = point => ({node, offset: point.x});
  context.document.createRange = () => ({collapsed: true, setStart(_node, offset) { this.start = offset; },
    setEnd(_node, offset) { this.collapsed = offset <= this.start; }});
  context.window = {getSelection: () => ({removeAllRanges() {}, addRange(range) { selected.push(range); }})};
  assert.ok(context.zooAnnotationInLinkAt(0, 0));
  context.zooSelectBetweenPoints({x: 0, y: 0}, {x: 2, y: 0});
  assert.equal(selected.length, 1);
});

test('the blacklist modal starts with the link host and the default reason, and posts what was edited', async () => {
  const requests = [];
  const harness = createHarness((options) => {
    requests.push(options);
    const url = new URL(options.url);
    if (url.searchParams.get('host') === 'localhost') return options.onload({status: 422, responseText: JSON.stringify({error: 'host is not a site'})});
    options.onload({status: 200, responseText: JSON.stringify({domain: 'x.com', reason: url.searchParams.get('reason'), replaced: false, entry: {label: 'No need to explore: cloudflare', color: '#d9d9d9'}})});
  });
  const ids = harness.context.ZOO_MODAL_IDS.blacklist;
  const nodes = {};
  Object.keys(ids).forEach((key) => { nodes[key] = harness.add(ids[key]); });
  const toast = harness.add('zoopdog-toast');
  harness.context.zooBuildModals = () => {};          // the DOM-built modals are not under test here
  harness.context.zooWireBlacklistForm();
  const done = [];
  harness.context.zooOpenBlacklistModal('www.x.com', (data) => done.push(data));
  assert.equal(nodes.host.value, 'www.x.com');
  assert.equal(nodes.reason.value, 'no search');
  assert.equal(nodes.backdrop.hidden, false);

  nodes.host.value = '';
  userSubmit(nodes.form);
  assert.match(nodes.status.textContent, /required/);
  assert.equal(requests.length, 0);

  nodes.host.value = 'localhost';
  userSubmit(nodes.form);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(nodes.status.textContent, 'host is not a site');   // the server's own refusal, shown in the modal
  assert.equal(nodes.backdrop.hidden, false);

  nodes.host.value = 'https://www.x.com/y';
  nodes.reason.value = 'cloudflare';
  userSubmit(nodes.form);
  await new Promise((resolve) => setTimeout(resolve, 10));
  const post = requests[requests.length - 1];
  assert.equal(post.method, 'POST');
  const query = new URL(post.url);
  assert.equal(query.pathname, '/v1/explored-sites/blacklist');
  assert.equal(query.searchParams.get('host'), 'https://www.x.com/y');
  assert.equal(query.searchParams.get('reason'), 'cloudflare');
  assert.equal(nodes.backdrop.hidden, true);
  assert.match(toast.textContent, /Blacklisted x\.com: cloudflare/);
  assert.equal(done.length, 1);
  assert.equal(done[0].domain, 'x.com');
});

test('hovering an uncoloured link offers refresh, which asks again for every uncoloured link of the page and colours what is explored', async () => {
  const asked = [];
  let explored = false;
  const harness = createHarness((options) => {
    const keys = JSON.parse(new URL(options.url).searchParams.get('keys'));
    asked.push(keys);
    const matches = explored && keys.includes('newsite.example.vn') ? {'newsite.example.vn': {color: '#c8f7c5', label: 'Explored: dict newsite'}} : {};
    options.onload({status: 200, responseText: JSON.stringify({version: 'v1', matches})});
  });
  harness.context.localStorage = {getItem: () => null, setItem() {}};
  const toast = harness.add('zoopdog-toast');
  harness.context.zooBuildModals = () => {};
  const anchor = link('https://newsite.example.vn/a');
  const other = link('https://other.example.vn/b');
  const handlers = {};
  const made = [];
  const heading = element();
  heading.querySelector = function(selector) { return this.children.find((c) => selector.endsWith(c.className)) || null; };
  anchor.querySelector = () => heading;
  const doc = {
    body: {appendChild: (child) => made.push(child)}, defaultView: {innerWidth: 1000},
    querySelectorAll: () => [anchor, other], createElement: () => { const n = element(); n.style = {}; return n; },
    addEventListener: (type, fn) => { handlers[type] = fn; }
  };
  anchor.getBoundingClientRect = () => ({top: 10, right: 400, left: 0});
  await harness.context.zooStartExploredHighlight(doc, {hostname: 'www.google.com', pathname: '/search'});
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(asked, [[], ['newsite.example.vn', 'other.example.vn']]);      // probe, then the page's keys once: not explored yet
  assert.equal(anchor.dataset.zooExplored, undefined);

  assert.equal(heading.children.length, 1, 'the inline buttons are there without any hover');
  assert.deepEqual(heading.children[0].children.map((b) => b.textContent), ['↻', '⛔']);
  handlers.mouseover({target: {closest: () => anchor}});
  const pill = made[0];
  assert.equal(pill.hidden, false);
  explored = true;                                            // a plugin was added meanwhile
  pill.children[0].dispatch('click');
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(asked[2], ['newsite.example.vn', 'other.example.vn']);   // the clicked link first, then every other uncoloured one
  assert.equal(anchor.style.background, '#c8f7c5');
  assert.equal(anchor.title, 'Explored: dict newsite');
  assert.match(toast.textContent, /Refreshed 2 site\(s\): 1 now coloured/);
});

// Regression (2026-11-05): the auto-filled Chữ Nôm default ("糖蜜") was wiped on focus, so a
// mouse press to select one character emptied the field under the caret, and a late
// suggestion fetch rewrote it again; the browser's selection offsets then pointed at the wrong
// character ("select 糖, delete -> 蜜 went"). A pointer-focused field keeps its text.
function wiredDefaultField() {
  const harness = createHarness(() => {});
  const input = element();
  harness.context.document.activeElement = input;
  harness.context.zooWireDatalistAutoClear(input, () => false);
  input.value = '糖蜜';
  input.dataset.autofillDefault = '糖蜜';
  return {harness, input};
}

test('a mouse press into the untouched default keeps its text so a character can be selected', () => {
  const {input} = wiredDefaultField();
  input.dispatch('mousedown');
  input.dispatch('focus');
  assert.equal(input.value, '糖蜜');
});

test('keyboard focus still clears the untouched default so the full datalist shows', () => {
  const {input} = wiredDefaultField();
  input.dispatch('focus');
  assert.equal(input.value, '');
  input.dispatch('blur');
  assert.equal(input.value, '糖蜜');
});

test('a late suggestion refill never rewrites a field the pointer is working in', () => {
  const {harness, input} = wiredDefaultField();
  input.dispatch('mousedown');
  input.dispatch('focus');
  harness.context.zooSetAutofillDefaultLive(input, '塘密', () => false);
  assert.equal(input.value, '塘密');
  input.dispatch('blur');
  input.value = '';
  harness.context.zooSetAutofillDefaultLive(input, '塘密', () => false);
  assert.equal(input.value, '', 'keyboard focus keeps the field blank for the datalist');
});

test('the search icon asks the server to open the tabs (CDP, same profile) and only falls back to window.open', () => {
  const start = runtime.indexOf('function zooOpenGoogleSearch');
  const body = runtime.slice(start, runtime.indexOf('// Each channel is asked', start));
  assert.match(body, /zooPost\('\/v1\/web-search\/open', \{ q: term, from: window\.location\.href \}\)/);
  assert.match(body, /data && data\.opened \? \[\]/);
  assert.doesNotMatch(body, /google\.com\/search/);
});

test('the search fallback opens only http(s) links from the reader server', async () => {
  const {context} = createHarness((options) => {
    options.onload({status: 200, responseText: JSON.stringify({opened: 0, urls: [
      {url: 'https://www.google.com/search?q=ba'},
      {url: 'javascript:alert(document.cookie)'},
      {url: 'JavaScript:alert(1)'},
      {url: 'data:text/html,<script>alert(1)</script>'},
      {url: 'http://127.0.0.1:8770/control'},
      {url: 'not a url'},
      {}
    ]})});
  });
  const opened = [];
  context.window = {location: {href: 'https://example.com/page'}, open: (url) => { opened.push(url); }};
  await context.zooOpenGoogleSearch('ba');
  assert.deepEqual(opened, ['https://www.google.com/search?q=ba', 'http://127.0.0.1:8770/control']);
});

test('the search button notes its term before the reader opens the AI search tabs', async () => {
  const store = new Map();
  let notedBeforeRequest;
  const {context} = createHarness((options) => {
    notedBeforeRequest = store.get('zooAiSearchPending');
    options.onload({status: 200, responseText: JSON.stringify({opened: 2, urls: []})});
  });
  context.GM_setValue = (key, value) => store.set(key, value);
  context.window = {location: {href: 'https://example.com/page'}, open() {}};
  await context.zooOpenGoogleSearch(' bánh mì ');
  assert.equal(JSON.parse(notedBeforeRequest).text, 'bánh mì');
});

function onEngine(context, hostname, pathname) {
  context.ZOO_ENGINE = context.zooSearchEngineFor({hostname, pathname});
  assert.ok(context.ZOO_ENGINE, hostname);
}

test('Yahoo Japan Agent i chat recognises external citations and excludes Yahoo navigation', () => {
  const {context} = createHarness(() => {});
  onEngine(context, 'search.yahoo.co.jp', '/chat/s/n');
  assert.equal(context.ZOO_ENGINE.id, 'yahoo-jp-ai');
  assert.deepEqual(Array.from(context.zooAnchorKeys(link('https://www.youdao.com/'))), ['www.youdao.com']);
  assert.deepEqual(Array.from(context.zooAnchorKeys(link('https://login.yahoo.co.jp/'))), []);
});

test('Ecosia result feedback is not a search result', () => {
  const {context} = createHarness(() => {});
  onEngine(context, 'www.ecosia.org', '/search');
  const feedback = link('https://support.google.com/legal/troubleshooter/1114905', {
    closest: (selector) => selector === '.organic-result-feedback__content__links' ? {} : null
  });
  assert.deepEqual(Array.from(context.zooAnchorKeys(feedback)), []);
});

test('Coc Coc search navigation is not a result', () => {
  const {context} = createHarness(() => {});
  onEngine(context, 'coccoc.com', '/search');
  const navigation = link('https://www.google.com.vn/search?q=youdao', {
    closest: (selector) => selector === '[class*="topNavigationBar-"], [class*="OtherSearchEngines-"]' ? {} : null
  });
  assert.deepEqual(Array.from(context.zooAnchorKeys(navigation)), []);
});

test('Coc Coc opaque result gets its destination host from its result card', () => {
  const {context} = createHarness(() => {});
  onEngine(context, 'coccoc.com', '/search');
  const card = {querySelectorAll: () => [{textContent: 'https://www.youdao.com'}]};
  const a = link('https://coccoc.com/composer/goto?url=opaque', {
    closest: (selector) => selector === '[class*="card_type_"]' ? card : null
  });
  assert.equal(context.zooAnchorKeys(a)[0], 'www.youdao.com');
});

test('Gibiru and Brave colours override site CSS on results', () => {
  const {context} = createHarness(() => {});
  for (const [host, path] of [['gibiru.com', '/results.html'], ['search.brave.com', '/ask'], ['search.brave.com', '/search']]) {
    onEngine(context, host, path);
    const applied = [];
    const style = {setProperty: (...args) => applied.push(args)};
    const block = {style, dataset: {}};
    const a = link('https://www.youdao.com/', {style, closest: (selector) => selector === '#mixed-main .snippet' ? block : null});
    context.zooPaintExplored({querySelectorAll: () => [a]}, {'www.youdao.com': {color: '#c8f7c5', label: 'Explored'}});
    assert.ok(applied.some(([name, , priority]) => name === 'background' && priority === 'important'));
  }
});

test('every listed search engine is recognised by host and path, and unlisted pages are not', () => {
  const {context} = createHarness(() => {});
  const pages = {google: ['www.google.com', '/search'], bing: ['www.bing.com', '/search'], duckduckgo: ['duckduckgo.com', '/'],
    yahoo: ['search.yahoo.com', '/search'], 'yahoo-jp': ['search.yahoo.co.jp', '/search'], baidu: ['www.baidu.com', '/s'],
    brave: ['search.brave.com', '/search'], ecosia: ['www.ecosia.org', '/search'], startpage: ['www.startpage.com', '/do/search'],
    qwant: ['www.qwant.com', '/'], naver: ['search.naver.com', '/search.naver'], seznam: ['search.seznam.cz', '/']};
  Object.keys(pages).forEach((id) => assert.equal(context.zooSearchEngineFor({hostname: pages[id][0], pathname: pages[id][1]}).id, id));
  assert.equal(context.zooSearchEngineFor({hostname: 'www.bing.com', pathname: '/images/search'}), null);
  assert.equal(context.zooSearchEngineFor({hostname: 'yandex.com', pathname: '/'}), null);
});

test('Bing redirect links are decoded to their target host; Baidu reads the result container\'s mu; own hosts are never keys', () => {
  const {context} = createHarness(() => {});
  const target = Buffer.from('https://luatvietnam.vn/dat-dai/x.html').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  onEngine(context, 'www.bing.com', '/search');
  assert.deepEqual(Array.from(context.zooAnchorKeys(link('https://www.bing.com/ck/a?!&&p=abc&u=a1' + target + '&ntb=1'))), ['luatvietnam.vn']);
  assert.deepEqual(Array.from(context.zooAnchorKeys(link('https://www.bing.com/images/search?q=x'))), []);
  assert.deepEqual(Array.from(context.zooAnchorKeys(link('https://thuvienphapluat.vn/a'))), ['thuvienphapluat.vn']);
  onEngine(context, 'www.baidu.com', '/s');
  const inResult = link('http://www.baidu.com/link?url=abc', {closest: (sel) => (sel === '[mu]' ? {getAttribute: () => 'https://hikidasu.com/p/1'} : null)});
  assert.deepEqual(Array.from(context.zooAnchorKeys(inResult)), ['hikidasu.com']);
  onEngine(context, 'duckduckgo.com', '/');
  assert.deepEqual(Array.from(context.zooAnchorKeys(link('https://duckduckgo.com/?q=x'))), []);
});

test('on a non-Google engine the whole result block is painted, a sibling link without an answer does not wipe it, AI/loose links are tinted', () => {
  const {context} = createHarness(() => {});
  onEngine(context, 'www.bing.com', '/search');
  const block = {style: {}, title: '', dataset: {}};
  const inBlock = (href) => link(href, {closest: () => block});
  const title = inBlock('https://luatvietnam.vn/a');
  const favicon = inBlock('https://www.bing.com/images/search?q=x');          // same block, no key, no answer
  const aiChip = link('https://www.hellobacsi.com/a');                         // outside any block (AI answer citation)
  const doc = {querySelectorAll: () => [title, favicon, aiChip]};
  const matches = {'luatvietnam.vn': {color: '#c8f7c5', label: 'Explored'}, 'www.hellobacsi.com': {color: '#ffe9a8', label: 'Explored: tts'}};
  assert.equal(context.zooPaintExplored(doc, matches), 2);
  assert.equal(block.style.background, '#c8f7c5');
  assert.equal(block.dataset.zooExplored, '1');
  assert.equal(aiChip.style.mixBlendMode, 'multiply');
  context.zooPaintExplored(doc, {});
  assert.equal(block.style.background, '');                                    // cleared once no link of the block has an answer
  assert.equal(aiChip.style.outline, '');
});

test('Sogou redirect links take the host from the address shown in the result; Yandex and Kagi are recognised', () => {
  const {context} = createHarness(() => {});
  assert.equal(context.zooSearchEngineFor({hostname: 'yandex.com', pathname: '/search/'}).id, 'yandex');
  assert.equal(context.zooSearchEngineFor({hostname: 'kagi.com', pathname: '/search'}).id, 'kagi');
  onEngine(context, 'www.sogou.com', '/web');
  const shown = {children: [], textContent: ' https://helpx.adobe.com/vn/photoshop/... '};
  const title = {children: [{}], textContent: 'Adobe // other'};
  const box = {querySelectorAll: () => [title, shown]};
  const redirect = link('https://www.sogou.com/link?url=abc', {closest: () => box});
  assert.deepEqual(Array.from(context.zooAnchorKeys(redirect)), ['helpx.adobe.com']);
  assert.deepEqual(Array.from(context.zooAnchorKeys(link('https://www.sogou.com/web?query=x'))), []);
});

test('Refresh all hands every cumulative reply to onRows while slower channels are still asked', async () => {
  const harness = createHarness((options) => {
    const q = new URL(options.url).searchParams;
    const reply = (body) => options.onload({status: 200, responseText: JSON.stringify(body)});
    if (q.get('engines')) return reply({engines: ['a', 'b']});
    if (q.get('engine') === '0') return reply({rows: [{engines: ['a'], label: 'a', text: 'ok'}, {engines: ['b'], label: 'waiting: b', text: '', pending: true}]});
    return reply({rows: [{engines: ['a'], label: 'a', text: 'ok'}, {engines: ['b'], label: 'b', text: 'late'}]});
  });
  const seen = [];
  await harness.context.zooFetchNotesAll('nom-notes', 'a', (rows) => seen.push(rows.map((row) => row.label).join('|')));
  assert.deepEqual(seen, ['a|waiting: b', 'a|b']);
});

test('Refresh all drops the stream when its box closes and does not fall back to per-channel requests', async () => {
  const urls = [];
  let aborted = 0;
  const harness = createHarness((options) => {
    urls.push(options.url);
    return {abort() { aborted += 1; options.onabort(); }};
  });
  const control = {cancelled: false, abort: null};
  const pending = harness.context.zooFetchNotesAll('nom-notes', 'a', undefined, control);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(urls.length, 1);
  assert.match(urls[0], /\/v1\/suggest\/stream/);
  control.cancelled = true;
  control.abort();
  assert.deepEqual(Array.from(await pending), []);
  assert.equal(aborted, 1);
  assert.equal(urls.length, 1, 'no per-channel request after the close');
});

test('Refresh all sends no further per-channel request once cancelled', async () => {
  const seen = [];
  const control = {cancelled: false, abort: null};
  const harness = createHarness((options) => {
    const q = new URL(options.url).searchParams;
    seen.push(options.url);
    if (options.url.includes('/v1/suggest/stream')) return options.onerror();
    const reply = (body) => options.onload({status: 200, responseText: JSON.stringify(body)});
    if (q.get('engines')) return reply({engines: ['a', 'b', 'c', 'd', 'e', 'f', 'g']});
    control.cancelled = true; // the box closes while the first channels are being asked
    return reply({rows: [{engines: ['a'], label: 'a', text: 'ok'}]});
  });
  await harness.context.zooFetchNotesAll('nom-notes', 'a', undefined, control);
  const asked = seen.filter((url) => url.includes('engine=')).length;
  assert.ok(asked >= 1 && asked < 7, 'asked ' + asked + ' of 7 channels');
});

test('an abort the user did not ask for falls back to the per-channel requests (review finding 14)', async () => {
  const paths = [];
  const harness = createHarness((options) => {
    const url = new URL(options.url);
    paths.push(url.pathname + (url.searchParams.get('engines') ? '?engines' : ''));
    const reply = (body) => options.onload({status: 200, responseText: JSON.stringify(body)});
    if (url.pathname === '/v1/suggest/stream') {
      options.onprogress({responseText: JSON.stringify({rows: [{engines: ['a'], label: 'waiting: a', text: '', pending: true}]}) + '\n'});
      return options.onabort(); // the manager cut it (page unload, its own cut-off)
    }
    if (url.searchParams.get('engines')) return reply({engines: ['a']});
    return reply({rows: [{engines: ['a'], label: 'a', text: 'ok'}]});
  });
  const rows = await harness.context.zooFetchNotesAll('nom-notes', 'a', undefined, {cancelled: false, abort: null});
  assert.equal(rows[0].text, 'ok', 'the waiting row was not taken as final');
  assert.deepEqual(paths, ['/v1/suggest/stream', '/v1/suggest?engines', '/v1/suggest']);
});

test('closing the box during a per-channel Refresh all draws no late reply and frees the button (review finding 2)', async () => {
  const held = [];
  let word = 'A';
  const harness = createHarness((options) => {
    const url = new URL(options.url);
    const reply = (body) => options.onload({status: 200, responseText: JSON.stringify(body)});
    if (url.pathname === '/v1/suggest/stream') return options.onerror();
    if (url.searchParams.get('engines')) return reply({engines: ['a']});
    const text = url.searchParams.get('text');
    if (text === 'A') { held.push(() => reply({rows: [{engines: ['a'], label: 'a', text: 'late answer for A'}]})); return undefined; }
    return reply({rows: [{engines: ['a'], label: 'a', text: 'answer for ' + text}]});
  });
  const button = harness.add('b');
  const list = harness.add('l');
  const wired = harness.context.zooWireNotesAll(button, list, 'nom-notes', () => word, 's');
  wired.run();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(held.length, 1, 'the channel of A is in flight');
  assert.equal(button.disabled, true);
  wired.cancel();
  assert.equal(button.disabled, false, 'the button is free again at once');
  word = 'B';
  wired.run();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(list.children[0].children[1].textContent, 'answer for B');
  held.forEach((send) => send());
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(list.children[0].children[1].textContent, 'answer for B', "A's late reply is not drawn into B's list");
  assert.equal(button.disabled, false);
});

test('Refresh all reads every channel from one streamed request and falls back to per-channel ones without it', async () => {
  const lines = [
    {entry: {engine: 'a'}, rows: [{engines: ['a'], label: 'a', text: 'ok'}, {engines: ['b'], label: 'waiting: b', text: '', pending: true}]},
    {entry: {engine: 'b'}, rows: [{engines: ['a'], label: 'a', text: 'ok'}, {engines: ['b'], label: 'b', text: 'late'}]},
    {done: true}
  ].map((line) => JSON.stringify(line) + '\n').join('');
  const urls = [];
  const harness = createHarness((options) => {
    urls.push(options.url);
    const cut = Math.floor(lines.length / 2);
    options.onprogress({responseText: lines.slice(0, cut)}); // a line cut in half is not consumed yet
    options.onload({status: 200, responseText: lines});
  });
  const seen = [];
  const rows = await harness.context.zooFetchNotesAll('nom-notes', 'a', (r) => seen.push(r.map((row) => row.label).join('|')));
  assert.equal(urls.length, 1);
  assert.match(urls[0], /\/v1\/suggest\/stream\?kind=nom-notes/);
  assert.deepEqual(seen, ['a|waiting: b', 'a|b']);
  assert.equal(rows[1].text, 'late');

  const fallback = [];
  const old = createHarness((options) => {
    const url = new URL(options.url);
    fallback.push(url.pathname);
    const reply = (body) => options.onload({status: 200, responseText: JSON.stringify(body)});
    if (url.pathname === '/v1/suggest/stream') return options.onload({status: 404, responseText: '{}'});
    if (url.searchParams.get('engines')) return reply({engines: ['a']});
    return reply({rows: [{engines: ['a'], label: 'a', text: 'ok'}]});
  });
  const got = await old.context.zooFetchNotesAll('nom-notes', 'a');
  assert.equal(got[0].text, 'ok');
  assert.equal(fallback[0], '/v1/suggest/stream');
});

test('Refresh all redraws the list at most once per second while streamed replies arrive', async () => {
  const lines = [1, 2, 3, 4, 5].map((n) => JSON.stringify({entry: {engine: 'a'}, rows: [{engines: ['a'], label: 'a', text: 'v' + n}]}) + '\n')
    .join('') + JSON.stringify({done: true}) + '\n';
  const harness = createHarness((options) => {
    let sent = 0;
    for (const line of lines.split('\n').filter(Boolean)) {
      sent += line.length + 1;
      options.onprogress({responseText: lines.slice(0, sent)});
    }
    options.onload({status: 200, responseText: lines});
  });
  const button = harness.add('b');
  const list = harness.add('l');
  let appended = 0;
  const append = list.appendChild;
  list.appendChild = function(child) { appended += 1; return append.call(this, child); };
  harness.context.zooWireNotesAll(button, list, 'nom-notes', () => 'a', 's').run();
  await new Promise((resolve) => setTimeout(resolve, 30));
  // the "Asking..." line, the first reply at once and the final rows; the replies between are held back
  assert.ok(appended <= 3, 'drew ' + appended + ' rows');
  assert.equal(list.children[0].children[1].textContent, 'v5');
});

test('new regional and AI result pages are recognised without matching unrelated sites', () => {
  const {context} = createHarness(() => {});
  const pages = [
    ['tw.search.yahoo.com', '/search'], ['hk.search.yahoo.com', '/search'], ['www.so.com', '/s'],
    ['search.daum.net', '/search'], ['so.toutiao.com', '/search'], ['coccoc.com', '/search'],
    ['www.mojeek.com', '/search'], ['swisscows.com', '/en/web'], ['marginalia-search.com', '/search'],
    ['www.bing.com', '/copilotsearch'], ['ai.so.com', '/search/'], ['felo.ai', '/search/abc'],
    ['metaso.cn', '/search/123'], ['www.kimi.com', '/chat/123'], ['wenxin.baidu.com', '/search'],
    ['chat.qwen.ai', '/c/abc'], ['yuanbao.tencent.com', '/chat/abc'], ['grok.com', '/c/abc'],
    ['ai-hay.vn', '/question-id'], ['wiby.me', '/'], ['gerdoo.me', '/search/'],
  ];
  for (const [hostname, pathname] of pages) assert.ok(context.zooSearchEngineFor({hostname, pathname}), `${hostname}${pathname}`);
  assert.equal(context.zooSearchEngineFor({hostname: 'random.example', pathname: '/search'}), null);
});

test('360 search redirect links use data-mdurl and never blacklist the redirect host', () => {
  const {context} = createHarness(() => {});
  onEngine(context, 'www.so.com', '/s');
  const result = link('https://www.so.com/link?m=opaque', {getAttribute: (name) => name === 'data-mdurl' ? 'https://vdict.com/word' : null});
  assert.deepEqual(Array.from(context.zooAnchorKeys(result)), ['vdict.com']);
  assert.deepEqual(Array.from(context.zooAnchorKeys(link('https://www.so.com/link?m=opaque'))), []);
});

test('new search page references exclude navigation and site-owned links', () => {
  const {context} = createHarness(() => {});
  onEngine(context, 'metaso.cn', '/search/123');
  assert.deepEqual(Array.from(context.zooAnchorKeys(link('https://vdict.com/hello'))), ['vdict.com']);
  assert.deepEqual(Array.from(context.zooAnchorKeys(link('https://metaso.cn/settings'))), []);
  const nav = link('https://facebook.com/foo', {closest: (selector) => /header/.test(selector) ? {} : null});
  assert.deepEqual(Array.from(context.zooAnchorKeys(nav)), []);
});

test('Yahoo redirect URLs reveal the original result host', () => {
  const {context} = createHarness(() => {});
  onEngine(context, 'hk.search.yahoo.com', '/search');
  const result = link('https://r.search.yahoo.com/_ylt=abc/RU=https%3a%2f%2fvdict.com%2fword/RK=2/RS=abc');
  assert.deepEqual(Array.from(context.zooAnchorKeys(result)), ['vdict.com']);
});

test('AI citation tools remain available after the citation is coloured', async () => {
  const harness = createHarness((options) => options.onload({status: 200, responseText: '{"version":"v1","matches":{}}'}));
  harness.context.localStorage = {getItem: () => null, setItem() {}};
  let options;
  harness.context.zooExploredToolsCreate = (deps) => { options = deps; return {attach() {}, decorate() {}, hide() {}}; };
  const anchor = link('https://vdict.com/entry');
  anchor.dataset.zooExplored = '1';
  await harness.context.zooStartExploredHighlight({body: null, querySelectorAll: () => []}, {hostname: 'metaso.cn', pathname: '/search/id'});
  assert.equal(options.eligible(anchor), true);
});

test('coloured Brave results without headings still offer hover controls', async () => {
  const harness = createHarness((options) => options.onload({status: 200, responseText: '{"version":"v1","matches":{}}'}));
  harness.context.localStorage = {getItem: () => null, setItem() {}};
  let options;
  harness.context.zooExploredToolsCreate = (deps) => { options = deps; return {attach() {}, decorate() {}, hide() {}}; };
  const block = {dataset: {zooExplored: '1'}};
  const anchor = link('https://vdict.com/entry', {closest: () => block});
  await harness.context.zooStartExploredHighlight({body: null, querySelectorAll: () => []}, {hostname: 'search.brave.com', pathname: '/search'});
  assert.equal(options.eligible(anchor), true);
});

test('all built-in reader search URLs are recognised by the local highlighter', {skip: !fs.existsSync('/Users/cheng/mine/book-translator/scripts/web_search.py')}, () => {
  const child = require('node:child_process');
  const lines = child.execFileSync('/Users/cheng/mine/book-translator/.venv/bin/python', ['-c',
    'from scripts.web_search import ENGINES; import json; print(json.dumps([(e.id,e.url) for e in ENGINES]))'],
    {cwd: '/Users/cheng/mine/book-translator', encoding: 'utf8'});
  const {context} = createHarness(() => {});
  for (const [id, template] of JSON.parse(lines)) {
    const url = new URL(template.replace('{q}', 'hello'));
    assert.ok(context.zooSearchEngineFor({hostname: url.hostname, pathname: url.pathname}), `${id}: ${url.href}`);
  }
});

test('new AI channel refreshes the actual source and opens blacklist with its host', async () => {
  const requests = [];
  const harness = createHarness((options) => {
    const keys = JSON.parse(new URL(options.url).searchParams.get('keys'));
    requests.push(keys);
    options.onload({status: 200, responseText: JSON.stringify({version: 'v1', matches: {}})});
  });
  harness.context.localStorage = {getItem: () => null, setItem() {}};
  let tools, blacklisted;
  harness.context.zooExploredToolsCreate = (deps) => { tools = deps; return {attach() {}, decorate() {}, hide() {}}; };
  harness.context.zooBuildModals = () => {};
  harness.context.zooShowToast = () => {};
  harness.context.zooOpenBlacklistModal = (host) => { blacklisted = host; };
  const anchor = link('https://vdict.com/article');
  await harness.context.zooStartExploredHighlight({body: null, querySelectorAll: () => [anchor]}, {hostname: 'metaso.cn', pathname: '/search/id'});
  await tools.refresh(anchor);
  tools.blacklist(anchor);
  assert.equal(blacklisted, 'vdict.com');
  assert.ok(requests.some((keys) => keys.includes('vdict.com')));
});

test('AI mode ignores provider navigation links on sibling domains', () => {
  const {context} = createHarness(() => {});
  onEngine(context, 'ai.so.com', '/search/');
  assert.deepEqual(Array.from(context.zooAnchorKeys(link('https://www.so.com/s?q=x'))), []);
  assert.deepEqual(Array.from(context.zooAnchorKeys(link('https://vdict.com/entry'))), ['vdict.com']);
});

test('MetaSo chat URLs remain recognised after the search redirects', () => {
  const {context} = createHarness(() => {});
  assert.equal(context.zooSearchEngineFor({hostname: 'metaso.cn', pathname: '/chat/2119411307674038273'})?.id, 'metaso');
});

test('MetaSo source cards expose the real source host for colouring and blacklist', () => {
  const {context} = createHarness(() => {});
  onEngine(context, 'metaso.cn', '/chat/123');
  const card = link('', {getAttribute: name => name === 'data-zoo-result-url' ? 'https://www.youdao.com/' : null});
  assert.match(context.ZOO_ENGINE.scope, /search-origin-box/);
  assert.deepEqual(Array.from(context.zooAnchorKeys(card)), ['www.youdao.com']);
  assert.equal(context.zooExploredBlock(card), card);
});

test('Bing Copilot response iframe has a citation-aware layout', () => {
  const {context} = createHarness(() => {});
  const frame = context.zooSearchEngineFor({hostname: 'www.bing.com', pathname: '/search', search: '?cpltsrchif=1'});
  assert.equal(frame?.id, 'bing-copilot-frame');
  assert.equal(frame.scope, 'a[href]');
  assert.equal(context.zooSearchEngineFor({hostname: 'www.bing.com', pathname: '/search', search: '?q=abc'}).id, 'bing');
});

test('local build: the popup asks the reader server and embeds no dictionary', async () => {
  const harness = createPopupHarness({
    localMode: true,
    serverLookup: true,
    serverAnswer: (context) => ({key: 'bạn', wordCount: 1, results: [[['bạn'], [['friend', '']]]], context})
  });
  assert.equal(harness.source.includes('"bạn"'), false, 'no dictionary text in the script');
  harness.pointerMove(5, 5);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(harness.requests.length, 1);
  assert.match(harness.requests[0].url, /\/v1\/zoopdog\/lookup\?context=/);
  assert.equal(harness.lastHover, 'shown');
});

test('local build: a miss from the server shows nothing', async () => {
  const harness = createPopupHarness({localMode: true, serverLookup: true});
  harness.pointerMove(5, 5);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(harness.lastHover, 'nolookup');
});


test('order discards an old preview and keeps the current form open until an acknowledged write', async () => {
  const requests = [];
  const h = createHarness(options => requests.push(options));
  const ids = h.context.ZOO_MODAL_IDS.order;
  const nodes = {};
  Object.keys(ids).forEach(key => { nodes[key] = h.add(ids[key]); });
  h.context.zooWireNomOrderForm();
  nodes.vi.value = 'Đỗ'; nodes.nom.value = '杜'; nodes.confirmBtn.hidden = true;
  userSubmit(nodes.form);
  assert.equal(requests.length, 1);
  nodes.nom.value = '逗'; nodes.nom.dispatch('input');
  const preview = code => JSON.stringify({key: {field: 'vi', value: 'Đỗ'},
    changes: [{field: 'preferred', from: '左', to: code}], unchanged: []});
  requests[0].onload({status: 200, responseText: preview('杜')});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(nodes.confirmBtn.hidden, true);
  nodes.confirmBtn.dispatch('click', {isTrusted: true});
  assert.equal(requests.length, 1);
  userSubmit(nodes.form);
  assert.equal(new URL(requests[1].url).searchParams.get('nom'), '逗');
  requests[1].onload({status: 200, responseText: preview('逗')});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(nodes.confirmBtn.hidden, false);
  nodes.confirmBtn.dispatch('click', {isTrusted: true});
  assert.equal(new URL(requests[2].url).searchParams.get('nom'), '逗');
  assert.equal(new URL(requests[2].url).searchParams.has('preview'), false);
  requests[2].onload({status: 200, responseText: '{}'});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(nodes.backdrop.hidden, false);
  assert.match(nodes.status.textContent, /did not confirm/u);
  nodes.confirmBtn.dispatch('click', {isTrusted: true});
  requests[3].onload({status: 200, responseText: '{"status":"updated","vi":"Đỗ"}'});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(nodes.backdrop.hidden, true);
});

test('local transport rejects a successful status when a write receives a non-JSON page', async () => {
  let request;
  const {context} = createHarness(options => { request = options; });
  const pending = context.zooPost('/v1/nom/entries', {vi: 'thử'});
  request.onload({status: 200, responseText: '<html>Login</html>'});
  await assert.rejects(pending, error => error.status === 200 && /check whether/u.test(error.message));
});

test('explored match retries transient failure and cannot import stale replies after a version change', async () => {
  const h = createHarness(() => {});
  let now = 1000;
  h.context.Date = {now: () => now};
  const ticks = new Map(), requests = [];
  h.context.setInterval = (fn, millis) => { ticks.set(millis, fn); };
  h.context.zooGetJSON = (_route, params) => new Promise((resolve, reject) => {
    requests.push({keys: JSON.parse(params.keys), resolve, reject});
  });
  const hit = googleResult('https://vdict.com/x');
  const doc = {body: null, querySelectorAll: () => [hit.anchor]};
  const started = h.context.zooStartExploredHighlight(doc, {hostname: 'www.google.com', pathname: '/search'});
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const matches = color => ({'vdict.com': {color, label: color}});
  assert.deepEqual(requests[0].keys, []);
  requests[0].resolve({version: 'v1', matches: {}});
  await started;
  assert.deepEqual(requests[1].keys, ['vdict.com']);
  requests[1].reject(new Error('offline'));
  await flush();
  ticks.get(2500)();
  assert.equal(requests.length, 2, 'do not retry before backoff');
  now += 2500;
  ticks.get(2500)();
  assert.deepEqual(requests[2].keys, ['vdict.com']);
  ticks.get(h.context.ZOO_EXPLORED_REFRESH_MS)();
  assert.deepEqual(requests[3].keys, []);
  requests[3].resolve({version: 'v2', matches: {}});
  await flush();
  assert.deepEqual(requests[4].keys, ['vdict.com']);
  requests[4].resolve({version: 'v2', matches: matches('#00ff00')});
  await flush();
  requests[2].resolve({version: 'v1', matches: matches('#ff0000')});
  await flush();
  assert.equal(hit.block.style.background, '#00ff00');
  ticks.get(2500)();
  assert.equal(requests.length, 5, 'the completed request stays deduplicated');
});

test('local built popup ignores earlier lookup with the same word at a different context', async () => {
  const h = createPopupHarness({localMode: true, serverLookup: true, serverAutoReply: false});
  h.pointerMove(5, 5);
  h.text.data = 'bạn thân';
  h.pointerMove(6, 5);
  assert.equal(h.requests.length, 2);
  assert.notEqual(h.requests[0].url, h.requests[1].url);
  const hit = {key: 'bạn', wordCount: 1, results: [[['bạn'], [['friend', '']]]]};
  h.requests[1].onload({status: 200, responseText: JSON.stringify(hit)});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.lastHover, 'shown');
  h.requests[0].onload({status: 200, responseText: '{}'});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.lastHover, 'shown', 'stale miss cannot clear the current result');
});

test('entry update discards a late response after changing the term inputs', async () => {
  const writes = [];
  const h = createHarness(options => {
    const url = new URL(options.url);
    if (url.pathname === '/v1/nom/form') {
      options.onload({status: 200, responseText: JSON.stringify({
        candidates: ['杜'], next_order: '', is_update: true, title: 'Update', existing_info: ''
      })});
    } else if (url.pathname === '/v1/nom/entries') {
      writes.push(options);
    } else {
      options.onload({status: 200, responseText: '{"candidates":[]}'});
    }
  });
  const ids = h.context.ZOO_MODAL_IDS.nom;
  const nodes = {};
  Object.keys(ids).forEach(key => { nodes[key] = h.add(ids[key]); });
  h.context.zooWireNomForm();
  nodes.vi.value = 'Đỗ';
  h.context.zooNomFormState.refresh(nodes.vi.value);
  await new Promise(resolve => setImmediate(resolve));
  nodes.nom.value = '杜'; nodes.confirmBtn.hidden = true;
  userSubmit(nodes.form);
  assert.equal(new URL(writes[0].url).searchParams.get('preview'), '1');
  nodes.nom.value = '逗'; nodes.nom.dispatch('input');
  const preview = value => JSON.stringify({
    key: {field: 'vi', value: 'Đỗ'},
    changes: [{field: 'nom', from: '左', to: value}], unchanged: []
  });
  writes[0].onload({status: 200, responseText: preview('杜')});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(nodes.confirmBtn.hidden, true);
  userSubmit(nodes.form);
  writes[1].onload({status: 200, responseText: preview('逗')});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(nodes.confirmBtn.hidden, false);
  nodes.confirmBtn.dispatch('click', {isTrusted: true});
  assert.equal(new URL(writes[2].url).searchParams.get('nom'), '逗');
  assert.equal(new URL(writes[2].url).searchParams.has('preview'), false);
  // A known successful write for the earlier fields does not dismiss the new edit.
  nodes.nom.value = '斗'; nodes.nom.dispatch('input');
  writes[2].onload({status: 200, responseText: '{"status":"updated","vi":"Đỗ"}'});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(nodes.backdrop.hidden, false);
  assert.equal(nodes.confirmBtn.hidden, true);
});

test('legacy and semantic preview errors or hidden changes cannot arm confirmation', () => {
  const {context} = createHarness(() => {});
  const key = {kind: 'key', field: 'VI', value: 'bạn'};
  const change = {kind: 'change', field: 'Nôm', old: [{text: '右'}], new: [{text: '左', changed: true}]};
  const good = {diff: {rows: [key, change], changed: 1}};
  const read = payload => context.zooReadNomPreview(payload, 'bạn');
  assert.equal(read(good).changed, 1);
  // The reader sends `old: null` for a brand-new field (term 'ly' in the order modal): not an error.
  assert.equal(read({diff: {rows: [key, {...change, old: null}], changed: 1}}).changed, 1);
  for (const payload of [
    {...good, error: 'preview refused'},
    {diff: {rows: [], changed: 1}},
    {diff: {rows: [key, {...change, new: undefined}], changed: 1}},
    {diff: {rows: [key, {...change, new: [null]}], changed: 1}},
    {diff: {rows: [{...key, value: 'other'}, change], changed: 1}},
    {error: 'preview refused', key: {field: 'vi', value: 'bạn'}, changes: [], unchanged: []}
  ]) assert.throws(() => read(payload), /usable preview/u);
});

test('local built popup rejects a still-connected text node edited during lookup without hover', async () => {
  const h = createPopupHarness({localMode: true, serverLookup: true, serverAutoReply: false});
  const hit = {key: 'bạn', wordCount: 1, results: [[['bạn'], [['friend', '']]]]};
  h.pointerMove(5, 5);
  const original = h.text.data;
  h.text.data = 'thay đổi';
  h.requests[0].onload({status: 200, responseText: JSON.stringify(hit)});
  await new Promise(resolve => setImmediate(resolve));
  assert.notEqual(h.lastHover, 'shown');
  h.text.data = original;
  h.pointerMove(5, 5);
  assert.equal(h.requests.length, 2, 'invalidated origin can be looked up again');
  h.requests[1].onload({status: 200, responseText: JSON.stringify(hit)});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.lastHover, 'shown');
});

for (const kind of ['nom', 'order']) {
  test(`the ${kind} modal binds confirm to the server revision and requires a new preview on conflict`, async () => {
    const writes = [], toasts = [];
    const term = 'Đỗ';
    const path = kind === 'nom' ? '/v1/nom/entries' : '/v1/nom/order';
    const h = createHarness(options => {
      const url = new URL(options.url);
      if (url.pathname === path && options.method === 'POST') { writes.push(options); return; }
      const payload = url.pathname === '/v1/nom/form'
        ? {candidates: ['杜'], next_order: '', is_update: true, title: 'Update', existing_info: ''}
        : {candidates: []};
      options.onload({status: 200, responseText: JSON.stringify(payload)});
    });
    h.context.zooShowToast = message => toasts.push(message);
    const ids = h.context.ZOO_MODAL_IDS[kind];
    const nodes = {};
    Object.keys(ids).forEach(key => { nodes[key] = h.add(ids[key]); });
    const flush = () => new Promise(resolve => setImmediate(resolve));
    nodes.vi.value = term;
    nodes.nom.value = '逗';
    nodes.confirmBtn.hidden = true;
    if (kind === 'nom') {
      h.context.zooWireNomForm();
      h.context.zooNomFormState.refresh(term);
      await flush();
      nodes.nom.value = '逗';
      nodes.replace.checked = true;
    } else {
      h.context.zooWireNomOrderForm();
      nodes.caseSensitive.checked = true;
    }
    const preview = revision => JSON.stringify({key: {field: 'vi', value: term},
      changes: [{field: 'nom', from: '杜', to: '逗'}], unchanged: [], revision});
    const params = index => new URL(writes[index].url).searchParams;
    userSubmit(nodes.form);
    assert.equal(params(0).get('preview'), '1');
    assert.equal(params(0).has('revision'), false);
    writes[0].onload({status: 200, responseText: preview('rev:exact/1+2')});
    await flush();
    nodes.confirmBtn.dispatch('click', {isTrusted: true});
    assert.equal(params(1).get('revision'), 'rev:exact/1+2');
    assert.equal(params(1).has('preview'), false);
    assert.equal(params(1).get('nom'), '逗');
    assert.equal(params(1).get(kind === 'nom' ? 'replace' : 'caseSensitive'), '1');
    writes[1].onload({status: 409, responseText: '{"error":"conflict","code":"stale_nom_revision"}'});
    await flush();
    assert.equal(nodes.backdrop.hidden, false);
    assert.equal(nodes.confirmBtn.hidden, true);
    assert.equal(nodes.saveBtn.hidden, false);
    assert.equal(nodes.nom.value, '逗');
    assert.equal(nodes.diffPreview.childElementCount, 0);
    assert.match(nodes.status.textContent, /Preview again/);
    nodes.confirmBtn.dispatch('click', {isTrusted: true});
    assert.equal(writes.length, 2, 'a stale confirm cannot send another write');

    userSubmit(nodes.form);
    writes[2].onload({status: 200, responseText: preview(null)});
    await flush();
    assert.equal(nodes.confirmBtn.hidden, true);
    assert.match(nodes.status.textContent, /usable preview revision/);
    userSubmit(nodes.form);
    writes[3].onload({status: 200, responseText: preview('newer-revision')});
    await flush();
    nodes.confirmBtn.dispatch('click', {isTrusted: true});
    assert.equal(params(4).get('revision'), 'newer-revision');
    writes[4].onload({status: 200, responseText: JSON.stringify({status: 'updated', vi: term, audit: 'failed'})});
    await flush();
    assert.equal(nodes.backdrop.hidden, true);
    assert.equal(toasts.length, 1);
    assert.match(toasts[0], /saved, but .*audit history/);
    assert.equal(writes.length, 5, 'an audit failure is not a failed mutation or a reason to retry');
  });
}

test('a confirmed Nôm save presents the same recovery-log warning only once', () => {
  const {context} = createHarness(() => {});
  const vi = 'bạn';
  const warning = 'Entry saved to the dictionary, but its recovery log could not be written.';
  const committed = {vi, status: 'updated', audit: 'failed', warning};
  assert.equal(context.zooNomWriteNote({...committed, note: warning}, vi, 'Updated.'), warning);
  assert.equal(context.zooNomWriteNote({...committed, note: 'Updated.'}, vi, 'Updated.'), 'Updated. ' + warning);
});

test('Nôm order lookup cannot restore prior term or overwrite a newly typed rendering', async () => {
  const requests = [];
  const harness = createHarness(options => requests.push(options));
  const ctx = harness.context;
  const ids = ctx.ZOO_MODAL_IDS.order;
  Object.keys(ids).forEach(key => harness.add(ids[key]));
  ctx.zooWireNomOrderForm();
  const vi = harness.elements.get(ids.vi);
  const nom = harness.elements.get(ids.nom);
  const backdrop = harness.elements.get(ids.backdrop);
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const reply = (index, title) => requests[index].onload({status: 200, responseText: JSON.stringify({
    exists: false, variants: ['伴'], title, existing_info: '', current_hint: 'A hint', pick: '伴'
  })});
  vi.value = 'bạn';
  harness.elements.get(ids.caseSensitive).dispatch('change');
  vi.value = 'bè';
  vi.dispatch('input');
  nom.value = '𠊛';
  nom.dispatch('input');
  reply(0, 'Old term');
  await flush();
  assert.equal(nom.value, '𠊛');
  assert.notEqual(harness.elements.get(ids.title).textContent, 'Old term');
  await new Promise(resolve => setTimeout(resolve, 450));
  assert.match(decodeURIComponent(requests[1].url), /vi=bè/);
  reply(1, 'Current term');
  await flush();
  assert.equal(nom.value, '𠊛');
  assert.equal(harness.elements.get(ids.title).textContent, 'Current term');
  vi.value = 'ba';
  harness.elements.get(ids.caseSensitive).dispatch('change');
  backdrop.hidden = true;
  reply(2, 'Modal closed');
  await flush();
  assert.notEqual(harness.elements.get(ids.title).textContent, 'Modal closed');
});

test('Nôm background lookup preserves the exact preview in either response order', async () => {
  for (const previewFirst of [true, false]) {
    const requests = [];
    const {context, add, elements} = createHarness(options => requests.push(options));
    const ids = context.ZOO_MODAL_IDS.order;
    Object.keys(ids).forEach(key => add(ids[key]));
    context.zooDebounce = callback => (...args) => { context.runDebounce = () => callback(...args); };
    context.zooWireNomOrderForm();
    const vi = elements.get(ids.vi), nom = elements.get(ids.nom);
    vi.value = 'bạn';
    vi.dispatch('input');
    nom.value = '伴';
    nom.dispatch('input');
    userSubmit(elements.get(ids.form));
    const respondPreview = () => requests[0].onload({status: 200, responseText: JSON.stringify({
      revision: 'fixture-v1',
      diff: {changed: 1, rows: [{kind: 'key', field: 'VI', value: 'bạn'},
        {kind: 'change', field: 'Nôm', new: [{text: '伴', changed: true}]}]}
    })});
    const flush = () => new Promise(resolve => setImmediate(resolve));
    if (previewFirst) {
      respondPreview();
      await flush();
      assert.equal(elements.get(ids.confirmBtn).hidden, false);
    }
    context.runDebounce();
    requests[1].onload({status: 200, responseText: JSON.stringify({
      exists: false, variants: ['𠊛', '伴'], current_hint: 'choose', title: 'bạn', pick: '𠊛'
    })});
    if (!previewFirst) respondPreview();
    await flush();
    assert.equal(nom.value, '伴');
    assert.equal(elements.get(ids.confirmBtn).hidden, false);
    elements.get(ids.confirmBtn).dispatch('click', {isTrusted: true});
    assert.equal(new URL(requests[2].url).searchParams.get('revision'), 'fixture-v1');
    requests[2].onerror();
  }
});

test('malformed explored batches preserve verified colour and valid empty batches clear it', async () => {
  let tools, override, probeOverride;
  const notices = [];
  const host = 'vdict.com';
  const harness = createHarness(options => {
    const keys = JSON.parse(new URL(options.url).searchParams.get('keys'));
    const data = keys.length ? override ?? {version: 'abc', matches: {[host]: {color: '#c8f7c5', label: 'verified'}}}
      : probeOverride ?? {version: 'abc', matches: {}};
    options.onload({status: 200, responseText: JSON.stringify(data)});
  });
  harness.context.zooExploredToolsCreate = options => { tools = options; return {decorate() {}, attach() {}}; };
  harness.context.zooBuildModals = () => {};
  harness.context.zooShowToast = message => notices.push(message);
  const hit = googleResult('https://vdict.com/x');
  const handlers = {};
  const doc = {body: null, querySelectorAll: () => [hit.anchor], addEventListener: (name, fn) => { handlers[name] = fn; }};
  await harness.context.zooStartExploredHighlight(doc, {hostname: 'www.google.com', pathname: '/search'});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(hit.block.style.background, '#c8f7c5');
  probeOverride = {matches: {}};
  handlers.visibilitychange();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(hit.block.style.background, '#c8f7c5', 'invalid probe must not turn over generation');
  for (const data of [{version: 'abc'}, {version: 'abc', matches: []},
    {version: 'abc', matches: {[host]: {color: 123, label: 'bad'}}}]) {
    override = data;
    await tools.refresh(hit.anchor);
    assert.equal(hit.block.style.background, '#c8f7c5');
    assert.match(notices.at(-1), /unusable/);
  }
  override = {version: 'abc', matches: {}};
  await tools.refresh(hit.anchor);
  assert.equal(hit.block.style.background, '');
  assert.match(notices.at(-1), /none explored yet/);
});

test('explored result blocks prefer the title over auxiliary links, irrespective of DOM order', () => {
  const {context} = createHarness(() => {});
  context.ZOO_ENGINE = {id: 'brave', scope: 'a', block: '.result', own: /brave\.com$/u};
  const block = {dataset: {}, style: {setProperty(key, value) { this[key] = value; }}};
  const link = (host, heading, tile) => ({
    href: `https://${host}/fixture`,
    getAttribute: () => null,
    querySelector: () => heading ? {} : null,
    closest: selector => selector === '.result' ? tile : null
  });
  const title = link('title.invalid', true, block), auxiliary = link('aux.invalid', false, block);
  const matches = {
    'title.invalid': {color: 'green', label: 'verified article'},
    'aux.invalid': {color: 'red', label: 'auxiliary result'}
  };
  for (const links of [[title, auxiliary], [auxiliary, title]]) {
    assert.equal(context.zooPaintExplored({querySelectorAll: () => links}, matches), 1);
    assert.equal(block.style.background, 'green');
    assert.equal(block.title, 'verified article');
  }
  assert.equal(context.zooPaintExplored({querySelectorAll: () => [title, auxiliary]},
    {'aux.invalid': matches['aux.invalid']}), 1);
  assert.equal(block.style.background, 'red');
  assert.equal(context.zooPaintExplored({querySelectorAll: () => [auxiliary, title]}, {}), 0);
  assert.equal(block.style.background, '');
  assert.equal(block.dataset.zooExplored, undefined);

  const chipA = Object.assign(link('title.invalid', false, null), {style: {}, dataset: {}});
  const chipB = Object.assign(link('aux.invalid', false, null), {style: {}, dataset: {}});
  assert.equal(context.zooPaintExplored({querySelectorAll: () => [chipA, chipB]}, matches), 2);
  assert.equal(chipA.style.background, 'green');
  assert.equal(chipB.style.background, 'red');
});
