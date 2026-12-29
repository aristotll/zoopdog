'use strict';

// zoopdog's userscripts as Stay (the userscript manager for Safari on iPhone, iPad and Mac) installs and runs
// them. scripts/lib/stay-model.js models Stay from its source; docs/stay-safari.md says what it covers and what
// only the real iPhone can show. The WebKit run of the same checks is `make stay-webkit` (not part of verify).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');
const { JSDOM, VirtualConsole } = require('jsdom');
const {
  CONTENT_GM_FACTORY,
  parseMeta,
  stayWorld,
  stripColumnZeroComments,
  wrapForStayContent,
} = require('../scripts/lib/stay-model');

const root = path.join(__dirname, '..');

// Every userscript build, rendered in memory with tiny stub dictionaries, as scripts/browser-smoke.js does.
function renderAll() {
  const previous = process.env.ZOOPDOG_LOCAL_SITE_RULES;
  process.env.ZOOPDOG_LOCAL_SITE_RULES = path.join(root, 'does-not-exist.json');
  try {
    const popup = require('../scripts/build-popupdict-userscript');
    const nom = require('../scripts/build-nom-userscript');
    const cjk = require('../scripts/build-cjk-ruby-userscript');
    const dictionary = { bạn: [[['bạn'], [['friend', '']]]], bè: [[['bè'], [['friends', '']]]] };
    /** @type {Record<string, string>} */
    const builds = {};
    for (const variant of popup.VARIANTS) {
      builds[variant.targetKey] = popup.buildUserscript(
        dictionary,
        3,
        popup.readRuntimeSources(Boolean(variant.localMode)),
        { ...variant, serverLookup: false }
      );
    }
    for (const variant of nom.VARIANTS)
      builds[variant.targetKey] = nom.buildUserscript({ 'xin chào': '𠸦 / 𠳒', bạn: '伴' }, {}, variant);
    for (const variant of cjk.VARIANTS) builds[variant.targetKey] = cjk.buildUserscript(variant, {});
    return builds;
  } finally {
    if (previous === undefined) delete process.env.ZOOPDOG_LOCAL_SITE_RULES;
    else process.env.ZOOPDOG_LOCAL_SITE_RULES = previous;
  }
}

const builds = renderAll();
const BUILD_KEYS = [
  'popupUserscript',
  'popupLocalUserscript',
  'nomUserscript',
  'nomLocalUserscript',
  'cjkRubyUserscript',
  'cjkRubyLocalUserscript',
];

test('every build is rendered', () => {
  assert.deepEqual(Object.keys(builds).sort(), [...BUILD_KEYS].sort());
});

test('Stay accepts every build: each @grant is one it supports, and nothing it refuses is used', () => {
  for (const key of BUILD_KEYS) {
    const meta = parseMeta(builds[key]);
    assert.deepEqual(meta.problems, [], key);
    assert.deepEqual(meta.unsupportedGrants, [], key);
    // Keys Stay's grammar lacks are skipped, not refused; these are the ones we rely on being harmless.
    for (const ignored of meta.ignoredKeys)
      assert.ok(['connect', 'updateURL', 'downloadURL'].includes(ignored), `${key}: @${ignored}`);
  }
});

test('Stay runs every build in its content world, not in the page', () => {
  // In the page world an inline <script> is refused by CSP and Trusted Types, and every granted GM function
  // (GM_xmlhttpRequest included) sits on the site's own window. Stay guesses the world from the text: a
  // `window.<name>` off its list or any `...name` sends a script to the page. Write window['name'], a for loop,
  // Array.from-free helpers instead (docs/stay-safari.md).
  for (const key of BUILD_KEYS) {
    const { world, reasons } = stayWorld(builds[key]);
    assert.equal(world, 'content', `${key}: ${reasons.join('; ')}`);
  }
});

test('the minified release copies (what the iPhone installs) run in the content world too', () => {
  // The minifier rewrites window['name'] as the dotted form, so the release builds are checked as minified.
  const { minifyUserscript } = require('../scripts/lib/minify');
  for (const key of ['popupUserscript', 'nomUserscript', 'cjkRubyUserscript']) {
    const { world, reasons } = stayWorld(minifyUserscript(builds[key]));
    assert.equal(world, 'content', `${key} minified: ${reasons.join('; ')}`);
  }
});

test('the userscripts built on this machine, and their minified release copies, run in the content world too', (t) => {
  const files = [
    'zoopdog-popupdict.user.js',
    'zoopdog-popupdict-local.user.js',
    'zoopdog-nom-ruby.user.js',
    'zoopdog-nom-ruby-local.user.js',
    'zoopdog-cjk-ruby.user.js',
    'zoopdog-cjk-ruby-local.user.js',
    'dist/zoopdog-popupdict.user.js',
    'dist/zoopdog-nom-ruby.user.js',
    'dist/zoopdog-cjk-ruby.user.js',
  ]
    .map((name) => path.join(root, name))
    .filter((file) => fs.existsSync(file));
  if (!files.length) {
    t.skip('no built userscripts here (make rebuild-userscripts / make minify-userscripts)');
    return;
  }
  for (const file of files) {
    const { world, reasons } = stayWorld(fs.readFileSync(file, 'utf8'));
    assert.equal(world, 'content', `${path.relative(root, file)}: ${reasons.join('; ')}`);
  }
});

test('embedded JSON data never gives Stay a reason to run the script in the page', () => {
  // Dictionary glosses hold text like "...now"; jsonStringLiteral writes those dots as a JSON escape.
  const { jsonStringLiteral } = require('../scripts/lib/userscript');
  const data = { gloss: ['to ...now', 'see window.open', 'end...', '\\...x', '……'] };
  const literal = jsonStringLiteral(data);
  assert.deepEqual(JSON.parse(JSON.parse(literal)), data);
  const { minifyUserscript } = require('../scripts/lib/minify');
  const script = '// ==UserScript==\n// @name t\n// ==/UserScript==\nvar DATA = ' + literal + ';\nconsole.log(DATA);\n';
  assert.equal(stayWorld(script).world, 'content', stayWorld(script).reasons.join('; '));
  assert.equal(stayWorld(minifyUserscript(script)).world, 'content');
});

test('dropping the column-0 // lines, as Stay does, removes comments only', () => {
  const minify = (code) => esbuild.transformSync(code, { minify: true, legalComments: 'none' }).code;
  for (const key of BUILD_KEYS) {
    assert.equal(minify(stripColumnZeroComments(builds[key])), minify(builds[key]), key);
  }
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitFor(check, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return true;
    await sleep(25);
  }
  return Boolean(check());
}

// One build in a jsdom page, wrapped and run the way Stay's content world runs it.
function stayPage(html, key, { url = 'https://example.test/', setup } = {}) {
  // jsdom cannot parse the popup's nested CSS and would print all of it; how the page looks is not asked here.
  const virtualConsole = new VirtualConsole();
  virtualConsole.sendTo(console, { omitJSDOMErrors: true });
  virtualConsole.on('jsdomError', (error) => error.type === 'css parsing' || console.error(error));
  const dom = new JSDOM(html, { runScripts: 'outside-only', url, pretendToBeVisual: true, virtualConsole });
  const w = dom.window;
  w.eval(CONTENT_GM_FACTORY);
  if (setup) setup(w);
  w.eval(wrapForStayContent(builds[key]));
  return w;
}

for (const key of ['nomUserscript', 'nomLocalUserscript']) {
  test(`${key} annotates Vietnamese text when Stay runs it`, async () => {
    const w = stayPage('<!doctype html><html><head></head><body><p id="a">Xin chào bạn</p></body></html>', key);
    try {
      assert.ok(await waitFor(() => w.document.querySelector('#a ruby.zoopdog-nom-ruby')), 'a ruby appears');
      assert.deepEqual(w.__stayErrors || [], []);
      assert.ok(w.__stayMenu.length > 0, 'its menu commands are registered with Stay');
      const report = w.__stayMenu.find((item) => /report hidden readings/.test(item.caption));
      assert.ok(report, "the hidden-readings report is in Stay's menu");
      report.command();
      const text = w.document.querySelector('#zoopdog-nom-report textarea').value;
      assert.match(text, /^Zoopdog Nom Ruby report\nhttps:\/\/example\.test\//);
      assert.match(text, /rubies: [1-9]/);
      assert.deepEqual(w.__stayErrors || [], []);
    } finally {
      w.close();
    }
  });
}

for (const key of ['popupUserscript', 'popupLocalUserscript']) {
  test(`${key} starts without errors when Stay runs it, and builds no UI before a tap`, async () => {
    const w = stayPage('<!doctype html><html><head></head><body><p id="t">bạn bè ơi</p></body></html>', key);
    try {
      await sleep(300);
      assert.deepEqual(w.__stayErrors || [], []);
      assert.equal(w.document.getElementById('zoopdog-userscript-popup'), null);
    } finally {
      w.close();
    }
  });
}

for (const key of ['cjkRubyUserscript', 'cjkRubyLocalUserscript']) {
  test(`${key} puts Jyutping on Han text when Stay runs it`, async () => {
    const w = stayPage('<!doctype html><html><head></head><body><p id="h">廣東話</p></body></html>', key, {
      // The @require, which Stay injects into the same content world before the script.
      setup: (page) => {
        page.ToJyutping = { getJyutpingList: (text) => [...text].map((c) => [c, 'gwong2']) };
      },
    });
    try {
      assert.ok(await waitFor(() => w.document.querySelector('#h ruby')), 'a ruby appears');
      assert.deepEqual(w.__stayErrors || [], []);
    } finally {
      w.close();
    }
  });
}

test('the (Local) CJK build still asks the local server under Stay, whose GM_info.script.name is the @namespace', async () => {
  const w = stayPage(
    '<!doctype html><html><head></head><body><p>ゾゾアア</p></body></html>',
    'cjkRubyLocalUserscript',
    {
      setup: (page) => {
        page.ToJyutping = { getJyutpingList: (text) => [...text].map((c) => [c, null]) };
        page.__stayRespond = (details) =>
          Promise.resolve(
            details.url.startsWith('http://127.0.0.1:8770/')
              ? { status: 200, responseText: JSON.stringify({ english: { ゾゾアア: 'Zozo A' } }) }
              : { status: 500, responseText: '' }
          );
        page.fetch = () => Promise.reject(new Error('offline'));
      },
    }
  );
  try {
    assert.ok(
      await waitFor(() =>
        (w.__stayRequests || []).some((r) => r.url.startsWith('http://127.0.0.1:8770/v1/zoopdog/ja-loanword'))
      ),
      JSON.stringify(w.__stayRequests)
    );
  } finally {
    w.close();
  }
});

// A fragment in a vm, with Stay's content-world GM_xmlhttpRequest and long delays shortened.
function fragmentContext(globals) {
  const context = {
    Promise,
    Error,
    String,
    JSON,
    Date,
    Object,
    Array,
    encodeURIComponent,
    setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms || 0, 150)),
    clearTimeout: (id) => clearTimeout(id),
    ...globals,
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(CONTENT_GM_FACTORY, context);
  vm.runInContext(
    'var __stayApi = window.__stayMakeGm(["GM_xmlhttpRequest"], {}, {});' +
      'function GM_xmlhttpRequest() { return __stayApi.GM_xmlhttpRequest.apply(this, arguments); }',
    context
  );
  return context;
}

test('cjk-ruby request() settles through fetch when Stay never calls back (HTTP error, cut connection)', async () => {
  const source = fs.readFileSync(path.join(root, 'scripts/userscript/cjk-ruby-transport.js'), 'utf8');
  for (const answer of [{ status: 500, responseText: '' }, null]) {
    let fetched = 0;
    const context = fragmentContext({
      REQUEST_TIMEOUT_MS: 100,
      doc: { documentElement: { dataset: {} } },
      fetch: () => {
        fetched++;
        return Promise.resolve({ ok: true, text: () => Promise.resolve('from fetch') });
      },
    });
    context.__stayRespond = () => (answer ? Promise.resolve(answer) : Promise.reject(new Error('cut')));
    vm.runInContext(`${source}\nglobalThis.request = request;`, context);
    const text = await Promise.race([context.request('https://translate.example/t'), sleep(3000).then(() => 'HUNG')]);
    assert.equal(text, 'from fetch', JSON.stringify(answer));
    assert.equal(fetched, 1);
  }
});

test('cjk-ruby request() takes a 200 from Stay once, and asks fetch nothing', async () => {
  const source = fs.readFileSync(path.join(root, 'scripts/userscript/cjk-ruby-transport.js'), 'utf8');
  let fetched = 0;
  const context = fragmentContext({
    REQUEST_TIMEOUT_MS: 100,
    doc: { documentElement: { dataset: {} } },
    fetch: () => {
      fetched++;
      return Promise.reject(new Error('unused'));
    },
  });
  context.__stayRespond = () => Promise.resolve({ status: 200, responseText: 'from Stay' });
  vm.runInContext(`${source}\nglobalThis.request = request;`, context);
  assert.equal(await context.request('https://translate.example/t'), 'from Stay');
  await sleep(400); // past the watchdog: it was cleared, so fetch stays untouched
  assert.equal(fetched, 0);
});

test('the (Local) notes stream gives up when Stay never calls back, so the per-channel requests run', async () => {
  const source = fs.readFileSync(path.join(root, 'scripts/userscript/local-requests.js'), 'utf8');
  // Found by name at any indentation (Prettier moved the fragments to column 0).
  const start = source.search(/^[ \t]*function zooStreamNotesAll\(/m);
  const end = source.search(/^[ \t]*function zooFetchNotesAll\(/m);
  assert.ok(start > 0 && end > start);
  const context = fragmentContext({ ZOO_LOCAL_BASE: 'http://127.0.0.1:8770', ZOO_NOTES_ALL_TIMEOUT: 100 });
  context.__stayRespond = () => Promise.resolve({ status: 503, responseText: '' });
  vm.runInContext(`${source.slice(start, end)}\nglobalThis.stream = zooStreamNotesAll;`, context);
  const result = await Promise.race([context.stream('vi', 'bạn', () => {}), sleep(3000).then(() => 'HUNG')]);
  assert.equal(result, false);
});
