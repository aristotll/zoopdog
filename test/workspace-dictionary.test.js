'use strict';

// The Workspace's Phase 2 tiles (docs/2026-12-19-free-layout-shell-plan.md): the Dictionary tile with the
// popup frame docked in it, pointer lookup (docked, or the floating popup when no open Dictionary tile is on
// screen), the IPA tile, the Guide tile, the Reading preset, and the contract that every file the Workspace
// reads is one of the dictionary's metadata, the payload it names, or pronguide.html, through one allowlist,
// and every message to the frame passes the frame protocol's own check.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const {JSDOM} = require('jsdom');
const {bootWorkspace, memoryStorage, settle, tileOrder, stubCanvas, guardNetwork, root} = require('./support/workspace-dom');
const {documentWithCss, cascaded} = require('./support/css-cascade');
const protocol = require('../zd-extension/js/zd-popup-protocol.js');
const data = require('../js/workspace/ws-data.js');
const dictionary = require('../js/workspace/ws-dictionary.js');
const widgets = require('../js/workspace/ws-widgets.js');

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const click = (element) => element.dispatchEvent(new element.ownerDocument.defaultView.MouseEvent('click', {bubbles: true}));
const tile = (document, id) => document.querySelector(`[data-tile-id="${id}"]`);

// A two-entry dictionary, its metadata naming a revision-specific payload (no digest needed).
const REVISION = 'a'.repeat(64);
const PAYLOAD = `vnedict.${REVISION}.json`;
const ENTRIES = [
  {key: 'bạn', headwords: ['bạn'], en: [{def: 'friend; you', pos: 'n'}]},
  {key: 'buổi sáng', headwords: ['buổi sáng'], en: [{def: 'morning', pos: 'n'}]},
  {key: 'buổi', headwords: ['buổi'], en: [{def: 'session; part of the day', pos: 'n'}]}
];
const META = JSON.stringify({schemaVersion: 2, revision: REVISION, entryCount: ENTRIES.length, payload: PAYLOAD});
const files = (extra = {}) => ({
  'zd-extension/js/vnedict.meta.json': META,
  [`zd-extension/js/${PAYLOAD}`]: JSON.stringify(ENTRIES),
  'pronguide.html': read('pronguide.html'),
  ...extra
});

/** An in-memory stand-in for the Dexie `entries` database: the calls createDexieAdapter and the lookup make. */
function fakeDatabase() {
  const rows = [];
  const meta = new Map();
  const lower = (text) => String(text).toLocaleLowerCase('vi');
  const entries = {
    count: async () => rows.length,
    clear: async () => { rows.length = 0; },
    bulkAdd: async (items) => { rows.push(...items); },
    where: () => ({
      startsWithIgnoreCase: (prefix) => ({uniqueKeys: async () => rows.flatMap((row) => row.headwords).filter((word) => lower(word).startsWith(lower(prefix)))}),
      anyOfIgnoreCase: (words) => ({distinct: () => ({toArray: async () => rows.filter((row) => row.headwords.some((word) => words.map(lower).includes(lower(word))))})})
    })
  };
  const metadata = {get: async (key) => meta.get(key), put: async (value) => { meta.set(value.key, value); }};
  return {entries, metadata, rows, transaction: (_mode, _a, _b, work) => work()};
}

/** A MessageChannel stand-in whose first port records what is posted (jsdom has none). */
function recordChannels(window) {
  const channels = [];
  window.MessageChannel = function MessageChannel() {
    const sent = [];
    const channel = {sent, port1: {postMessage: (message) => sent.push(message), start() {}, close() {}, onmessage: null}, port2: {postMessage() {}}};
    channels.push(channel);
    return channel;
  };
  return channels;
}

/** jsdom loads no frame: fire the load event the browser fires when frame.html has loaded. */
function loadFrame(iframe) {
  iframe.dispatchEvent(new iframe.ownerDocument.defaultView.Event('load'));
}

/** Makes `element` report a box at `top` (jsdom has no layout). */
function placeAt(element, top, height = 340) {
  element.getBoundingClientRect = () => ({left: 0, right: 300, width: 300, top, bottom: top + height, height, x: 0, y: top});
}

/** The pointer is over the first text node of `element`, at the word that starts at `begin`. */
function pointAt(window, element, begin = 0) {
  const node = Array.from(element.childNodes).find((child) => child.nodeType === 3);
  const rest = node.data.slice(begin);
  const word = rest.split(/[\s,.!?]/)[0];
  window.getWordAndContext = () => ({node, begin, word, context: rest});
  window.document.elementFromPoint = () => element;
  window.Range.prototype.getClientRects = () => [{left: 10, top: 10, right: 60, bottom: 30, width: 50, height: 20}];
}

const readingBoard = (overrides = {}) => {
  const reading = require('../js/workspace/ws-layout.js').presetLayout('reading', widgets.specs());
  const storage = memoryStorage({zoopdogWorkspace: JSON.stringify({v: 1, current: 'reading', layouts: {reading}})});
  const db = fakeDatabase();
  const w = bootWorkspace({storage, files: files(overrides.files), dictionary: {openDatabase: () => db, digest: null}});
  w.db = db;
  w.channels = recordChannels(w.window);
  return w;
};

test('ws-data: an allowlist of three files; anything else is refused before any request', async () => {
  for (const url of ['zd-extension/js/vnedict.meta.json', `zd-extension/js/${PAYLOAD}`, 'zd-extension/js/vnedict.json', 'pronguide.html']) {
    assert.equal(data.allowed(url), true, url);
  }
  for (const url of ['https://example.com/pronguide.html', '//example.com/x', '/v1/zoopdog/lookup', 'http://localhost:8770/speak',
    'zd-extension/js/vnedict.meta.json?x=1', '../pronguide.html', 'zd-extension/js/vnedict.collisions.json', 'pronguide.html#x', '', null]) {
    assert.equal(data.allowed(url), false, String(url));
  }
  const calls = [];
  const win = {location: {protocol: 'https:'}, fetch: (url) => { calls.push(url); return Promise.resolve({ok: true, text: () => Promise.resolve('x')}); }};
  await assert.rejects(data.loadText(win, '/v1/zoopdog/lookup'), /does not read/);
  assert.deepEqual(calls, []);
  assert.equal(await data.loadText(win, 'pronguide.html'), 'x');
  win.fetch = () => Promise.resolve({ok: false, status: 404});
  await assert.rejects(data.loadText(win, 'pronguide.html'), /HTTP 404/);
  // A file:// page reads with XMLHttpRequest (fetch is refused there), status 0 meaning success.
  const opened = [];
  const fileWin = {location: {protocol: 'file:'}, XMLHttpRequest: function XMLHttpRequest() {
    const request = {open: (method, url) => opened.push(`${method} ${url}`), send() { request.status = 0; request.responseText = 'guide'; request.onload(); }};
    return request;
  }};
  assert.equal(await data.loadText(fileWin, 'pronguide.html'), 'guide');
  assert.deepEqual(opened, ['GET pronguide.html']);
  // The guide is read once per page; a failure is forgotten so Retry reads again.
  let reads = 0;
  let fail = true;
  const reader = data.create({}, () => { reads += 1; return fail ? Promise.reject(new Error('x')) : Promise.resolve('page'); });
  await assert.rejects(reader.guidePage());
  fail = false;
  assert.equal(await reader.guidePage(), 'page');
  assert.equal(await reader.guidePage(), 'page');
  assert.equal(reads, 2);
  await assert.rejects(reader.load('https://example.com/'), /does not read/);
});

test('the Workspace opens the `entries` database with exactly the demo page\'s schema (one IndexedDB database, no version fight)', () => {
  const record = () => {
    const versions = [];
    function FakeDexie(name) { this.name = name; }
    FakeDexie.prototype.version = function version(number) { return {stores: (stores) => { versions.push({version: number, stores}); return this; }}; };
    return {FakeDexie, versions};
  };
  const classic = record();
  const source = read('js/popupdict.js').match(/function openEntriesDatabase\(\) \{[\s\S]*?\n\}/)[0];
  vm.runInNewContext(`${source}\nresult = openEntriesDatabase()`, {Dexie: classic.FakeDexie});
  const mine = record();
  const db = dictionary.openEntries(mine.FakeDexie);
  assert.equal(db.name, 'entries');
  assert.deepEqual(JSON.parse(JSON.stringify(mine.versions)), JSON.parse(JSON.stringify(classic.versions)));
  assert.equal(mine.versions.length, 3);
});

test('Reading preset: Text, Dictionary (Sài Gòn), Reading (Sài Gòn), Guide (Vowels), About; it reads only the three allowed files', async () => {
  const w = readingBoard();
  const {document} = w;
  assert.deepEqual(tileOrder(document), ['text-1', 'dictionary-1', 'reading-1', 'guide-1', 'about-1']);
  assert.equal(document.querySelector('[data-zd-ws-preset="reading"]').getAttribute('aria-pressed'), 'true');
  assert.equal(document.getElementById('zd-ws-classic').getAttribute('href'), 'popupdict.html');
  await settle(80);
  assert.deepEqual(w.requested.slice().sort(), [...widgets.GROUPS.pron, ...widgets.GROUPS.dictionary].sort(), 'both groups, once each');
  assert.deepEqual(w.network.slice().sort(), ['fetch pronguide.html', `fetch zd-extension/js/${PAYLOAD}`, 'fetch zd-extension/js/vnedict.meta.json'].sort());
  const status = tile(document, 'dictionary-1').querySelector('.zd-ws-dict-status');
  assert.equal(status.textContent, 'Dictionary refreshed (3 entries).');
  assert.equal(status.dataset.state, 'ready-refreshed');
  assert.equal(w.db.rows.length, 3, 'installed into the database');
  // The text to point at is the shared text, as plain lines.
  const words = tile(document, 'dictionary-1').querySelector('[data-zd-ws-point]');
  assert.equal(words.textContent, 'Buổi sáng khi thức dậy, ta biết rằng ta có hai mươi bốn giờ trước mặt để sống.');
  assert.equal(words.lang, 'vi');
  // The frame is docked, sandboxed, never shorter than the popup's tallest size, and waits for a word.
  const frame = tile(document, 'dictionary-1').querySelector('iframe');
  assert.equal(frame.getAttribute('src'), 'zd-extension/frame.html');
  assert.equal(frame.getAttribute('sandbox'), 'allow-scripts');
  assert.equal(frame.style.minHeight, `${protocol.FRAME_BOUNDS.maxHeight}px`);
  assert.equal(frame.hidden, true);
  assert.equal(tile(document, 'dictionary-1').querySelector('.zd-ws-dict-empty').hidden, false);
  // A new text reaches the Dictionary tile too.
  const field = document.querySelector('.zd-ws-text');
  field.value = 'xin chào\n\nbạn';
  field.dispatchEvent(new w.window.Event('input'));
  await settle(150);
  assert.deepEqual(Array.from(words.querySelectorAll('p')).map((line) => line.textContent), ['xin chào', 'bạn']);
});

test('pointer lookup in the Dictionary tile: the longest entry, docked; every message passes the protocol; the dialect chip re-renders it', async () => {
  const w = readingBoard();
  const {document, window} = w;
  await settle(80);
  const section = tile(document, 'dictionary-1');
  const frame = section.querySelector('iframe');
  loadFrame(frame);
  const channel = w.channels.at(-1);
  const words = section.querySelector('[data-zd-ws-point] p');
  pointAt(window, words, 0);
  assert.equal(await w.board.dictionary.point({x: 20, y: 20}), true);
  await settle(10);
  assert.deepEqual(channel.sent.map((message) => message.type), ['look', 'populate']);
  assert.equal(channel.sent[0].look, 'classic', 'the frame keeps its Classic card');
  const populate = channel.sent[1];
  assert.equal(populate.dialect, 'saigon');
  assert.deepEqual(populate.results.map((entry) => entry.key), ['buổi sáng', 'buổi'], 'longest first, as the demo page');
  for (const message of channel.sent) assert.equal(protocol.validateParentMessage(message), true);
  assert.equal(frame.hidden, false);
  assert.equal(section.querySelector('.zd-ws-dict-empty').hidden, true);
  assert.equal(document.getElementById('zoopdog-popup'), null, 'no floating popup for the docked tile');
  // The frame's own messages (resize, drag, pin) do not move or size the docked frame.
  channel.port1.onmessage({data: {type: 'resize', version: 1, dimensions: {height: 900, width: 900, verticalPadding: 0, horizontalPadding: 0}}});
  assert.equal(frame.style.height, '');
  // The dialect chip: the entries on show are sent again with the new pronunciation line.
  const chip = section.querySelector('select');
  chip.value = 'hanoi';
  chip.dispatchEvent(new window.Event('change', {bubbles: true}));
  await settle(10);
  assert.equal(channel.sent.at(-1).type, 'populate');
  assert.equal(channel.sent.at(-1).dialect, 'hanoi');
  // A word that is not in the dictionary sends nothing.
  const count = channel.sent.length;
  w.window.getWordAndContext = () => ({node: words.firstChild, begin: 0, word: 'zzz', context: 'zzz'});
  assert.equal(await w.board.dictionary.point({x: 200, y: 200}), false);
  assert.equal(channel.sent.length, count);
});

test('pointer lookup from a Homophones tile: docked when an open Dictionary tile is on screen, else the floating popup (FRAME_BOUNDS, Shift pins)', async () => {
  const storage = memoryStorage({zoopdogWorkspace: JSON.stringify({v: 1, current: 'homophones', layouts: {homophones: {tiles: [
    {id: 't', widget: 'text', w: 4, h: 1}, {id: 'h', widget: 'homophones', params: {dialect: 'hanoi'}, w: 2, h: 3},
    {id: 'd', widget: 'dictionary', params: {dialect: 'quangnam'}, w: 2, h: 3}
  ]}}})});
  const db = fakeDatabase();
  const w = bootWorkspace({storage, files: files(), dictionary: {openDatabase: () => db, digest: null}});
  const channels = recordChannels(w.window);
  const {document, window} = w;
  const field = document.querySelector('.zd-ws-text');
  field.value = 'ba';
  field.dispatchEvent(new window.Event('input'));
  await settle(200);
  const docked = tile(document, 'd').querySelector('iframe');
  loadFrame(docked);
  const list = tile(document, 'h').querySelector('.zd-ws-homophone-list');
  assert.ok(list.hasAttribute('data-zd-ws-point'), 'homophones can be pointed at');
  const homophone = list.querySelector('p.homophone');
  assert.ok(homophone, 'ba has homophones');
  homophone.textContent = 'bạn';
  pointAt(window, homophone, 0);
  // On screen: docked.
  placeAt(docked, 100);
  assert.equal(await w.board.dictionary.point({x: 20, y: 20}), true);
  await settle(10);
  assert.equal(channels[0].sent.at(-1).type, 'populate');
  assert.equal(channels[0].sent.at(-1).dialect, 'quangnam');
  // Scrolled away (a phone): the floating popup by the word.
  placeAt(docked, 5000);
  list.dispatchEvent(new window.MouseEvent('mouseout', {bubbles: true}));
  pointAt(window, homophone, 0);
  w.board.dictionary.point({x: 100, y: 100});
  await settle(5);
  const popup = document.getElementById('zoopdog-popup');
  assert.ok(popup, 'the floating popup');
  assert.equal(popup.getAttribute('sandbox'), 'allow-scripts');
  loadFrame(popup);
  await settle(20);
  const floating = channels.at(-1).sent;
  assert.deepEqual(floating.map((message) => message.type).filter((type) => type !== 'look'), ['populate']);
  assert.equal(floating.find((message) => message.type === 'populate').dialect, 'quangnam', 'the Dictionary tile\'s dialect');
  for (const message of floating) assert.equal(protocol.validateParentMessage(message), true);
  assert.equal(popup.style.visibility, 'visible');
  assert.equal(popup.style.position, 'fixed');
  // Its size comes from the frame through FRAME_BOUNDS, as on the demo page.
  const huge = {height: 2000, width: 2000, verticalPadding: 40, horizontalPadding: 0};
  w.board.dictionary.floating.handleFrameMessage({type: 'resize', version: 1, dimensions: huge});
  assert.equal(popup.style.height, `${protocol.FRAME_BOUNDS.maxHeight}px`);
  assert.equal(popup.style.width, `${protocol.FRAME_BOUNDS.maxWidth}px`);
  // Shift pins it (not while typing); the pointer leaving keeps a pinned popup.
  window.dispatchEvent(new window.KeyboardEvent('keydown', {key: 'Shift', bubbles: true}));
  assert.equal(w.board.dictionary.floating.locked, true);
  field.dispatchEvent(new window.KeyboardEvent('keydown', {key: 'Shift', bubbles: true}));
  assert.equal(w.board.dictionary.floating.locked, true, 'Shift in the text field types a capital');
  list.dispatchEvent(new window.MouseEvent('mouseout', {bubbles: true}));
  assert.equal(popup.style.visibility, 'visible');
  window.dispatchEvent(new window.KeyboardEvent('keydown', {key: 'Shift', bubbles: true}));
  assert.equal(w.board.dictionary.floating.locked, false);
  assert.equal(popup.style.visibility, 'hidden');
  // A collapsed Dictionary tile, on screen or not, means the floating popup too.
  placeAt(docked, 100);
  click(tile(document, 'd').querySelector('[data-zd-ws-action="collapse"]'));
  const before = channels[0].sent.length;
  list.dispatchEvent(new window.MouseEvent('mouseout', {bubbles: true}));
  pointAt(window, homophone, 0);
  await w.board.dictionary.point({x: 100, y: 100});
  await settle(10);
  assert.equal(channels[0].sent.length, before, 'nothing to the collapsed tile');
  assert.equal(popup.style.visibility, 'visible');
  // Without a Dictionary tile nothing is looked up.
  click(tile(document, 'd').querySelector('[data-zd-ws-action="arrange"]'));
  click(tile(document, 'd').querySelector('[data-zd-ws-action="remove"]'));
  assert.equal(w.board.dictionary.docks, 0);
  list.dispatchEvent(new window.MouseEvent('mousemove', {bubbles: true, clientX: 20, clientY: 20}));
  await settle(30);
  assert.equal(popup.style.visibility, 'hidden');
});

test('the Dictionary tile says when the dictionary is unavailable, and Retry installs it again', async () => {
  let payloadFails = true;
  const w = readingBoard({files: {[`zd-extension/js/${PAYLOAD}`]: () => (payloadFails
    ? {ok: false, status: 503, text: () => Promise.resolve('')}
    : {ok: true, status: 200, text: () => Promise.resolve(JSON.stringify(ENTRIES))})}});
  await settle(80);
  const section = tile(w.document, 'dictionary-1');
  const status = section.querySelector('.zd-ws-dict-status');
  assert.match(status.textContent, /^Dictionary unavailable\. Retry loading the dictionary data\.$/);
  assert.equal(status.dataset.state, 'unavailable');
  const retry = section.querySelector('.zd-ws-dict-state button');
  assert.equal(retry.hidden, false);
  // The rest of the board works meanwhile.
  assert.match(tile(w.document, 'reading-1').querySelector('.pron').textContent, /\S/);
  payloadFails = false;
  click(retry);
  await settle(40);
  assert.equal(status.textContent, 'Dictionary refreshed (3 entries).');
  assert.equal(retry.hidden, true);
});

test('IPA tile: the same IPA as homophones.html for the same text and dialect', async () => {
  const text = 'Nguyễn Thị Minh Khai! Quyển sách này giá 125.000 đồng?';
  const dom = new JSDOM(read('homophones.html'), {url: 'https://zoopdog.test/homophones.html', runScripts: 'outside-only', pretendToBeVisual: true});
  stubCanvas(dom.window);
  guardNetwork(dom.window);
  const context = dom.getInternalVMContext();
  for (const script of dom.window.document.querySelectorAll('script[src]')) {
    const src = script.getAttribute('src');
    if (!src.includes('zd-look.js')) new vm.Script(read(src), {filename: src}).runInContext(context);
  }
  dom.window.document.getElementById('input').value = text;
  vm.runInContext('homophoneMe()', context);
  const storage = memoryStorage({zoopdogWorkspace: JSON.stringify({v: 1, current: 'pronunciation', layouts: {pronunciation: {tiles: [
    {id: 't', widget: 'text', w: 2, h: 1}, ...['hanoi', 'quangnam', 'saigon'].map((dialect) => ({id: `i-${dialect}`, widget: 'ipa', params: {dialect}, w: 1, h: 1}))
  ]}}})});
  const w = bootWorkspace({storage});
  await settle(20);
  const field = w.document.querySelector('.zd-ws-text');
  field.value = text;
  field.dispatchEvent(new w.window.Event('input'));
  await settle(150);
  for (const dialect of ['hanoi', 'quangnam', 'saigon']) {
    const mine = tile(w.document, `i-${dialect}`).querySelector('.ipa');
    const theirs = dom.window.document.querySelector(`.block[dialect=${dialect}] .ipa`);
    assert.equal(mine.innerHTML, theirs.innerHTML, dialect);
  }
  assert.deepEqual(w.network, []);
  field.value = '';
  field.dispatchEvent(new w.window.Event('input'));
  await settle(150);
  assert.match(tile(w.document, 'i-hanoi').textContent, /Type Vietnamese text/);
});

test('Guide tile: a section of pronguide.html, read once for every Guide tile, examples rendered, sounds as buttons played on a press', async () => {
  const w = readingBoard();
  const {document, window} = w;
  const played = [];
  window.Audio = function Audio() {
    const audio = {src: '', pause() {}, play() { played.push(audio.src); return Promise.resolve(); }};
    return audio;
  };
  await settle(80);
  const guide = tile(document, 'guide-1').querySelector('.zd-ws-guide');
  const legend = new JSDOM(read('pronguide.html')).window.document;
  const vowels = legend.getElementById('vowels').nextElementSibling.nextElementSibling; // the <dl> after the h2
  assert.equal(guide.querySelector('dl > dd').textContent, vowels.querySelector('dd').textContent);
  assert.equal(guide.querySelector('h2'), null, 'the chip names the section');
  assert.equal(guide.querySelectorAll('[id]').length, 0, 'no ids copied in');
  assert.equal(guide.querySelectorAll('[audio]').length, 0);
  const sounds = Array.from(guide.querySelectorAll('[data-zd-ws-sound]'));
  assert.ok(sounds.length > 3);
  for (const sound of sounds) {
    assert.equal(sound.getAttribute('role'), 'button');
    assert.equal(sound.getAttribute('tabindex'), '0');
    assert.match(sound.getAttribute('aria-label'), /^Play the sound /);
    assert.equal(new URL(sound.dataset.zdWsSound).hostname, 'upload.wikimedia.org');
  }
  assert.deepEqual(played, [], 'nothing is played or fetched before a press');
  sounds[0].dispatchEvent(new window.KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true}));
  click(sounds[1]);
  assert.deepEqual(played, [sounds[0].dataset.zdWsSound, sounds[1].dataset.zdWsSound]);
  // Another section: no new read; a second Guide tile: none either.
  const chip = tile(document, 'guide-1').querySelector('select');
  assert.deepEqual(Array.from(chip.options).map((option) => option.textContent), ['Consonants', 'Vowels', 'Length', 'Tones and stops']);
  chip.value = 'length';
  chip.dispatchEvent(new window.Event('change', {bubbles: true}));
  const examples = guide.querySelectorAll('dt.zd .zoopdog-word');
  assert.ok(examples.length > 3, 'the examples are rendered notation');
  assert.ok(Array.from(guide.querySelectorAll('dt.zd.toneless .zoopdog-word')).every((word) => word.getAttribute('tone') === ''));
  click(document.getElementById('zd-ws-add'));
  click(document.querySelector('[data-zd-ws-add="guide"]'));
  await settle(30);
  assert.match(tile(document, 'guide-2').textContent, /As in English/);
  assert.equal(w.network.filter((request) => request === 'fetch pronguide.html').length, 1);
  // The Classic link opens the guide at the tile's section.
  tile(document, 'guide-1').querySelector('select').focus();
  assert.equal(document.getElementById('zd-ws-classic').getAttribute('href'), 'pronguide.html#length');
  tile(document, 'dictionary-1').querySelector('select').focus();
  assert.equal(document.getElementById('zd-ws-classic').getAttribute('href'), 'popupdict.html');
});

test('Guide tile: a failed read says so with Retry; the copied markup is made inert; only Wikimedia sounds play', async () => {
  let fails = true;
  const w = readingBoard({files: {'pronguide.html': () => (fails ? {ok: false, status: 500} : {ok: true, status: 200, text: () => Promise.resolve(read('pronguide.html'))})}});
  await settle(80);
  const guide = tile(w.document, 'guide-1');
  assert.match(guide.textContent, /could not be loaded/);
  fails = false;
  click(guide.querySelector('.zd-ws-guide button'));
  await settle(30);
  assert.match(guide.textContent, /Short vowels|vowel/i);
  const {document} = new JSDOM('<dd id="x" onclick="steal()"><a href="javascript:alert(1)">a</a><a href="//en.wikipedia.org/wiki/Creaky_voice">b</a><script>steal()</script><img src="x" onerror="steal()"><iframe></iframe></dd>', {url: 'https://zoopdog.test/'}).window;
  const dd = document.querySelector('dd');
  widgets.cleanGuide(dd);
  assert.equal(dd.outerHTML, '<dd><a>a</a><a href="//en.wikipedia.org/wiki/Creaky_voice" target="_blank" rel="noopener noreferrer">b</a><img src="x"></dd>');
  assert.equal(widgets.guideAudioAllowed('https://upload.wikimedia.org/wikipedia/commons/c/c4/x.ogg'), true);
  for (const src of ['http://upload.wikimedia.org/x.ogg', 'https://upload.wikimedia.org.evil.test/x.ogg', 'javascript:alert(1)', '/x.ogg', null]) {
    assert.equal(widgets.guideAudioAllowed(src), false, String(src));
  }
});

test('contract: no endpoint, no other host; the dictionary group is the demo page\'s parts; Classic is unchanged by Phase 2', () => {
  const source = read('js/workspace/ws-dictionary.js') + read('js/workspace/ws-data.js');
  for (const pattern of [/:8770/, /\/v1\//, /zoopdog_search/, /https?:\/\//, /sendBeacon/, /WebSocket/]) assert.doesNotMatch(source, pattern);
  const demo = Array.from(new JSDOM(read('popupdict.html')).window.document.querySelectorAll('script[src]')).map((script) => script.getAttribute('src'));
  for (const file of widgets.GROUPS.dictionary.filter((src) => !src.startsWith('js/workspace/'))) assert.ok(demo.includes(file), `${file} is one of the demo page's scripts`);
  assert.equal(dictionary.FRAME_SRC, 'zd-extension/frame.html');
  // Classic pages load nothing of the Workspace; the frame protocol is version 1, unchanged.
  for (const page of ['index.html', 'popupdict.html', 'pronunciation.html', 'homophones.html', 'pronguide.html']) {
    assert.doesNotMatch(read(page), /js\/workspace|css\/workspace/, page);
  }
  assert.equal(protocol.PROTOCOL_VERSION, 1);
});

test('phone: the Dictionary tile is as tall as its content (the docked frame is not capped); the guide sounds are 44 px on touch', () => {
  const w = readingBoard();
  const window = documentWithCss(w.document.body.innerHTML, ['css/workspace.css']);
  const body = window.document.querySelector('[data-widget="dictionary"] .zd-ws-tile-body');
  const phone = {media: (text) => /max-width:\s*(?:599|1023)px/.test(text)};
  assert.equal(cascaded(window, body, 'max-height', phone), 'none');
  assert.equal(cascaded(window, window.document.querySelector('[data-widget="reading"] .zd-ws-tile-body'), 'max-height', phone), '240px');
  const sound = window.document.createElement('span');
  sound.className = 'single-phoneme zd-ws-sound';
  window.document.querySelector('[data-widget="guide"] .zd-ws-tile-body').appendChild(Object.assign(window.document.createElement('div'), {className: 'zd-ws-guide'})).appendChild(sound);
  assert.equal(cascaded(window, sound, 'min-height', {media: (text) => /pointer:\s*coarse/.test(text)}), '44px');
});
