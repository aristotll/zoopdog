'use strict';

// The website's Look picker (docs/look.md, owner 2026-12-17 "Add a picker"): the registry, the
// stored choice (this browser only), Classic as the untouched default, and the one labelled picker
// on every site page.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {JSDOM} = require('jsdom');
const zdLook = require('../zd-extension/js/zd-look.js');

const root = path.join(__dirname, '..');
const SITE_PAGES = ['index', 'popupdict', 'pronunciation', 'homophones', 'pronguide'];
const LOOK_SCRIPT = fs.readFileSync(path.join(root, 'zd-extension/js/zd-look.js'), 'utf8');

/** A Storage stand-in; `deny` makes every call throw as a blocked localStorage does. */
function memoryStorage({deny = false, initial = {}} = {}) {
  const data = new Map(Object.entries(initial));
  const guard = () => { if (deny) throw new Error('SecurityError: storage denied'); };
  return {
    data,
    getItem(key) { guard(); return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { guard(); data.set(key, String(value)); },
    removeItem(key) { guard(); data.delete(key); }
  };
}

/**
 * A built site page in jsdom with zd-look.js running for real (its own <script> in <head>), the
 * page's other scripts left out. `storage` replaces window.localStorage before the script runs;
 * `before(window)`, if given, runs just before it too.
 */
function sitePage(page, storage, before) {
  const html = fs.readFileSync(path.join(root, `${page}.html`), 'utf8')
    .replace(/<script\b[^>]*><\/script>/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');
  const dom = new JSDOM(html, {runScripts: 'outside-only', url: 'https://zoopdog.test/' + page + '.html'});
  if (storage !== undefined) {
    Object.defineProperty(dom.window, 'localStorage', {configurable: true,
      get() { if (storage === 'deny') throw new Error('SecurityError'); return storage; }});
  }
  if (before) before(dom.window);
  dom.window.eval(LOOK_SCRIPT);
  // The script ran in <head> time (the document still loading); it wires the picker on DOMContentLoaded.
  const {document} = dom.window;
  const early = {readyState: document.readyState, look: document.documentElement.getAttribute('data-zd-display')};
  const ready = document.readyState !== 'loading' ? Promise.resolve(dom.window)
    : new Promise((resolve) => document.addEventListener('DOMContentLoaded', () => resolve(dom.window), {once: true}));
  return Object.assign(ready, {early});
}

test('the registry: Classic first and default, the four display styles, the four effects looks, then the 2026-12-20 looks; ids unique and stable', () => {
  assert.deepEqual(zdLook.LOOKS.map((look) => [look.id, look.label]), [
    ['classic', 'Classic'], ['conversation', 'Conversation'], ['ledger', 'Ledger'], ['split', 'Split'], ['deck', 'Deck'],
    ['glass', 'Glass'], ['paper', 'Paper'], ['lacquer', 'Lacquer'], ['press', 'Press'],
    ['specimen', 'Specimen'], ['exhibit', 'Exhibit'], ['dongho', 'Đông Hồ'],
    ['northsouth', 'North to south'], ['calm', 'Calm reading'], ['chunky', 'Chunky']]);
  assert.equal(zdLook.DEFAULT, 'classic');
  assert.equal(new Set(zdLook.LOOKS.map((look) => look.id)).size, zdLook.LOOKS.length);
  assert.ok(Object.isFrozen(zdLook.LOOKS) && zdLook.LOOKS.every((look) => Object.isFrozen(look)));
  for (const look of zdLook.LOOKS) assert.match(look.id, /^[a-z][a-z-]*$/);
});

test('normalize: a registered id stays, anything else is Classic', () => {
  for (const look of zdLook.LOOKS) assert.equal(zdLook.normalize(look.id), look.id);
  for (const value of [null, undefined, '', 'Ledger', 'dark', 'reading-room', '__proto__', 'toString', 42, {}]) {
    assert.equal(zdLook.normalize(value), 'classic', String(value));
  }
});

test('storage: nothing stored is Classic; a stored look persists; a stale value falls back; denied storage is Classic', () => {
  assert.equal(zdLook.read(memoryStorage()), 'classic');
  const storage = memoryStorage();
  assert.equal(zdLook.write(storage, 'ledger'), true);
  assert.deepEqual([...storage.data], [['zoopdogLook', 'ledger']], 'only the look id, under one key');
  assert.equal(zdLook.read(storage), 'ledger');
  assert.equal(zdLook.read(memoryStorage({initial: {zoopdogLook: 'neon'}})), 'classic');
  assert.equal(zdLook.write(storage, 'neon'), true);
  assert.equal(storage.data.get('zoopdogLook'), 'classic', 'an unknown id is never stored');
  assert.equal(zdLook.read(memoryStorage({deny: true})), 'classic');
  assert.equal(zdLook.write(memoryStorage({deny: true}), 'deck'), false);
  assert.equal(zdLook.read(null), 'classic');
  assert.equal(zdLook.write(null, 'deck'), false);
});

test('apply: Classic sets no attribute (today\'s page), a look sets data-zd-display, an unknown value is Classic', () => {
  const {document} = new JSDOM('<!doctype html><html><body></body></html>').window;
  const html = document.documentElement;
  assert.equal(zdLook.apply(html, 'split'), 'split');
  assert.equal(html.getAttribute('data-zd-display'), 'split');
  assert.equal(zdLook.current(html), 'split');
  assert.equal(zdLook.apply(html, 'classic'), 'classic');
  assert.equal(html.hasAttribute('data-zd-display'), false);
  zdLook.apply(html, 'deck');
  assert.equal(zdLook.apply(html, 'sepia'), 'classic');
  assert.equal(html.hasAttribute('data-zd-display'), false);
  assert.equal(zdLook.current(html), 'classic');
});

test('every site page has exactly one picker: a <select> labelled "Look" at the end of the nav, listing the registry', () => {
  for (const page of SITE_PAGES) {
    const {document} = new JSDOM(fs.readFileSync(path.join(root, `${page}.html`), 'utf8')).window;
    const pickers = document.querySelectorAll('select[data-zd-look]');
    assert.equal(pickers.length, 1, page);
    assert.equal(document.querySelectorAll('select').length, page === 'popupdict' ? 2 : 1, `${page}: no other new menu`);
    const select = pickers[0];
    const label = select.closest('label');
    assert.ok(label, `${page}: the select sits in its label, so its accessible name is the label's text`);
    assert.equal(label.textContent.replace(/\s+/g, ' ').trim().startsWith('Look'), true, page);
    assert.equal(label.querySelector('span').textContent, 'Look', page);
    assert.equal(select.labels.length, 1, page);
    const nav = document.querySelector('nav');
    assert.equal(label.parentElement, nav, `${page}: in the nav`);
    assert.equal(nav.lastElementChild, label, `${page}: after every nav link`);
    assert.deepEqual(Array.from(select.options).map((option) => [option.value, option.textContent]),
      zdLook.LOOKS.map((look) => [look.id, look.label]), page);
    assert.equal(select.value, 'classic', `${page}: Classic before the script runs`);
    // Hooks for css/look.css's page adapters.
    assert.equal(document.documentElement.getAttribute('data-zd-page'), page);
    assert.equal(document.documentElement.hasAttribute('data-zd-site'), true);
    assert.equal(document.documentElement.hasAttribute('data-zd-display'), false, `${page}: Classic sets no look attribute`);
  }
});

test('every site page loads zd-look.js in <head>, not deferred, so the stored look applies before the first paint', () => {
  for (const page of SITE_PAGES) {
    const html = fs.readFileSync(path.join(root, `${page}.html`), 'utf8');
    const head = html.slice(0, html.indexOf('</head>'));
    assert.match(head, /<script src="zd-extension\/js\/zd-look\.js"><\/script>/, page);
  }
});

test('a page: the stored look is applied and shown in the picker; picking one applies and stores it', async () => {
  const storage = memoryStorage({initial: {zoopdogLook: 'ledger'}});
  const loading = sitePage('pronunciation', storage);
  // While the document is still loading, before the picker is wired, the look is on <html> (no Classic flash).
  assert.deepEqual(loading.early, {readyState: 'loading', look: 'ledger'});
  const window = await loading;
  const html = window.document.documentElement;
  const select = window.document.querySelector('select[data-zd-look]');
  assert.equal(html.getAttribute('data-zd-display'), 'ledger');
  assert.equal(select.value, 'ledger');
  select.value = 'deck';
  select.dispatchEvent(new window.Event('change'));
  assert.equal(html.getAttribute('data-zd-display'), 'deck');
  assert.equal(storage.data.get('zoopdogLook'), 'deck');
  select.value = 'classic';
  select.dispatchEvent(new window.Event('change'));
  assert.equal(html.hasAttribute('data-zd-display'), false);
  assert.equal(storage.data.get('zoopdogLook'), 'classic', 'an explicit Classic is kept');
  // A reload reads it back.
  const again = await sitePage('pronunciation', storage);
  assert.equal(again.document.documentElement.hasAttribute('data-zd-display'), false);
  assert.equal(again.document.querySelector('select[data-zd-look]').value, 'classic');
});

test('a page: a stale stored value shows Classic; denied storage still switches the page without saving', async () => {
  const stale = await sitePage('index', memoryStorage({initial: {zoopdogLook: 'night'}}));
  assert.equal(stale.document.documentElement.hasAttribute('data-zd-display'), false);
  assert.equal(stale.document.querySelector('select[data-zd-look]').value, 'classic');

  for (const storage of ['deny', memoryStorage({deny: true})]) {
    const window = await sitePage('homophones', storage);
    const select = window.document.querySelector('select[data-zd-look]');
    assert.equal(select.value, 'classic');
    select.value = 'conversation';
    assert.doesNotThrow(() => select.dispatchEvent(new window.Event('change')));
    assert.equal(window.document.documentElement.getAttribute('data-zd-display'), 'conversation');
  }
});

test('a page follows a change made in another same-origin tab, and ignores other keys', async () => {
  const storage = memoryStorage();
  const window = await sitePage('pronguide', storage);
  const html = window.document.documentElement;
  const select = window.document.querySelector('select[data-zd-look]');
  const fire = (key) => window.dispatchEvent(Object.assign(new window.Event('storage'), {key, storageArea: storage}));
  storage.data.set('zoopdogLook', 'split');
  fire('zoopdogPopupPinPosition');
  assert.equal(html.hasAttribute('data-zd-display'), false, 'another key changes nothing');
  fire('zoopdogLook');
  assert.equal(html.getAttribute('data-zd-display'), 'split');
  assert.equal(select.value, 'split');
  storage.data.clear();
  fire(null); // localStorage.clear() in the other tab
  assert.equal(html.hasAttribute('data-zd-display'), false);
  assert.equal(select.value, 'classic');
});

/**
 * A View Transitions stand-in: records each call and keeps the update callback to run later, as a browser
 * runs it after capturing the old page; its `ready` rejects, as a skipped transition's does.
 */
function viewTransitions(window, {motion = 'no-preference', throws = false} = {}) {
  const calls = [];
  window.document.startViewTransition = (update) => {
    if (throws) throw new Error('InvalidStateError');
    calls.push(update);
    return {ready: Promise.reject(new Error('AbortError: skipped')), finished: Promise.resolve()};
  };
  window.matchMedia = (query) => ({media: query, matches: query === `(prefers-reduced-motion: ${motion})`});
  return calls;
}

test('look morph: a picked look cross-fades where View Transitions exist and motion is allowed, with the same result', async () => {
  const storage = memoryStorage();
  const window = await sitePage('pronunciation', storage);
  const html = window.document.documentElement;
  const select = window.document.querySelector('select[data-zd-look]');
  const calls = viewTransitions(window);
  select.value = 'press';
  select.dispatchEvent(new window.Event('change'));
  assert.equal(calls.length, 1, 'one transition');
  assert.equal(storage.data.get('zoopdogLook'), 'press', 'the choice is stored at once');
  assert.equal(html.hasAttribute('data-zd-display'), false, 'the page changes inside the transition');
  calls[0]();
  calls[0]();
  assert.equal(html.getAttribute('data-zd-display'), 'press');
  assert.equal(select.value, 'press');
  // Back to Classic the same way: one step.
  select.value = 'classic';
  select.dispatchEvent(new window.Event('change'));
  calls[1]();
  assert.equal(html.hasAttribute('data-zd-display'), false);
  assert.equal(storage.data.get('zoopdogLook'), 'classic');
  // The rejected `ready` of a skipped transition is handled (an unhandled rejection would fail this test).
  await new Promise((resolve) => setImmediate(resolve));
});

test('look morph: instant under reduced motion, without the API, when matchMedia is missing, or when starting one throws', async () => {
  const cases = [
    ['reduced motion', (window) => viewTransitions(window, {motion: 'reduce'})],
    ['no API', (window) => { const calls = viewTransitions(window); delete window.document.startViewTransition; return calls; }],
    ['no matchMedia', (window) => { const calls = viewTransitions(window); window.matchMedia = undefined; return calls; }],
    ['matchMedia throws', (window) => { const calls = viewTransitions(window); window.matchMedia = () => { throw new Error('x'); }; return calls; }],
    ['start throws', (window) => viewTransitions(window, {throws: true})]
  ];
  for (const [label, setup] of cases) {
    const storage = memoryStorage();
    const window = await sitePage('homophones', storage);
    const calls = setup(window);
    const select = window.document.querySelector('select[data-zd-look]');
    select.value = 'ledger';
    select.dispatchEvent(new window.Event('change'));
    assert.equal(calls.length, 0, label);
    assert.equal(window.document.documentElement.getAttribute('data-zd-display'), 'ledger', label);
    assert.equal(storage.data.get('zoopdogLook'), 'ledger', label);
  }
});

test('look morph: the saved look on load and a change from another tab never cross-fade', async () => {
  const storage = memoryStorage({initial: {zoopdogLook: 'deck'}});
  let calls = [];
  const window = await sitePage('index', storage, (win) => { calls = viewTransitions(win); });
  assert.equal(window.document.documentElement.getAttribute('data-zd-display'), 'deck');
  storage.data.set('zoopdogLook', 'glass');
  window.dispatchEvent(Object.assign(new window.Event('storage'), {key: 'zoopdogLook', storageArea: storage}));
  assert.equal(window.document.documentElement.getAttribute('data-zd-display'), 'glass');
  assert.equal(calls.length, 0);
  // zdLook.morph on its own: runs the update once, through the transition when one is available.
  let runs = 0;
  assert.equal(zdLook.morph(window, () => { runs += 1; }), true);
  calls[0]();
  assert.equal(runs, 1);
});

test('the choice is never sent to a server: zd-look.js makes no request; the page scripts never read its key (the popup frame only gets the look id from its page)', () => {
  assert.doesNotMatch(LOOK_SCRIPT, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|postMessage|document\.cookie/);
  for (const file of ['js/popupdict.js', 'js/zd-pron.js', 'zd-extension/js/showframe.js', 'zd-extension/js/frame.js']) {
    assert.doesNotMatch(fs.readFileSync(path.join(root, file), 'utf8'), /zoopdogLook/, file);
  }
});

// -- the popup frame (zd-extension/frame.html): sandboxed, no storage; the page sends its look.

const {PROTOCOL_VERSION, validateParentMessage} = require('../zd-extension/js/zd-popup-protocol.js');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('popup protocol: a look message is closed and bounded', () => {
  const look = (value, extra = {}) => validateParentMessage({version: PROTOCOL_VERSION, type: 'look', look: value, ...extra});
  for (const id of zdLook.LOOKS.map((entry) => entry.id)) assert.equal(look(id), true, id);
  assert.equal(look('a-future-look'), true, 'the frame, not the protocol, maps an unknown id to Classic');
  for (const value of ['', 'Ledger', 'ledger ', '<b>', 'x'.repeat(33), 7, null, undefined, ['deck']]) {
    assert.equal(look(value), false, String(value));
  }
  assert.equal(look('deck', {dialect: 'hanoi'}), false);
  assert.equal(validateParentMessage({version: 99, type: 'look', look: 'deck'}), false);
});

test('the page tells the frame its look before a popup, only when it changed', async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {runScripts: 'outside-only'});
  const {window} = dom;
  window.eval(read('zd-extension/js/zd-popup-protocol.js'));
  window.eval(read('zd-extension/js/showframe.js') + '\nwindow.ResultFrame = ResultFrame;');
  const frame = new window.ResultFrame('zd-extension/frame.html', {get() {}, set() {}});
  const sent = [];
  frame.injected = Promise.resolve();
  frame.port = {postMessage: (message) => sent.push(message)};
  const results = [{key: 'chó', headwords: ['chó'], en: [{def: 'dog', pos: 'noun'}]}];
  const types = () => sent.map((message) => message.type === 'look' ? `look:${message.look}` : message.type);

  await frame.populate(results);
  assert.deepEqual(types(), ['look:classic', 'populate'], 'the first popup says Classic');
  await frame.populate(results);
  assert.deepEqual(types(), ['look:classic', 'populate', 'populate'], 'unchanged: no look message');
  window.document.documentElement.setAttribute('data-zd-display', 'split');
  await frame.populate(results);
  assert.deepEqual(types().slice(3), ['look:split', 'populate'], 'sent before the popup it styles');
  window.document.documentElement.removeAttribute('data-zd-display');
  await frame.populate(results);
  assert.deepEqual(types().slice(5), ['look:classic', 'populate']);
  for (const message of sent) assert.equal(validateParentMessage(message), true);
});

test('the frame applies the look it is sent; an unknown id is Classic; it reads no storage', () => {
  const html = read('zd-extension/frame.html');
  assert.match(html, /<html lang="en" data-zd-page="frame">/);
  assert.match(html, /href="\.\.\/css\/look\.css"/);
  assert.ok(html.indexOf('js/zd-look.js') < html.indexOf('js/frame.js'), 'zd-look.js loads before frame.js');
  const dom = new JSDOM(html.replace(/<script\b[^>]*\bsrc=[^>]*><\/script>/g, ''), {runScripts: 'outside-only'});
  const {window} = dom;
  Object.defineProperty(window, 'localStorage', {configurable: true, get() { throw new Error('SecurityError: sandboxed'); }});
  window.Handlebars = require('../zd-extension/js/lib/handlebars.min.js');
  for (const file of ['zd-extension/js/zd-popup-protocol.js', 'zd-extension/js/zd-look.js', 'zd-extension/js/frame.js']) {
    window.eval(read(file));
  }
  const root = window.document.documentElement;
  assert.equal(root.hasAttribute('data-zd-display'), false, 'Classic until the page says otherwise');
  const port = {postMessage() {}, onmessage: null};
  window.dispatchEvent(new window.MessageEvent('message', {
    source: window.parent, data: {type: 'zd:init', version: PROTOCOL_VERSION}, ports: [port]}));
  assert.equal(typeof port.onmessage, 'function', 'the frame took the port');
  const post = (look) => port.onmessage({data: {type: 'look', look, version: PROTOCOL_VERSION}});
  post('deck');
  assert.equal(root.getAttribute('data-zd-display'), 'deck');
  post('a-future-look');
  assert.equal(root.hasAttribute('data-zd-display'), false);
  post('ledger');
  port.onmessage({data: {type: 'look', look: 'split', version: PROTOCOL_VERSION, extra: 1}});
  assert.equal(root.getAttribute('data-zd-display'), 'ledger', 'an invalid message changes nothing');
});
