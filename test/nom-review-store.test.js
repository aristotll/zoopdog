'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('review queue adapter preserves entries and deduplicates without browser globals', () => {
  const context = vm.createContext({ JSON, Array });
  vm.runInContext(fs.readFileSync(require.resolve('../scripts/userscript/nom-review-store.js'), 'utf8'), context);
  let value = '[]';
  const store = context.createZooNomReviewStore({
    read: () => value,
    write: (next) => {
      value = next;
    },
  });
  assert.deepEqual(Array.from(store.read()), []);
  assert.equal(store.add({ vi: 'bạn', context: 'tình bạn', ts: 1 }), true);
  assert.equal(store.add({ vi: 'bạn', context: 'khác', ts: 2 }), false);
  assert.deepEqual(JSON.parse(value), [{ vi: 'bạn', context: 'tình bạn', ts: 1 }]);
  assert.equal(store.has('bạn'), true);
});

test('preserves existing storage when reading fails or stored data is malformed', () => {
  const context = vm.createContext({ JSON, Array });
  vm.runInContext(fs.readFileSync(require.resolve('../scripts/userscript/nom-review-store.js'), 'utf8'), context);
  let value = 'invalid';
  let writes = 0;
  const store = context.createZooNomReviewStore({
    read: () => value,
    write: (next) => {
      writes++;
      value = next;
    },
  });
  assert.throws(() => store.add({ vi: 'mới', context: '', ts: 1 }));
  assert.equal(writes, 0);
  assert.equal(value, 'invalid');
  value = '{}';
  assert.throws(() => store.add({ vi: 'mới', context: '', ts: 1 }));
  assert.equal(writes, 0);
  value = '[{"vi":42}]';
  assert.throws(() => store.add({ vi: 'mới', context: '', ts: 1 }));
  assert.equal(writes, 0);
  value = '[{"vi":"cũ","context":"cũ","ts":1}]';
  let fail = true;
  const intermittent = context.createZooNomReviewStore({
    read: () => {
      if (fail) throw new Error('temporarily unavailable');
      return value;
    },
    write: (next) => {
      writes++;
      value = next;
    },
  });
  assert.throws(() => intermittent.add({ vi: 'mới', context: '', ts: 2 }));
  assert.equal(writes, 0);
  fail = false;
  assert.equal(intermittent.add({ vi: 'mới', context: '', ts: 2 }), true);
  assert.equal(intermittent.add({ vi: 'mới', context: '', ts: 3 }), false);
  assert.deepEqual(
    JSON.parse(value).map((entry) => entry.vi),
    ['cũ', 'mới']
  );
});

test('rejects incomplete import acknowledgements', () => {
  const context = vm.createContext({ JSON, Array });
  vm.runInContext(fs.readFileSync(require.resolve('../scripts/userscript/nom-review-store.js'), 'utf8'), context);
  assert.throws(() => context.zooValidateNomImport({}, 1));
  assert.doesNotThrow(() => context.zooValidateNomImport({ added: 0, already_present: 1, total: 1 }, 1));
});

test('splits import requests by UTF-8 byte size', () => {
  const context = vm.createContext({ JSON, Array, TextEncoder });
  vm.runInContext(fs.readFileSync(require.resolve('../scripts/userscript/nom-review-store.js'), 'utf8'), context);
  const entries = Array.from({ length: 900 }, (_, i) => ({ word: String(i), context: 'ệ'.repeat(500) }));
  const batches = context.zooNomImportBatches(entries, 1024 * 1024);
  assert.ok(batches.length > 1);
  assert.equal(batches.flat().length, entries.length);
  for (const batch of batches) assert.ok(Buffer.byteLength(JSON.stringify(batch)) <= 1024 * 1024);
});

test('export retains the queue when the reader response is unreadable', async () => {
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<body></body>', { url: 'http://localhost/control', runScripts: 'outside-only' });
  const window = dom.window;
  window.TextEncoder = TextEncoder;
  let value = JSON.stringify([{ vi: 'cũ', context: 'context', ts: 1 }]);
  window.GM_getValue = () => value;
  window.GM_setValue = (_key, next) => {
    value = next;
  };
  window.fetch = async () => ({
    ok: true,
    json: async () => {
      throw new Error('invalid JSON');
    },
  });
  try {
    window.eval(
      fs.readFileSync(require.resolve('../zd-extension/js/zd-looks.js'), 'utf8') +
        fs.readFileSync(require.resolve('../scripts/userscript/popup-look.js'), 'utf8') +
        fs.readFileSync(require.resolve('../scripts/userscript/nom-review-store.js'), 'utf8') +
        fs.readFileSync(require.resolve('../scripts/userscript/popup-nom-review.js'), 'utf8') +
        ';zooRenderNomReviewExportPanel(zooReadNomReviewQueue());'
    );
    window.document.querySelector('button').click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(JSON.parse(value), [{ vi: 'cũ', context: 'context', ts: 1 }]);
    assert.match(window.document.querySelector('#zoopdog-nom-review-export p').textContent, /thất bại/);
  } finally {
    window.close();
  }
});

test('a long export queue scrolls inside the panel so the Export button stays reachable', () => {
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<body></body>', { url: 'http://localhost/control', runScripts: 'outside-only' });
  const window = dom.window;
  const queue = Array.from({ length: 50 }, (_, i) => ({ vi: 'từ ' + i, context: 'ngữ cảnh ' + i, ts: i }));
  window.GM_getValue = () => JSON.stringify(queue);
  window.GM_setValue = () => {};
  window.zooPaintPopupLook = () => {}; // popup-look.js paints the panel; its colours are tested in the browser smoke
  try {
    window.eval(
      fs.readFileSync(require.resolve('../scripts/userscript/nom-review-store.js'), 'utf8') +
        fs.readFileSync(require.resolve('../scripts/userscript/popup-nom-review.js'), 'utf8') +
        ';zooRenderNomReviewExportPanel(zooReadNomReviewQueue());'
    );
    const list = window.document.querySelector('#zoopdog-nom-review-export ul');
    assert.equal(list.children.length, 50);
    assert.equal(list.style.maxHeight, '50vh');
    assert.equal(list.style.overflow, 'auto');
  } finally {
    window.close();
  }
});

test('export retries after a lost response without losing new entries', async () => {
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<body></body>', { url: 'http://localhost/control', runScripts: 'outside-only' });
  const window = dom.window;
  window.TextEncoder = TextEncoder;
  const original = Array.from({ length: 900 }, (_, i) => ({ vi: 'từ ' + i, context: 'ệ'.repeat(500), ts: i }));
  let value = JSON.stringify(original),
    calls = 0;
  window.GM_getValue = () => value;
  window.GM_setValue = (_key, next) => {
    value = next;
  };
  window.fetch = async (_url, request) => {
    const batch = JSON.parse(request.body);
    assert.ok(Buffer.byteLength(request.body) <= 1024 * 1024);
    calls++;
    if (calls === 2) throw new Error('connection lost');
    return { ok: true, json: async () => ({ added: batch.length, already_present: 0, total: batch.length }) };
  };
  try {
    window.eval(
      fs.readFileSync(require.resolve('../zd-extension/js/zd-looks.js'), 'utf8') +
        fs.readFileSync(require.resolve('../scripts/userscript/popup-look.js'), 'utf8') +
        fs.readFileSync(require.resolve('../scripts/userscript/nom-review-store.js'), 'utf8') +
        fs.readFileSync(require.resolve('../scripts/userscript/popup-nom-review.js'), 'utf8') +
        ';zooRenderNomReviewExportPanel(zooReadNomReviewQueue());'
    );
    const button = window.document.querySelector('button');
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 50));
    const remaining = JSON.parse(value);
    assert.ok(remaining.length > 0 && remaining.length < original.length);
    assert.equal(window.document.querySelectorAll('#zoopdog-nom-review-export li').length, remaining.length);
    const extra = { vi: 'mới', context: 'new', ts: 901 };
    value = JSON.stringify([...JSON.parse(value), extra]);
    window.document.querySelector('#zoopdog-nom-review-export button').click();
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.deepEqual(JSON.parse(value), [extra]);
  } finally {
    window.close();
  }
});

test('an unreadable queue is backed up, then reset to empty and reported once; a read that throws is passed on', () => {
  const context = vm.createContext({ JSON, Array });
  vm.runInContext(fs.readFileSync(require.resolve('../scripts/userscript/nom-review-store.js'), 'utf8'), context);
  for (const corrupt of ['invalid', '{}', '[{"vi":42}]']) {
    let value = corrupt;
    const backups = [];
    const resets = [];
    const store = context.createZooNomReviewStore(
      {
        read: () => value,
        write: (next) => {
          value = next;
        },
        backup: (raw) => {
          backups.push(raw);
          return 'backup-' + backups.length;
        },
      },
      (error, key) => resets.push(key)
    );
    assert.equal(store.add({ vi: 'mới', context: '', ts: 1 }), true);
    assert.deepEqual(backups, [corrupt]);
    assert.deepEqual(resets, ['backup-1']);
    assert.deepEqual(
      JSON.parse(value).map((entry) => entry.vi),
      ['mới']
    );
    assert.equal(store.has('mới'), true);
    assert.equal(resets.length, 1, 'said once: the queue is valid again');
  }
  // a backup that fails overwrites nothing
  let value = 'invalid';
  const failing = context.createZooNomReviewStore({
    read: () => value,
    write: (next) => {
      value = next;
    },
    backup: () => {
      throw new Error('quota');
    },
  });
  assert.throws(() => failing.add({ vi: 'mới', context: '', ts: 1 }), /quota/);
  assert.equal(value, 'invalid');
  // a storage read that throws is not corruption
  const unavailable = context.createZooNomReviewStore({
    read: () => {
      throw new Error('temporarily unavailable');
    },
    write() {
      throw new Error('must not write');
    },
    backup() {
      throw new Error('must not back up');
    },
  });
  assert.throws(() => unavailable.read(), /temporarily unavailable/);
});

test('the popup keeps an unreadable queue under its own GM key, says so once, and flagging works again', () => {
  const path = require('node:path');
  const read = (name) => fs.readFileSync(path.join(__dirname, '../scripts/userscript', name), 'utf8');
  const popup = read('popup-nom-review.js');
  const storage = { zoopdog_nom_review_queue: '[{"vi":' };
  const logged = [];
  const context = vm.createContext({
    JSON,
    Array,
    Object,
    Error,
    String,
    Date: { now: () => 1_700_000_000_000 },
    console: { error: (...args) => logged.push(args.map(String).join(' ')) },
    GM_getValue: (key, fallback) => (key in storage ? storage[key] : fallback),
    GM_setValue: (key, value) => {
      storage[key] = value;
    },
  });
  vm.runInContext(
    read('popup-report.js') +
      '\n' +
      read('nom-review-store.js') +
      '\n' +
      popup.slice(
        popup.indexOf('var ZOO_NOM_REVIEW_QUEUE_KEY'),
        popup.indexOf('function zooRenderNomReviewAction')
      ),
    context
  );
  const button = { textContent: '', disabled: false };
  assert.equal(context.zooQueueNomReview('bạn', 'tình bạn', button), true);
  assert.equal(button.textContent, 'Đã đánh dấu ✓');
  const backupKeys = Object.keys(storage).filter((key) => key.startsWith('zoopdog_nom_review_queue_corrupt_'));
  assert.equal(backupKeys.length, 1);
  assert.equal(storage[backupKeys[0]], '[{"vi":');
  assert.deepEqual(
    JSON.parse(storage.zoopdog_nom_review_queue).map((entry) => entry.vi),
    ['bạn']
  );
  assert.equal(logged.length, 1);
  assert.match(
    logged[0],
    /^\[Zoopdog\] hàng đợi Nôm không đọc được, bắt đầu hàng đợi trống: .*bản gốc lưu ở GM key "zoopdog_nom_review_queue_corrupt_\d+"/
  );
  assert.equal(context.zooQueueNomReview('mèo', '', null), true);
  assert.equal(logged.length, 1);
  // A second unreadable queue is backed up too, and counted under the same tag rather than a new one.
  storage.zoopdog_nom_review_queue = 'null';
  assert.equal(context.zooQueueNomReview('gà', '', null), true);
  const kept = Object.keys(storage).filter((key) => key.startsWith('zoopdog_nom_review_queue_corrupt_'));
  assert.equal(kept.length, 2, 'the second backup does not overwrite the first, even in the same millisecond');
  assert.deepEqual(kept.map((key) => storage[key]).sort(), ['[{"vi":', 'null']);
  assert.equal(logged.length, 1);
  assert.deepEqual(Object.values(context.zooReportedErrors), [2]);
});
