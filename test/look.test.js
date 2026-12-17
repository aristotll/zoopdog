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
 * page's other scripts left out. `storage` replaces window.localStorage before the script runs.
 */
function sitePage(page, storage) {
  const html = fs.readFileSync(path.join(root, `${page}.html`), 'utf8')
    .replace(/<script\b[^>]*><\/script>/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');
  const dom = new JSDOM(html, {runScripts: 'outside-only', url: 'https://zoopdog.test/' + page + '.html'});
  if (storage !== undefined) {
    Object.defineProperty(dom.window, 'localStorage', {configurable: true,
      get() { if (storage === 'deny') throw new Error('SecurityError'); return storage; }});
  }
  dom.window.eval(LOOK_SCRIPT);
  // The script ran in <head> time (the document still loading); it wires the picker on DOMContentLoaded.
  const {document} = dom.window;
  const early = {readyState: document.readyState, look: document.documentElement.getAttribute('data-zd-display')};
  const ready = document.readyState !== 'loading' ? Promise.resolve(dom.window)
    : new Promise((resolve) => document.addEventListener('DOMContentLoaded', () => resolve(dom.window), {once: true}));
  return Object.assign(ready, {early});
}

test('the registry: Classic first and default, then the four display styles, ids unique and stable', () => {
  assert.deepEqual(zdLook.LOOKS.map((look) => [look.id, look.label]), [
    ['classic', 'Classic'], ['conversation', 'Conversation'], ['ledger', 'Ledger'], ['split', 'Split'], ['deck', 'Deck']]);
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

test('the choice is never sent anywhere: zd-look.js makes no request and the site scripts never read its key', () => {
  assert.doesNotMatch(LOOK_SCRIPT, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|postMessage|document\.cookie/);
  for (const file of ['js/popupdict.js', 'js/zd-pron.js', 'zd-extension/js/showframe.js', 'zd-extension/js/frame.js']) {
    assert.doesNotMatch(fs.readFileSync(path.join(root, file), 'utf8'), /zoopdogLook/, file);
  }
});
