'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('review queue adapter preserves entries and deduplicates without browser globals', () => {
  const context = vm.createContext({JSON, Array});
  vm.runInContext(fs.readFileSync(require.resolve('../scripts/userscript/nom-review-store.js'), 'utf8'), context);
  let value = '[]';
  const store = context.createZooNomReviewStore({read: () => value, write: next => {value = next;}});
  assert.deepEqual(Array.from(store.read()), []);
  assert.equal(store.add({vi: 'bạn', context: 'tình bạn', ts: 1}), true);
  assert.equal(store.add({vi: 'bạn', context: 'khác', ts: 2}), false);
  assert.deepEqual(JSON.parse(value), [{vi: 'bạn', context: 'tình bạn', ts: 1}]);
  assert.equal(store.has('bạn'), true);
});

test('preserves existing storage when reading fails or stored data is malformed', () => {
  const context = vm.createContext({JSON, Array});
  vm.runInContext(fs.readFileSync(require.resolve('../scripts/userscript/nom-review-store.js'), 'utf8'), context);
  let value = 'invalid';
  let writes = 0;
  const store = context.createZooNomReviewStore({read: () => value, write: next => {writes++; value = next;}});
  assert.throws(() => store.add({vi: 'mới', context: '', ts: 1}));
  assert.equal(writes, 0);
  assert.equal(value, 'invalid');
  value = '{}';
  assert.throws(() => store.add({vi: 'mới', context: '', ts: 1}));
  assert.equal(writes, 0);
  value = '[{"vi":42}]';
  assert.throws(() => store.add({vi: 'mới', context: '', ts: 1}));
  assert.equal(writes, 0);
  value = '[{"vi":"cũ","context":"cũ","ts":1}]';
  let fail = true;
  const intermittent = context.createZooNomReviewStore({
    read: () => { if (fail) throw new Error('temporarily unavailable'); return value; },
    write: next => {writes++; value = next;}
  });
  assert.throws(() => intermittent.add({vi: 'mới', context: '', ts: 2}));
  assert.equal(writes, 0);
  fail = false;
  assert.equal(intermittent.add({vi: 'mới', context: '', ts: 2}), true);
  assert.equal(intermittent.add({vi: 'mới', context: '', ts: 3}), false);
  assert.deepEqual(JSON.parse(value).map(entry => entry.vi), ['cũ', 'mới']);
});

test('rejects incomplete import acknowledgements', () => {
  const context = vm.createContext({JSON, Array});
  vm.runInContext(fs.readFileSync(require.resolve('../scripts/userscript/nom-review-store.js'), 'utf8'), context);
  assert.throws(() => context.zooValidateNomImport({}, 1));
  assert.doesNotThrow(() => context.zooValidateNomImport({added: 0, already_present: 1, total: 1}, 1));
});

test('splits import requests by UTF-8 byte size', () => {
  const context = vm.createContext({JSON, Array, TextEncoder});
  vm.runInContext(fs.readFileSync(require.resolve('../scripts/userscript/nom-review-store.js'), 'utf8'), context);
  const entries = Array.from({length: 900}, (_, i) => ({word: String(i), context: 'ệ'.repeat(500)}));
  const batches = context.zooNomImportBatches(entries, 1024 * 1024);
  assert.ok(batches.length > 1);
  assert.equal(batches.flat().length, entries.length);
  for (const batch of batches) assert.ok(Buffer.byteLength(JSON.stringify(batch)) <= 1024 * 1024);
});

test('export retains the queue when the reader response is unreadable', async () => {
  const {JSDOM} = require('jsdom');
  const dom = new JSDOM('<body></body>', {url: 'http://localhost/control', runScripts: 'outside-only'});
  const window = dom.window;
  window.TextEncoder = TextEncoder;
  let value = JSON.stringify([{vi: 'cũ', context: 'context', ts: 1}]);
  window.GM_getValue = () => value;
  window.GM_setValue = (_key, next) => { value = next; };
  window.fetch = async () => ({ok: true, json: async () => { throw new Error('invalid JSON'); }});
  try {
    window.eval(fs.readFileSync(require.resolve('../zd-extension/js/zd-looks.js'), 'utf8') +
      fs.readFileSync(require.resolve('../scripts/userscript/popup-look.js'), 'utf8') +
      fs.readFileSync(require.resolve('../scripts/userscript/nom-review-store.js'), 'utf8') +
      fs.readFileSync(require.resolve('../scripts/userscript/popup-nom-review.js'), 'utf8') +
      ';zooRenderNomReviewExportPanel(zooReadNomReviewQueue());');
    window.document.querySelector('button').click();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual(JSON.parse(value), [{vi: 'cũ', context: 'context', ts: 1}]);
    assert.match(window.document.querySelector('#zoopdog-nom-review-export p').textContent, /thất bại/);
  } finally {
    window.close();
  }
});

test('export retries after a lost response without losing new entries', async () => {
  const {JSDOM} = require('jsdom');
  const dom = new JSDOM('<body></body>', {url: 'http://localhost/control', runScripts: 'outside-only'});
  const window = dom.window;
  window.TextEncoder = TextEncoder;
  const original = Array.from({length: 900}, (_, i) => ({vi: 'từ ' + i, context: 'ệ'.repeat(500), ts: i}));
  let value = JSON.stringify(original), calls = 0;
  window.GM_getValue = () => value;
  window.GM_setValue = (_key, next) => { value = next; };
  window.fetch = async (_url, request) => {
    const batch = JSON.parse(request.body);
    assert.ok(Buffer.byteLength(request.body) <= 1024 * 1024);
    calls++;
    if (calls === 2) throw new Error('connection lost');
    return {ok: true, json: async () => ({added: batch.length, already_present: 0, total: batch.length})};
  };
  try {
    window.eval(fs.readFileSync(require.resolve('../zd-extension/js/zd-looks.js'), 'utf8') +
      fs.readFileSync(require.resolve('../scripts/userscript/popup-look.js'), 'utf8') +
      fs.readFileSync(require.resolve('../scripts/userscript/nom-review-store.js'), 'utf8') +
      fs.readFileSync(require.resolve('../scripts/userscript/popup-nom-review.js'), 'utf8') +
      ';zooRenderNomReviewExportPanel(zooReadNomReviewQueue());');
    const button = window.document.querySelector('button');
    button.click();
    await new Promise(resolve => setTimeout(resolve, 50));
    const remaining = JSON.parse(value);
    assert.ok(remaining.length > 0 && remaining.length < original.length);
    assert.equal(window.document.querySelectorAll('#zoopdog-nom-review-export li').length, remaining.length);
    const extra = {vi: 'mới', context: 'new', ts: 901};
    value = JSON.stringify([...JSON.parse(value), extra]);
    window.document.querySelector('#zoopdog-nom-review-export button').click();
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.deepEqual(JSON.parse(value), [extra]);
  } finally {
    window.close();
  }
});
