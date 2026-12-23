'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync('scripts/userscript/local-ai-search.js', 'utf8');

function harness(host, hash, existing = '', pending, claim = () => Promise.reject(new Error('reader down'))) {
  const editor = { value: existing, innerText: existing, focus() {} };
  let sent = 0,
    inserted = '',
    clean = '';
  const claims = [];
  const button = {
    getAttribute() {
      return null;
    },
    click() {
      sent++;
    },
  };
  const document = {
    querySelector(selector) {
      if (selector.includes('message-input-textarea') || selector.includes('.ql-editor')) return editor;
      if (selector.includes('send-button') || selector.includes('data-new-input-control')) return button;
      return null;
    },
    execCommand(command, ui, value) {
      inserted = value;
      editor.value = value;
      editor.innerText = value;
      return true;
    },
  };
  const store = new Map(pending === undefined ? [] : [['zooAiSearchPending', JSON.stringify(pending)]]);
  const context = {
    URLSearchParams,
    document,
    JSON,
    Date,
    String,
    Number,
    Boolean,
    Promise,
    zooPost(path, params) {
      claims.push([path, { ...params }]);
      return claim(params);
    },
    GM_getValue: (key, fallback) => (store.has(key) ? store.get(key) : fallback),
    window: {
      location: { hostname: host, hash, pathname: '/chat', search: '' },
      history: {
        replaceState(state, title, url) {
          clean = url;
        },
      },
    },
    setTimeout(fn) {
      fn();
    },
  };
  vm.runInNewContext(source, context);
  return {
    claims,
    editor,
    // The answer whether the search is ours arrives in a later microtask.
    run: async () => {
      context.zooStartAiSearchHandoff();
      await new Promise((resolve) => setImmediate(resolve));
    },
    get sent() {
      return sent;
    },
    get inserted() {
      return inserted;
    },
    get clean() {
      return clean;
    },
  };
}

test('Qwen and Yuanbao accept a marked query, insert it once and send', async () => {
  for (const host of ['chat.qwen.ai', 'yuanbao.tencent.com']) {
    const h = harness(host, '#zoopdog_search=hello%20world', '', { text: 'hello world', at: Date.now() - 5000 });
    await h.run();
    assert.equal(h.inserted, 'hello world');
    assert.equal(h.sent, 1);
    assert.equal(h.clean, '/chat');
  }
});

test('ignores unrelated sites, ordinary tabs and nonempty user drafts', async () => {
  for (const [host, hash, draft] of [
    ['evil.test', '#zoopdog_search=x', ''],
    ['chat.qwen.ai', '#other=x', ''],
    ['chat.qwen.ai', '#zoopdog_search=x', 'draft'],
  ]) {
    const h = harness(host, hash, draft);
    await h.run();
    assert.equal(h.sent, 0);
    assert.equal(h.inserted, '');
  }
});

test('the local userscript builder includes the handoff, but the public build does not', () => {
  const { readRuntimeSources } = require('../scripts/build-popupdict-userscript.js');
  assert.match(readRuntimeSources(true), /function zooStartAiSearchHandoff/);
  assert.doesNotMatch(readRuntimeSources(false), /function zooStartAiSearchHandoff/);
});

test('a marked link this userscript did not ask for is typed in but not sent', async () => {
  const now = Date.now();
  for (const pending of [
    undefined,
    { text: 'something else', at: now },
    { text: 'hello world', at: now - 10 * 60 * 1000 },
    { text: 'hello world', at: now + 60 * 1000 },
    'garbage',
  ]) {
    const h = harness('chat.qwen.ai', '#zoopdog_search=hello%20world', '', pending);
    await h.run();
    assert.equal(h.inserted, 'hello world', JSON.stringify(pending));
    assert.equal(h.clean, '/chat', 'the marker is still consumed');
    assert.equal(h.sent, 0, JSON.stringify(pending));
  }
});

test('a tab the reader opened proves it with its one-time nonce and is sent', async () => {
  const hash = '#zoopdog_search=hello%20world&zoopdog_nonce=abc.qwen';
  const own = harness('chat.qwen.ai', hash, '', undefined, () => Promise.resolve({ own: true }));
  await own.run();
  assert.equal(own.sent, 1);
  assert.equal(own.clean, '/chat', 'the nonce leaves the address with the marker');
  assert.deepEqual(own.claims, [['/v1/web-search/claim', { nonce: 'abc.qwen', q: 'hello world' }]]);

  for (const claim of [() => Promise.resolve({ own: false }), () => Promise.resolve(null), undefined]) {
    const forged = harness('chat.qwen.ai', hash, '', undefined, claim);
    await forged.run();
    assert.equal(forged.inserted, 'hello world');
    assert.equal(forged.sent, 0);
  }
});

test('a prompt edited while the reader is asked is left for the user to send', async () => {
  const hash = '#zoopdog_search=hello&zoopdog_nonce=abc.qwen';
  const h = harness('chat.qwen.ai', hash, '', undefined, () => {
    h.editor.value = 'hello, but changed';
    return Promise.resolve({ own: true });
  });
  await h.run();
  assert.equal(h.sent, 0);
});
