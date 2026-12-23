'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const repoPaths = require('../scripts/lib/paths');
const { buildUserscript, VARIANTS } = require('../scripts/build-cjk-ruby-userscript');
const { readUserscriptVersion, PENDING_VERSION } = require('../scripts/lib/userscript');

test('release and (Local) CJK Ruby builds differ only in name, update location and their build flag', () => {
  const [release, local] = VARIANTS.map((variant) => buildUserscript(variant));
  const releaseUrl = repoPaths.releaseUrl('cjkRubyUserscript');
  const localUrl = repoPaths.localFileUrl('cjkRubyLocalUserscript');

  assert.match(release, /^\/\/ @name\s+Zoopdog CJK Ruby$/m);
  assert.match(local, /^\/\/ @name\s+Zoopdog CJK Ruby \(Local\)$/m);
  for (const key of ['updateURL', 'downloadURL']) {
    assert.match(release, new RegExp(`^// @${key}\\s+${releaseUrl}$`, 'm'));
    assert.match(local, new RegExp(`^// @${key}\\s+${localUrl}$`, 'm'));
  }
  assert.equal(readUserscriptVersion(release), PENDING_VERSION);
  for (const source of [release, local]) {
    assert.doesNotMatch(source, /__ZOOPDOG_/);
    assert.doesNotThrow(() => new vm.Script(source));
  }
  const body = (source) => source.split('// ==/UserScript==')[1];
  // The one other difference: the build's own flag, which Stay needs (its GM_info.script.name is the @namespace).
  assert.match(release, /var BUILT_AS_LOCAL = false;/);
  assert.match(local, /var BUILT_AS_LOCAL = true;/);
  const unflagged = (source) => body(source).replace(/var BUILT_AS_LOCAL = (true|false);/, 'var BUILT_AS_LOCAL = ?;');
  assert.equal(unflagged(release), unflagged(local));
});

test('the CJK Ruby runtime is one fault-tolerant pass that never touches other rubies', () => {
  const source = buildUserscript(VARIANTS[0]);
  assert.match(source, /EXCLUDED_SELECTOR/, 'skips text inside other <ruby>/<rt>, at any depth');
  assert.match(source, /zd-cjk-stacked/, 'katakana reading over, Jyutping under');
  assert.match(source, /ruby-align: space-around/, 'base characters spread to line up with their syllables');
  assert.match(source, /not\(wbr\):not\(ruby\)/, 'the nested reading ruby is ours, never hoisted');
  assert.match(source, /hoistForeign/, 'translations a translator appends inside a ruby are moved out');
  assert.match(source, /zoopdogCjkError/, 'failures are readable from the page');
  assert.match(source, /createScriptURL/, 'Trusted Types pages get a policy for the worker and the library');
  assert.match(
    source,
    /@require\s+https:\/\/cdn\.jsdelivr\.net\/npm\/to-jyutping@3\.1\.1/,
    'the library is loaded by the manager, outside the page CSP'
  );
  assert.match(source, /requiredLibrary\(\)/, 'the required library is preferred over a worker or eval');
  assert.match(source, /viaFetch/, 'a failing userscript-manager request falls back to fetch');
  assert.match(
    source,
    /if \(first === child\) return;/,
    'a translator wrapper around the word itself is never hoisted out'
  );
  assert.match(source, /MODE_RULES/, 'the renderer is chosen per site');
  assert.match(source, /hupu\\\.com/, 'hupu uses the overlay renderer');
  assert.match(source, /SITE_FIXES/, 'per-site css and run limits live in one table');
  assert.doesNotMatch(source, /installTapHandlers/, 'the tap mode was removed');
  assert.match(source, /overlayNewRecord/, 'overlay records close over their own record');
  assert.match(source, /GM_registerMenuCommand/, 'the mode can be switched from the userscript menu');
  assert.match(source, /new Worker\(/, 'Jyutping converter runs in a worker');
  assert.match(source, /startMainThreadConverter/, '... with a main-thread fallback');
  assert.match(source, /ENDPOINT_COOLDOWN_MS/, 'a failing endpoint cools down');
  assert.match(source, /cannot align/, 'unalignable batches are split');
  assert.match(source, /textMode/, 'text fallback when ::before cannot be used');
  assert.match(source, /characterData: true/);
  assert.match(source, /shadowRoot/);
});

test('the CJK Ruby runtime caches network labels between pages and falls back when English fails', () => {
  const source = buildUserscript(VARIANTS[0]);
  assert.match(source, /@grant\s+GM_getValue/);
  assert.match(source, /@grant\s+GM_setValue/);
  assert.match(source, /zoopdogCjkLabels:v1/, 'readings and English persist across pages');
  assert.match(source, /function remember\(/, 'only non-empty network labels are stored');
  assert.match(source, /function showFallback\(/, 'local romaji shows while English is unavailable');
  assert.match(source, /solo\.has\(key\)/, 'an empty English batch answer is retried one by one');
  assert.match(source, /function limited\(/, 'requests are capped so a phone is not flooded');
  assert.match(
    source,
    /addEventListener\('online', function \(\) \{ interrupt\(\); retryNow\(\); \}\)/,
    'coming back online skips the retry back-off'
  );
  assert.match(source, /visibilitychange/, 'returning to the tab skips the retry back-off');

  const start = source.indexOf('var KANA_ROWS');
  const end = source.indexOf('var GTX_HOSTS');
  const toRomaji = new Function(source.slice(start, end) + ';return katakanaToRomaji;')();
  assert.equal(toRomaji('アップル'), 'Appuru');
  assert.equal(toRomaji('コーヒー'), 'Kōhī');
  assert.equal(toRomaji('チェック'), 'Chekku');
  assert.equal(toRomaji('abc'), '');
});

test('a page framework that rewrites its text node does not make the ruby wrap pile up', () => {
  const source = buildUserscript(VARIANTS[0]);
  assert.match(source, /var built = new WeakMap\(\)/, 'what was built from a framework-owned text node is remembered');
  assert.match(
    source,
    /function dropStale\(node\)/,
    'a rewritten node first loses the rubies built from its previous text'
  );
  assert.match(source, /node\.nodeValue === rec\.left/, 'our own split is not mistaken for a rewrite');
});

test('a label-less rt already holds its space and an element rewritten over and over is left alone', () => {
  const source = buildUserscript(VARIANTS[0]);
  assert.match(
    source,
    /\.zd-cjk-rt:not\(\[data-rt\]\)::before \{ content: "\\\\00a0"; \}/,
    'no second layout jump when the label arrives'
  );
  assert.match(
    source,
    /var MAX_REWRAPS = 3/,
    'a text node rewritten three times in quick succession is not wrapped again'
  );
  assert.match(source, /var REWRAP_WINDOW_MS = 2000/, 'only rewrites that come quickly one after another count');
  assert.match(source, /if \(rewriteGuard\.isFrozen\(node\)\) return;/, 'a frozen element is skipped by the scan');
});

test('the chatgpt.com sidebar is never annotated, so its rows stop jumping while the list loads', () => {
  const source = buildUserscript(VARIANTS[0]);
  assert.match(source, /chatgpt\\\.com\$\/,\s+exclude: 'nav, aside, header/, 'app chrome is excluded on chatgpt.com');
  assert.match(source, /element\.matches\(siteFix\.exclude\)/, 'the scan honours the site exclusion');
});

async function withCjkPage(t, html, url, body, variant = VARIANTS[0]) {
  const { JSDOM } = require('jsdom');
  const source = buildUserscript(variant).split('// ==/UserScript==')[1];
  const dom = new JSDOM(html, { runScripts: 'outside-only', url });
  const w = dom.window;
  w.ToJyutping = { getJyutpingList: (text) => [...text].map((c) => [c, 'zik6']) };
  try {
    await body(w, () => w.eval(source));
  } finally {
    w.close();
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('a to-jyutping @require that did not load is reported once at start, and a loaded one is not', async (t) => {
  const { JSDOM } = require('jsdom');
  const source = buildUserscript(VARIANTS[0]).split('// ==/UserScript==')[1];
  for (const loaded of [false, true]) {
    const dom = new JSDOM('<body><p>hello</p></body>', { runScripts: 'outside-only', url: 'https://example.test/' });
    const w = dom.window;
    const warnings = [];
    w.console.warn = (...args) => warnings.push(args.join(' '));
    if (loaded) w.ToJyutping = { getJyutpingList: (text) => [...text].map((c) => [c, 'zik6']) };
    try {
      w.eval(source);
      const missing = warnings.filter((line) => /to-jyutping \(@require\) did not load/.test(line));
      assert.equal(missing.length, loaded ? 0 : 1, warnings.join('\n'));
    } finally {
      w.close();
    }
  }
});

test('the to-jyutping @require and the run-time fallbacks name one file and one pinned hash', () => {
  const source = buildUserscript(VARIANTS[0]);
  const required = /@require\s+(\S+)#sha256=([0-9a-f]{64})$/m.exec(source);
  assert.ok(required, 'the @require carries its hash');
  assert.equal(/var LIB_SHA256 = '([0-9a-f]{64})';/.exec(source)[1], required[2]);
  const urls = [...source.matchAll(/'(https:\/\/[^']*to-jyutping[^']*)'/g)].map((match) => match[1]);
  assert.equal(urls.length, 3);
  assert.equal(urls[0], required[1]);
  for (const url of urls)
    assert.match(url, /to-jyutping@3\.1\.1\/dist\/index\.js$/, 'the published file, not a CDN re-minified copy');
  assert.doesNotMatch(source, /importScripts\(/, 'no code runs before it was checked');
});

test('a downloaded library runs only when it is exactly the published file; the next host is asked otherwise', async () => {
  const { JSDOM } = require('jsdom');
  const { createHash, webcrypto } = require('node:crypto');
  const good =
    'var ToJyutping = {getJyutpingList: function (t) { return Array.from(t).map(function (c) { return [c, "hoeng1"]; }); }};';
  const evil = 'window.pwned = true; ' + good;
  const hash = createHash('sha256').update(good).digest('hex');
  const source = buildUserscript(VARIANTS[0])
    .split('// ==/UserScript==')[1]
    .replace(/var LIB_SHA256 = '[0-9a-f]{64}'/, `var LIB_SHA256 = '${hash}'`);
  for (const [name, answers, subtle, annotated] of [
    ['a changed first host', [evil, good, good], true, true],
    ['every host changed', [evil, evil, evil], true, false],
    ['no way to check (an http: page)', [good, good, good], false, false],
  ]) {
    const dom = new JSDOM('<body><p id="p">香港</p></body>', {
      runScripts: 'outside-only',
      url: 'https://example.test/',
    });
    const w = dom.window;
    const asked = [];
    w.console.warn = () => {};
    w.TextEncoder = TextEncoder;
    Object.defineProperty(w, 'crypto', { value: subtle ? webcrypto : {}, configurable: true });
    w.fetch = () => Promise.reject(new Error('offline'));
    w.GM_xmlhttpRequest = (options) => {
      if (!/to-jyutping/.test(options.url)) return options.onerror();
      asked.push(options.url);
      options.onload({ status: 200, responseText: answers[asked.length - 1] });
    };
    try {
      w.eval(source);
      for (let i = 0; i < 60 && !/hoeng/.test(w.document.querySelector('#p').innerHTML); i++) await sleep(25);
      const html = w.document.querySelector('#p').innerHTML;
      assert.equal(/hoeng/.test(html), annotated, `${name}: ${asked.join(' ')} ${html}`);
      assert.equal(w.pwned, undefined, name);
      assert.equal(asked.length, annotated ? 2 : 3, name);
    } finally {
      w.close();
    }
  }
});

test('rewriting a framework-owned text node keeps one ruby (jsdom behaviour)', async (t) => {
  await withCjkPage(t, '<body><span id="fw"></span></body>', 'https://www.youtube.com/', async (w, start) => {
    const holder = w.document.createTextNode('直播');
    w.document.getElementById('fw').appendChild(holder);
    start();
    const rubies = () => w.document.querySelectorAll('#fw ruby').length;
    await sleep(1200);
    assert.equal(rubies(), 1);
    for (let i = 0; i < 3; i++) {
      holder.nodeValue = '直播';
      await sleep(1200);
      assert.ok(rubies() <= 1, 'each render of the page used to add one more');
    }
    await sleep(2600);
    assert.equal(rubies(), 1, 'once the page is quiet the frozen text is annotated again, once');
  });
});

test('a streamed chat answer keeps its ruby: text that only grows is not a rewrite (review finding 1)', async (t) => {
  await withCjkPage(t, '<body><p id="answer"></p></body>', 'https://chatgpt.com/', async (w, start) => {
    const node = w.document.createTextNode('你好');
    w.document.getElementById('answer').appendChild(node);
    start();
    await sleep(1000);
    let text = '你好';
    for (const token of ['，今天', '天气', '很好', '我们', '出去']) {
      text += token;
      node.nodeValue = text;
      await sleep(300);
    }
    await sleep(1200);
    const bases = [...w.document.querySelectorAll('#answer ruby.zd-cjk-ruby')].map(
      (ruby) => ruby.firstChild.textContent
    );
    assert.deepEqual(bases, ['你好', '今天天气很好我们出去'], 'the finished answer is annotated');
  });
});

test('quick rewrites of the same text freeze it, with one more try once it is quiet (review finding 1)', async (t) => {
  await withCjkPage(t, '<body><p id="msg"></p><p id="other"></p></body>', 'https://example.test/', async (w, start) => {
    const node = w.document.createTextNode('简体');
    w.document.getElementById('msg').appendChild(node);
    start();
    const rubies = (id) => w.document.querySelectorAll('#' + id + ' ruby').length;
    await sleep(800);
    assert.equal(rubies('msg'), 1);
    const flip = async () => {
      for (let i = 0; i < 4; i++) {
        node.nodeValue = i % 2 ? '简体' : '簡體';
        await sleep(600);
      }
    };
    await flip();
    assert.equal(rubies('msg'), 0, 'rewritten again and again: left as the page wants it');
    w.document.getElementById('other').appendChild(w.document.createTextNode('新字'));
    await sleep(800);
    assert.equal(rubies('other'), 1, 'other text is still annotated meanwhile');
    await sleep(2200);
    assert.equal(rubies('msg'), 1, 'quiet for the window: annotated once more');
    await flip();
    await sleep(3000);
    assert.equal(rubies('msg'), 0, 'frozen again after its second chance: stays frozen');
  });
});

async function withFailingEnglish(t, hidden, body) {
  await withCjkPage(t, '<body><p>アップル</p></body>', 'https://example.test/', async (w, start) => {
    const page = { hidden, calls: 0 };
    Object.defineProperty(w.document, 'hidden', { get: () => page.hidden });
    w.fetch = () => {
      page.calls++;
      return Promise.resolve({ ok: false, status: 429, text: () => Promise.resolve('') });
    };
    page.returnToTab = () => {
      page.hidden = false;
      w.document.dispatchEvent(new w.Event('visibilitychange'));
    };
    start();
    await sleep(1200);
    await body(page);
  });
}

test('back-off earned by a real refusal is kept when the tab comes back (review finding 7)', async (t) => {
  await withFailingEnglish(t, false, async (page) => {
    const before = page.calls;
    assert.ok(before > 0, 'the word was asked for');
    page.returnToTab();
    await sleep(400);
    page.returnToTab();
    await sleep(400);
    assert.equal(page.calls, before, 'no endpoint is asked again before its back-off ends');
  });
});

test('back-off earned while the tab was hidden is cleared when it comes back (review finding 7)', async (t) => {
  await withFailingEnglish(t, true, async (page) => {
    const before = page.calls;
    assert.ok(before > 0, 'the word was asked for');
    page.returnToTab();
    await sleep(1200);
    assert.ok(page.calls > before, 'the failure in the background is retried at once');
  });
});

test('words of posts that scrolled away are not asked for again, and are when the page puts them back', async (t) => {
  await withCjkPage(
    t,
    '<body><div id="post"><p>アップル</p></div></body>',
    'https://example.test/',
    async (w, start) => {
      const asked = [];
      let refuse = true;
      w.GM_xmlhttpRequest = undefined;
      w.fetch = (url) => {
        asked.push(decodeURIComponent(String(url)));
        return refuse ? Promise.reject(new Error('offline')) : new Promise(() => {});
      };
      start();
      await sleep(700);
      assert.ok(asked.length > 0, 'asked for while it is on the page');
      const post = w.document.getElementById('post');
      post.remove();
      await sleep(6000);
      asked.length = 0;
      await sleep(6000);
      assert.equal(asked.length, 0, 'nothing waits for the word any more');
      refuse = false;
      w.document.body.appendChild(post);
      await sleep(1500);
      assert.ok(asked.length > 0, 'the page put the post back: its empty reading is filled after all');
    }
  );
});

test('the status attribute is written only when it says something new', async (t) => {
  await withCjkPage(t, '<body><p id="p">漢字</p></body>', 'https://example.test/', async (w, start) => {
    start();
    await sleep(1000);
    let writes = 0;
    new w.MutationObserver((records) => (writes += records.length)).observe(w.document.documentElement, {
      attributes: true,
    });
    for (let i = 0; i < 4; i++) {
      w.document.body.appendChild(w.document.createElement('i'));
      await sleep(600);
    }
    assert.equal(writes, 0);
  });
});

test('one text node with many words is annotated in one insertion', async (t) => {
  const text = '漢字，很好。'.repeat(200);
  await withCjkPage(t, `<body><p id="p">${text}</p></body>`, 'https://example.test/', async (w, start) => {
    let insertions = 0;
    let labelled = 0;
    new w.MutationObserver((records) => (labelled += records.length)).observe(w.document.getElementById('p'), {
      attributes: true,
      subtree: true,
    });
    new w.MutationObserver((records) => {
      insertions += records.filter((record) => record.type === 'childList').length;
    }).observe(w.document.getElementById('p'), { childList: true });
    start();
    await sleep(1000);
    assert.equal(w.document.querySelectorAll('#p ruby').length, 400);
    assert.equal(insertions, 1);
    assert.equal(labelled, 0, 'the readings were in place before the page got the words');
    assert.equal(w.document.querySelectorAll('#p .zd-cjk-rt[data-rt]').length, 400);
  });
});

function withLocalRules(rules, run) {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zd-cjk-rules-'));
  const file = path.join(dir, 'rules.json');
  fs.writeFileSync(file, JSON.stringify({ rules }));
  const saved = process.env.ZOOPDOG_LOCAL_SITE_RULES;
  process.env.ZOOPDOG_LOCAL_SITE_RULES = file;
  return Promise.resolve()
    .then(run)
    .finally(() => {
      if (saved === undefined) delete process.env.ZOOPDOG_LOCAL_SITE_RULES;
      else process.env.ZOOPDOG_LOCAL_SITE_RULES = saved;
      fs.rmSync(dir, { recursive: true, force: true });
    });
}

test("a local rule's exclude is honoured, also on a host with a built-in fix (review finding 11)", async (t) => {
  const rules = [
    { host: '(^|\\.)example\\.com$', scripts: ['cjk-ruby'], exclude: 'aside' },
    { host: '(^|\\.)chatgpt\\.com$', scripts: ['cjk-ruby'], exclude: '.sources' },
  ];
  const html =
    '<body><main><p id="text">中文</p></main><aside><p id="side">侧栏</p></aside>' +
    '<div class="sources"><p id="src">来源</p></div><nav><p id="nav">导航</p></nav></body>';
  const count = (w, id) => w.document.querySelectorAll('#' + id + ' ruby').length;
  await withLocalRules(rules, async () => {
    await withCjkPage(
      t,
      html,
      'https://www.example.com/',
      async (w, start) => {
        start();
        await sleep(900);
        assert.equal(count(w, 'text'), 1);
        assert.equal(count(w, 'side'), 0, 'the local exclude reaches the runtime');
        assert.equal(count(w, 'src'), 1, "another host's rule does not apply");
      },
      VARIANTS[1]
    );
    await withCjkPage(
      t,
      html,
      'https://chatgpt.com/',
      async (w, start) => {
        start();
        await sleep(900);
        assert.equal(count(w, 'text'), 1);
        assert.equal(count(w, 'src'), 0, 'the local rule extends the built-in chatgpt.com fix');
        assert.equal(count(w, 'nav'), 0, 'the built-in exclusion still applies');
      },
      VARIANTS[1]
    );
  });
});

// Runs the built script in a vm against just enough DOM for its first pass (an empty page), with
// timers that only queue so the rescan timer can be observed.
function runCjkRuntime() {
  const timers = [];
  const listeners = {};
  let nextId = 1;
  const documentStub = {
    body: {},
    documentElement: { dataset: {} },
    head: { appendChild() {} },
    querySelectorAll: () => [],
    createElement: () => ({ style: {}, dataset: {} }),
    addEventListener: (type, fn) => {
      listeners[type] = fn;
    },
    dispatchEvent() {},
  };
  const state = { observerCallback: null };
  const context = {
    document: documentStub,
    location: { hostname: 'example.test', href: 'https://example.test/' },
    CustomEvent: function CustomEvent() {},
    MutationObserver: class {
      constructor(callback) {
        state.observerCallback = callback;
      }
      observe() {}
      takeRecords() {
        return [];
      }
    },
    setTimeout: (fn, delay) => {
      const id = nextId++;
      timers.push({ id, fn, delay });
      return id;
    },
    clearTimeout: (id) => {
      const at = timers.findIndex((timer) => timer.id === id);
      if (at !== -1) timers.splice(at, 1);
    },
    console: { warn() {}, error() {}, log() {} },
  };
  context.window = Object.assign(context, {
    addEventListener: (type, fn) => {
      listeners['window:' + type] = fn;
    },
    localStorage: { getItem: () => null },
  });
  vm.createContext(context);
  vm.runInContext(buildUserscript(VARIANTS[0]), context);
  return {
    delays: () => timers.map((timer) => timer.delay),
    // Fires the pending rescan timer once.
    fire: () => {
      const timer = timers.shift();
      timer.fn();
    },
    mutate: () => state.observerCallback([]),
    pageshow: () => listeners['window:pageshow'](),
    rescanEvent: () => listeners['zoopdog-cjk-ruby-rescan'](),
  };
}

test('the CJK Ruby rescan timer backs off while the page is quiet and wakes on a mutation', () => {
  const run = runCjkRuntime();
  assert.deepEqual(run.delays(), [500]);
  const seen = [];
  for (let i = 0; i < 6; i++) {
    run.fire();
    seen.push(...run.delays());
  }
  assert.deepEqual(seen, [1000, 2000, 4000, 5000, 5000, 5000]);

  run.mutate();
  assert.deepEqual(run.delays(), [500], 'the long wait was replaced by the short one');
  run.mutate();
  assert.deepEqual(run.delays(), [500], 'a mutation at the short interval leaves its timer alone');
  run.fire();
  assert.deepEqual(run.delays(), [1000], 'quiet again, so it backs off again');
});

test('the CJK Ruby rescan timer stays short after a page event that queues work', () => {
  const run = runCjkRuntime();
  for (let i = 0; i < 4; i++) run.fire();
  assert.deepEqual(run.delays(), [5000]);

  run.pageshow();
  assert.deepEqual(run.delays(), [500], 'a restored page is rescanned soon');
  run.fire();
  assert.deepEqual(run.delays(), [500], 'the pass found the queued body, so it keeps the short interval');
  run.fire();
  assert.deepEqual(run.delays(), [1000], 'then nothing is left and it backs off');

  run.fire();
  run.rescanEvent();
  assert.deepEqual(run.delays(), [500]);
});

test('only the (Local) build may reach the book-translator server for katakana English, and asks it before Google', () => {
  const [release, local] = VARIANTS.map((variant) => buildUserscript(variant));
  assert.doesNotMatch(release, /^\/\/ @connect\s+127\.0\.0\.1$/m, 'the release build never asks for localhost');
  assert.match(local, /^\/\/ @connect\s+127\.0\.0\.1$/m);
  for (const source of [release, local]) {
    assert.match(source, /\/v1\/zoopdog\/ja-loanword/, 'one runtime: the (Local) name decides at run time');
    assert.match(source, /GM_info\.script\.name/);
  }
  const body = local.split('// ==/UserScript==')[1];
  assert.ok(
    body.indexOf('localEnglish(unknown).then') < body.indexOf('return rest.length ? translateRemote(kind, rest)'),
    "the project's own words come first; only the unknown ones go to Google"
  );
  assert.match(
    body,
    /localDownUntil = Date\.now\(\) \+ LOCAL_COOLDOWN_MS/,
    'a server that is off is left alone for a while'
  );
});

// A fake userscript manager: the project's server (`known`), Google (`google`) and a log of every request.
async function katakanaPage(t, { scriptName, html, known = {}, google = {}, serverUp = true }, check) {
  await withCjkPage(
    t,
    `<body><p>${html}</p></body>`,
    'https://example.test/',
    async (w, start) => {
      const asked = [];
      const reviews = [];
      w.GM_info = { script: { name: scriptName } };
      w.GM_xmlhttpRequest = (details) => {
        asked.push({ method: details.method, url: details.url });
        if (details.url.startsWith('http://127.0.0.1:8770/')) {
          if (!serverUp) {
            details.onerror();
            return;
          }
          if (details.method === 'POST') {
            reviews.push(JSON.parse(details.data).items);
            details.onload({ status: 200, responseText: '{"queued":1}' });
            return;
          }
          const words = JSON.parse(new URL(details.url).searchParams.get('words'));
          const english = Object.fromEntries(words.filter((word) => known[word]).map((word) => [word, known[word]]));
          details.onload({ status: 200, responseText: JSON.stringify({ english }) });
          return;
        }
        const q = (new URL(details.url).searchParams.get('q') || '').split('\n');
        const items = q.filter((word) => google[word]).map((word) => [google[word], word]);
        if (items.length) details.onload({ status: 200, responseText: JSON.stringify([items]) });
        else details.onerror();
      };
      w.fetch = () => Promise.reject(new Error('offline'));
      start();
      await sleep(1500);
      await check(w, { asked, reviews });
    },
    VARIANTS[scriptName.includes('(Local)') ? 1 : 0]
  );
}

const englishOf = (w, word) =>
  [...w.document.querySelectorAll('ruby.zd-cjk-ruby')]
    .find((ruby) => ruby.firstChild.textContent === word)
    ?.querySelector('rt')?.dataset.rt;

test("the release build has the project's katakana English built in: no server and no Google for those words", async (t) => {
  const { readJaLoanwords } = require('../scripts/build-cjk-ruby-userscript');
  const [word, english] = Object.entries(readJaLoanwords())[0];
  await katakanaPage(t, { scriptName: 'Zoopdog CJK Ruby', html: word }, (w, { asked }) => {
    assert.equal(englishOf(w, word), english);
    assert.equal(asked.length, 0, 'nothing was requested');
  });
});

test('(Local): the server is asked for words the build lacks, and only the rest goes to Google', async (t) => {
  await katakanaPage(
    t,
    {
      scriptName: 'Zoopdog CJK Ruby (Local)',
      html: 'ゾゾアア ゾゾイイ',
      known: { ゾゾアア: 'Zozo A' },
      google: { ゾゾイイ: 'Zozo I' },
    },
    (w, { asked }) => {
      assert.equal(englishOf(w, 'ゾゾアア'), 'Zozo A', 'the project answered');
      assert.equal(englishOf(w, 'ゾゾイイ'), 'Zozo I', 'Google answered the unknown word');
      const google = asked.filter((request) => request.url.includes('translate.g'));
      assert.ok(
        google.every((request) => !decodeURIComponent(request.url).includes('ゾゾアア')),
        'a known word never reaches Google'
      );
    }
  );
});

test("(Local): Google's English is submitted to be saved, and kept while the server is off", async (t) => {
  const page = { scriptName: 'Zoopdog CJK Ruby (Local)', html: 'ゾゾイイ', google: { ゾゾイイ: 'Zozo I' } };
  await katakanaPage(t, page, async (w, { reviews }) => {
    await sleep(2500);
    assert.deepEqual(reviews, [{ ゾゾイイ: 'Zozo I' }], 'submitted once');
    assert.equal(w.localStorage.getItem('zoopdogCjkLearn:v1'), '{}', 'cleared once the server took it');
  });
  await katakanaPage(t, { ...page, serverUp: false }, async (w, { reviews }) => {
    await sleep(2500);
    assert.equal(reviews.length, 0);
    assert.equal(JSON.parse(w.localStorage.getItem('zoopdogCjkLearn:v1')).ゾゾイイ, 'Zozo I', 'kept for later');
  });
});

test('the release build never asks the local server nor queues anything to save', async (t) => {
  await katakanaPage(
    t,
    { scriptName: 'Zoopdog CJK Ruby', html: 'ゾゾイイ', known: { ゾゾイイ: 'x' }, google: { ゾゾイイ: 'Zozo I' } },
    async (w, { asked }) => {
      await sleep(2500);
      assert.ok(asked.every((request) => !request.url.startsWith('http://127.0.0.1')));
      assert.equal(w.localStorage.getItem('zoopdogCjkLearn:v1'), null);
    }
  );
});

test('the embedded katakana list is only katakana -> English: the src column never reaches the scripts', () => {
  const { readJaLoanwords } = require('../scripts/build-cjk-ruby-userscript');
  const words = readJaLoanwords();
  assert.ok(Object.values(words).every((english) => typeof english === 'string' && english));
  for (const variant of VARIANTS) {
    const source = buildUserscript(variant);
    const embedded = source.split('var JA_LOANWORDS_JSON = ')[1].split('\n')[0];
    assert.equal(JSON.parse(JSON.parse(embedded.replace(/;$/, ''))).アイアン, words.アイアン);
    // Source markers only: a learned gloss may legitimately say "google map".
    assert.doesNotMatch(embedded, /wikipedia\.org|jisho\.org|wiktionary\.org|\bsrc\b/);
  }
});

// Characterization of the label pipeline (quality pass round 4): these pin what the built script does
// with romaji, Google's answers, kanji readings, Jyutping and the label cache, so moving that code
// between runtime files cannot change it unnoticed. They read the built script, not the sources.

/** Evaluates the built script's code between two markers and returns `names` from it. */
function builtSlice(from, to, names, prelude = '') {
  const source = buildUserscript(VARIANTS[0], {});
  const start = source.indexOf(from);
  const end = source.indexOf(to, start);
  assert.ok(start > 0 && end > start, `${from} ... ${to} found in order`);
  return new Function(`${prelude}\n${source.slice(start, end)}\nreturn {${names.join(', ')}};`)();
}

test('romaji readings become katakana, and katakana falls back to romaji', () => {
  const { romajiToKatakana, katakanaToRomaji } = builtSlice('var KANA_ROWS', 'var GTX_HOSTS', [
    'romajiToKatakana',
    'katakanaToRomaji',
  ]);
  const katakana = {
    Tōkyō: 'トーキョー',
    konnichiwa: 'コンニチワ',
    "kan'i": 'カンイ',
    kitte: 'キッテ',
    matcha: 'マッチャ',
    shinbun: 'シンブン',
    'Ryū-ō': 'リューオー',
    fyu: '',
    'nǐ hǎo': '',
    '': '',
    'Kyōto  shi': 'キョートシ',
    vu: 'ヴ',
  };
  for (const [romaji, expected] of Object.entries(katakana)) assert.equal(romajiToKatakana(romaji), expected, romaji);
  const romaji = {
    アップル: 'Appuru',
    コーヒー: 'Kōhī',
    チェック: 'Chekku',
    マッチ: 'Matchi',
    ジュース: 'Jūsu',
    'ニュー・ヨーク': 'Nyū yōku',
    ヲタク: 'Otaku',
    ｱｯﾌﾟﾙ: '',
    abc: '',
  };
  for (const [word, expected] of Object.entries(romaji)) assert.equal(katakanaToRomaji(word), expected, word);
});

test('Google answers are aligned with the phrases asked, or the batch is refused', () => {
  const separator = /var SEPARATOR = ('[^']*')/.exec(buildUserscript(VARIANTS[0], {}))[1];
  const { ENDPOINTS } = builtSlice(
    'function buildQueryString',
    'var endpointDownUntil',
    ['ENDPOINTS'],
    `var SEPARATOR = ${separator};`
  );
  assert.deepEqual(
    ENDPOINTS.english.map((endpoint) => endpoint.id),
    [
      'gtx-en@translate.googleapis.com',
      'gtx-en@translate.google.com',
      'gtx-en@translate.google.cn',
      'dict-chrome-ex@translate.google.cn',
    ]
  );
  const [gtx] = ENDPOINTS.english;
  const url = new URL(gtx.url(['アップル', 'ゲーム ']));
  assert.equal(url.host, 'translate.googleapis.com');
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    sl: 'ja',
    tl: 'en',
    dt: 't',
    client: 'gtx',
    q: 'アップル\nゲーム',
  });
  assert.deepEqual(
    gtx.parse(['アップル', 'ゲーム'], [[['game\n', 'ゲーム\n'], ['apple ', 'アップル '], null]]),
    ['apple', 'game'],
    'matched by original text'
  );
  assert.deepEqual(
    gtx.parse(
      ['ア', 'イ'],
      [
        [
          ['one', 'x'],
          ['two', 'y'],
        ],
      ]
    ),
    ['one', 'two'],
    'by position when the originals were normalized'
  );
  assert.throws(() => gtx.parse(['ア', 'イ'], [[['one', 'x']]]), /cannot align/);

  const dict = ENDPOINTS.english[3];
  assert.equal(new URL(dict.url(['ア'])).searchParams.get('client'), 'dict-chrome-ex');
  assert.deepEqual(dict.parse(['ア', 'イ'], ['one\n two ']), ['one', 'two']);
  assert.deepEqual(dict.parse(['ア'], { sentences: [{ orig: 'ア ', trans: ' a' }] }), ['a']);
  assert.throws(() => dict.parse(['ア', 'イ'], ['one']), /cannot align/);
  assert.throws(() => dict.parse(['ア'], { sentences: [{ orig: 'イ', trans: 'i' }] }), /cannot align/);

  const reading = ENDPOINTS.reading[0];
  assert.equal(reading.id, 'gtx-rm@translate.googleapis.com');
  assert.equal(new URL(reading.url(['東京', '大阪'])).searchParams.get('q'), `東京${separator.slice(1, -1)}大阪`);
  assert.deepEqual(
    reading.parse(['東京', '大阪', '你好'], [[['x'], [null, null, null, 'Tōkyō | Ōsaka | nǐ hǎo']]]),
    ['トーキョー', 'オーサカ', ''],
    'a reading that is not romaji gets no label'
  );
  assert.deepEqual(reading.parse(['東京'], [[[null, null, 'Tokyo']]]), ['トキョ']);
  assert.throws(() => reading.parse(['東京'], [[['x']]]), /no transliteration/);
  assert.throws(() => reading.parse(['東京', '大阪'], [[[null, null, null, 'Tōkyō']]]), /cannot align readings/);
});

// A Japanese page whose kanji get Google's reading above and the converter's Jyutping under.
async function japanesePage(t, { html, readings = {}, cache }, check) {
  await withCjkPage(t, `<html lang="ja"><body>${html}</body></html>`, 'https://example.test/', async (w, start) => {
    const asked = [];
    w.ToJyutping = {
      getJyutpingList: (text) =>
        [...text].map((c) => [c, /\p{Unified_Ideograph}/u.test(c) ? 'j' + (c.codePointAt(0) % 7) : null]),
    };
    w.GM_xmlhttpRequest = (details) => {
      asked.push(details.url);
      const q = new URL(details.url).searchParams.get('q').split(' | ');
      if (q.every((phrase) => readings[phrase])) {
        details.onload({
          status: 200,
          responseText: JSON.stringify([[[null, null, null, q.map((phrase) => readings[phrase]).join(' | ')]]]),
        });
      } else details.onerror();
    };
    w.fetch = () => Promise.reject(new Error('offline'));
    if (cache) w.localStorage.setItem('zoopdogCjkLabels:v1', JSON.stringify(cache));
    start();
    await sleep(1500);
    await check(w, asked);
  });
}

const stackedLabels = (w) =>
  [...w.document.querySelectorAll('ruby.zd-cjk-stacked')].map((ruby) => ({
    word: ruby.querySelector('.zd-cjk-inner').firstChild.textContent,
    reading: ruby.querySelector('.zd-cjk-kana').dataset.rt,
    jyutping: ruby.querySelector('.zd-cjk-under').dataset.rt,
  }));

test('Japanese kanji get the reading in katakana over the word and Jyutping under it, okurigana skipped', async (t) => {
  await japanesePage(t, { html: '<p>東京へ行く</p>', readings: { 東京: 'Tōkyō', 行く: 'iku' } }, (w, asked) => {
    assert.deepEqual(stackedLabels(w), [
      { word: '東京', reading: 'トーキョー', jyutping: `j${'東'.codePointAt(0) % 7} j${'京'.codePointAt(0) % 7}` },
      { word: '行く', reading: 'イク', jyutping: `j${'行'.codePointAt(0) % 7}` },
    ]);
    assert.equal(asked.length, 1, 'both readings came in one request');
    w.dispatchEvent(new w.Event('pagehide'));
    assert.deepEqual(
      JSON.parse(w.localStorage.getItem('zoopdogCjkLabels:v1')),
      [
        ['reading:東京', 'トーキョー'],
        ['reading:行く', 'イク'],
      ],
      'readings are kept for the next page; Jyutping is not'
    );
  });
});

test('a cached reading is shown without asking Google again', async (t) => {
  await japanesePage(
    t,
    {
      html: '<p>東京</p>',
      cache: [
        ['reading:東京', 'トーキョー'],
        ['jyutping:東京', 'stale'],
        ['reading:x', ''],
      ],
    },
    (w, asked) => {
      assert.equal(stackedLabels(w)[0].reading, 'トーキョー');
      assert.notEqual(stackedLabels(w)[0].jyutping, 'stale', 'only network labels are read from the cache');
      assert.equal(asked.length, 0);
    }
  );
});

test('saving the label cache keeps what another tab saved since this one loaded', async (t) => {
  await japanesePage(
    t,
    { html: '<p>東京</p>', readings: { 東京: 'Tōkyō' }, cache: [['reading:京都', 'キョート']] },
    (w) => {
      // Another tab, open at the same time, saved its own new label after this page read the cache.
      w.localStorage.setItem(
        'zoopdogCjkLabels:v1',
        JSON.stringify([
          ['reading:京都', 'キョート'],
          ['reading:大阪', 'オーサカ'],
        ])
      );
      w.dispatchEvent(new w.Event('pagehide'));
      assert.deepEqual(
        JSON.parse(w.localStorage.getItem('zoopdogCjkLabels:v1')),
        [
          ['reading:京都', 'キョート'],
          ['reading:大阪', 'オーサカ'],
          ['reading:東京', 'トーキョー'],
        ],
        "the other tab's label stays and this tab's new one is newest"
      );
    }
  );
});

test('Chinese text gets Jyutping only, and a reading request that fails leaves the error readable', async (t) => {
  await withCjkPage(
    t,
    '<body><p id="zh">你好</p><p lang="ja" id="ja">漢字</p></body>',
    'https://example.test/',
    async (w, start) => {
      w.GM_xmlhttpRequest = (details) => details.onload({ status: 503, responseText: '' });
      w.fetch = () => Promise.reject(new Error('offline'));
      start();
      await sleep(1500);
      const zh = w.document.querySelector('#zh ruby.zd-cjk-ruby');
      assert.ok(!zh.classList.contains('zd-cjk-stacked'));
      assert.equal(zh.querySelector('rt').dataset.rt, 'zik6 zik6');
      assert.equal(w.document.querySelector('#ja .zd-cjk-kana').dataset.rt, undefined, 'no reading yet');
      assert.match(w.document.documentElement.dataset.zoopdogCjkError, /^reading: HTTP 503; fetch: offline \(1\)$/);
    }
  );
});

test('a translation a translator appends INSIDE a Nom ruby is annotated, the Nom reading is not', async (t) => {
  await withCjkPage(
    t,
    '<body><h1><ruby class="zoopdog-nom-ruby">nguyên tắc<font lang="ja"><br><font>原則</font></font><rt class="zoopdog-nom-rt">原則</rt></ruby></h1></body>',
    'https://example.test/',
    async (w, start) => {
      start();
      await sleep(1200);
      const h1 = w.document.querySelector('h1');
      assert.equal(
        h1.querySelectorAll('font ruby.zd-cjk-ruby').length,
        1,
        'the translation inside the Nom ruby has its reading'
      );
      assert.equal(h1.querySelectorAll('rt.zoopdog-nom-rt ruby').length, 0, 'the Nom reading itself is left alone');
    }
  );
});
