'use strict';

// The Workspace page in jsdom with its real scripts (docs/2026-12-19-free-layout-shell-plan.md, Phase 1):
// boot, the two-way switch with Classic, saved layouts and their fallbacks, export / import, tiles in
// layout order with their buttons and keys (focus and announcements), lazy loading, results equal to
// Classic's, the contract that the shell makes no network request, the phone layout, the palette, and
// that Classic gained only its one link.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const {
  bootWorkspace,
  memoryStorage,
  settle,
  tileOrder,
  withoutDrawing,
  stubCanvas,
  guardNetwork,
  root,
} = require('./support/workspace-dom');
const { documentWithCss, cascaded, contrastRatio, parseColor } = require('./support/css-cascade');

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const CLASSIC_PAGES = ['index.html', 'popupdict.html', 'pronunciation.html', 'homophones.html', 'pronguide.html'];
const click = (element) =>
  element.dispatchEvent(new element.ownerDocument.defaultView.MouseEvent('click', { bubbles: true }));
const key = (element, init) =>
  element.dispatchEvent(
    new element.ownerDocument.defaultView.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  );
const tile = (document, id) => document.querySelector(`[data-tile-id="${id}"]`);
const action = (document, id, name) => tile(document, id).querySelector(`[data-zd-ws-action="${name}"]`);
const live = (document) => document.getElementById('zd-ws-live').textContent;

test('boot: the saved-nothing board is the Pronunciation preset, the engines load once, and nothing is fetched', async () => {
  const w = bootWorkspace({ storage: memoryStorage() });
  const { document } = w;
  assert.ok(document.documentElement.classList.contains('zd-ws-ready'));
  assert.deepEqual(tileOrder(document), ['text-1', 'reading-1', 'reading-2', 'reading-3', 'about-1']);
  assert.equal(document.querySelector('[data-zd-ws-preset="pronunciation"]').getAttribute('aria-pressed'), 'true');
  assert.equal(document.querySelector('[data-zd-ws-preset="homophones"]').getAttribute('aria-pressed'), 'false');
  await settle(20);
  assert.deepEqual(
    w.requested,
    require('../js/workspace/ws-widgets.js').GROUPS.pron.slice(),
    'the pron group, once, in order'
  );
  assert.match(tile(document, 'reading-3').querySelector('.pron').textContent, /\S/);
  assert.equal(tile(document, 'reading-3').querySelector('select').value, 'saigon');
  assert.equal(document.querySelector('.zd-ws-text').value, 'Chào bạn! Bạn có khoẻ không?');
  assert.match(tile(document, 'about-1').textContent, /VNEDICT data by Paul Denisowski/);
  assert.deepEqual(w.network, []);
  assert.equal(document.getElementById('zd-ws-notice').hidden, true, 'no notice on a normal start');
});

test('a board of Text and About only loads no script at all (lazy groups)', async () => {
  const storage = memoryStorage({
    zoopdogWorkspace: JSON.stringify({
      v: 1,
      current: 'homophones',
      layouts: {
        homophones: {
          tiles: [
            { id: 't', widget: 'text', w: 4, h: 1 },
            { id: 'a', widget: 'about', w: 4, h: 1 },
          ],
        },
      },
    }),
  });
  const w = bootWorkspace({ storage });
  await settle(20);
  assert.deepEqual(w.requested, []);
  click(w.document.getElementById('zd-ws-add'));
  click(w.document.querySelector('[data-zd-ws-add="homophones"]'));
  assert.match(
    w.document.querySelector('[data-widget="homophones"] .zd-ws-tile-body').textContent,
    /Loading the pronunciation engine/
  );
  await settle(20);
  assert.equal(
    w.requested.length,
    require('../js/workspace/ws-widgets.js').GROUPS.pron.length,
    'loaded when the first tile that needs it arrives'
  );
  assert.match(w.document.querySelector('[data-widget="homophones"] .total').textContent, /homophone/);
});

test('a script group that fails to load shows an error with Retry in its tiles; the rest of the board works', async () => {
  const w = bootWorkspace({ storage: memoryStorage(), failGroups: true });
  await settle(20);
  const body = tile(w.document, 'reading-1').querySelector('.zd-ws-tile-body');
  assert.match(body.textContent, /could not be loaded/);
  assert.ok(body.querySelector('[data-zd-ws-action="retry"]'));
  assert.equal(w.document.querySelector('.zd-ws-text').disabled, false);
});

test('Classic → Workspace: every Classic page has one Workspace link, right before the Look picker; Classic loads no Workspace file', () => {
  for (const page of CLASSIC_PAGES) {
    const { document } = new JSDOM(read(page)).window;
    const links = document.querySelectorAll('a[href="workspace.html"]');
    assert.equal(links.length, 1, page);
    assert.equal(links[0].textContent, 'Workspace');
    assert.equal(links[0].parentElement.tagName, 'NAV', page);
    assert.ok(links[0].nextElementSibling.matches('label.zd-site-look'), `${page}: next to Look`);
    assert.doesNotMatch(read(page), /js\/workspace|css\/workspace/, page);
  }
});

test('Workspace → Classic: the Classic link is always in the bar and opens the Classic page of the focused tile', async () => {
  const w = bootWorkspace({ storage: memoryStorage() });
  const { document } = w;
  const classic = document.getElementById('zd-ws-classic');
  assert.equal(classic.tagName, 'A');
  assert.equal(classic.getAttribute('href'), 'pronunciation.html');
  action(document, 'about-1', 'collapse').focus();
  assert.equal(classic.getAttribute('href'), 'index.html');
  tile(document, 'reading-2').querySelector('select').focus();
  assert.equal(classic.getAttribute('href'), 'pronunciation.html');
  click(document.querySelector('[data-zd-ws-preset="homophones"]'));
  assert.equal(classic.getAttribute('href'), 'homophones.html');
  await settle(20);
  action(document, 'homophones-2', 'arrange').focus();
  assert.equal(classic.getAttribute('href'), 'homophones.html');
  // The bar's actions sit in one group that the phone layout pins to the bottom of the screen.
  assert.ok(classic.closest('.zd-ws-actions'));
  // The safe way back is in the Layout menu too, and ?reset clears a broken saved layout.
  assert.ok(document.querySelector('#zd-ws-layout-menu a[href="index.html"]'));
  assert.ok(document.querySelector('#zd-ws-layout-menu a[href="workspace.html?reset"]'));
});

test('?reset clears the saved layout and says so; the address loses the parameter', () => {
  const storage = memoryStorage({ zoopdogWorkspace: '{"v":1,"current":"homophones","layouts":{}}' });
  const w = bootWorkspace({ storage, url: 'https://zoopdog.test/workspace.html?reset#x' });
  assert.equal(storage.map.has('zoopdogWorkspace'), false);
  assert.equal(w.window.location.search, '');
  assert.equal(w.window.location.hash, '#x');
  assert.match(w.document.getElementById('zd-ws-notice-text').textContent, /cleared/);
  assert.deepEqual(tileOrder(w.document)[0], 'text-1');
});

test('a broken saved layout or blocked storage falls back to the presets with a notice; changes still work', async () => {
  const broken = memoryStorage({ zoopdogWorkspace: '{"v":1,' });
  let w = bootWorkspace({ storage: broken });
  assert.deepEqual(tileOrder(w.document), ['text-1', 'reading-1', 'reading-2', 'reading-3', 'about-1']);
  assert.equal(w.document.getElementById('zd-ws-notice').hidden, false);
  assert.match(w.document.getElementById('zd-ws-notice-text').textContent, /could not be read/);
  assert.equal(broken.map.get('zoopdogWorkspace'), '{"v":1,', 'not overwritten until the reader changes something');
  click(action(w.document, 'reading-1', 'later'));
  assert.equal(JSON.parse(broken.map.get('zoopdogWorkspace')).layouts.pronunciation.tiles[2].id, 'reading-1');
  click(w.document.querySelector('#zd-ws-notice [data-zd-ws-command="dismiss"]'));
  assert.equal(w.document.getElementById('zd-ws-notice').hidden, true);

  w = bootWorkspace({ storage: memoryStorage({}, { throws: true }) });
  assert.match(w.document.getElementById('zd-ws-notice-text').textContent, /not keeping layouts/);
  click(action(w.document, 'reading-1', 'later'));
  assert.deepEqual(tileOrder(w.document), ['text-1', 'reading-2', 'reading-1', 'reading-3', 'about-1']);
  w = bootWorkspace({ storage: null });
  assert.equal(w.document.querySelectorAll('.zd-ws-tile').length, 5);
});

test('tile buttons move and resize; focus stays on the button (or the tile at a limit) and the live region says where', async () => {
  const storage = memoryStorage();
  const w = bootWorkspace({ storage });
  const { document } = w;
  click(action(document, 'reading-3', 'arrange'));
  const panel = tile(document, 'reading-3').querySelector('.zd-ws-arrange');
  assert.equal(panel.hidden, false);
  assert.equal(action(document, 'reading-3', 'arrange').getAttribute('aria-expanded'), 'true');
  assert.equal(
    document.activeElement,
    action(document, 'reading-3', 'earlier'),
    "the panel's first button takes focus"
  );
  click(action(document, 'reading-3', 'earlier'));
  assert.deepEqual(tileOrder(document), ['text-1', 'reading-1', 'reading-3', 'reading-2', 'about-1']);
  assert.equal(document.activeElement, action(document, 'reading-3', 'earlier'));
  await settle(50);
  assert.equal(live(document), 'Reading (Sài Gòn) moved to 3 of 5.');
  click(action(document, 'reading-3', 'wider'));
  assert.equal(tile(document, 'reading-3').dataset.w, '3');
  await settle(50);
  assert.equal(live(document), 'Reading (Sài Gòn): width 3 of 4, height 2 of 3.');
  click(action(document, 'reading-3', 'earlier'));
  click(action(document, 'reading-3', 'earlier'));
  assert.equal(tileOrder(document)[0], 'reading-3');
  assert.equal(action(document, 'reading-3', 'earlier').disabled, true);
  assert.equal(document.activeElement, tile(document, 'reading-3'), 'at the first place focus falls back to the tile');
  const saved = JSON.parse(storage.map.get('zoopdogWorkspace'));
  assert.deepEqual(
    saved.layouts.pronunciation.tiles.map((t) => t.id),
    tileOrder(document)
  );
  // Labels name the tile, the size shows on the panel.
  assert.equal(action(document, 'reading-3', 'wider').getAttribute('aria-label'), 'Make Reading (Sài Gòn) wider');
  assert.equal(panel.querySelector('[data-zd-ws-group="width"] .zd-ws-arrange-label').textContent, 'Width 3');
  key(document.activeElement, { key: 'Escape' });
  assert.equal(panel.hidden, true);
  assert.equal(
    document.activeElement,
    action(document, 'reading-3', 'arrange'),
    "Escape returns focus to the tile's Arrange button"
  );
});

test('keys: Alt+arrows move, Alt+Shift+arrows resize the focused tile; not inside the text field', async () => {
  const w = bootWorkspace({ storage: memoryStorage() });
  const { document } = w;
  const start = action(document, 'reading-1', 'collapse');
  start.focus();
  assert.match(start.getAttribute('aria-keyshortcuts'), /Alt\+ArrowRight/);
  key(start, { key: 'ArrowRight', altKey: true });
  assert.deepEqual(tileOrder(document), ['text-1', 'reading-2', 'reading-1', 'reading-3', 'about-1']);
  assert.equal(document.activeElement, start, "focus stays on the moved tile's control");
  key(start, { key: 'ArrowLeft', altKey: true });
  key(start, { key: 'ArrowLeft', altKey: true });
  assert.equal(tileOrder(document)[0], 'reading-1');
  key(start, { key: 'ArrowRight', altKey: true, shiftKey: true });
  key(start, { key: 'ArrowDown', altKey: true, shiftKey: true });
  assert.deepEqual([tile(document, 'reading-1').dataset.w, tile(document, 'reading-1').dataset.h], ['3', '3']);
  key(start, { key: 'ArrowUp', altKey: true, shiftKey: true });
  assert.equal(tile(document, 'reading-1').dataset.h, '2');
  // In the textarea Alt+arrows are the system's (word moves on a Mac): the board does nothing.
  const field = document.querySelector('.zd-ws-text');
  const before = tileOrder(document);
  const event = new w.window.KeyboardEvent('keydown', {
    key: 'ArrowRight',
    altKey: true,
    bubbles: true,
    cancelable: true,
  });
  field.dispatchEvent(event);
  assert.equal(event.defaultPrevented, false);
  assert.deepEqual(tileOrder(document), before);
});

test('every control is a real button, link, select or field, reachable by Tab, in layout order', () => {
  const w = bootWorkspace({ storage: memoryStorage() });
  const { document } = w;
  const focusable = Array.from(document.querySelectorAll('button, a[href], select, textarea, input')).filter(
    (element) => !element.closest('[hidden], template') && element.tabIndex >= 0 && !element.disabled
  );
  assert.ok(focusable.length > 20);
  for (const element of focusable) {
    const name = element.getAttribute('aria-label') || element.textContent.trim() || element.getAttribute('title');
    assert.ok(name, `${element.outerHTML.slice(0, 80)} has a name`);
  }
  assert.equal(
    document.querySelectorAll('[tabindex]:not([tabindex="-1"])').length,
    0,
    'no positive tabindex: DOM order is focus order'
  );
  // Tile order in the focus sequence follows the layout.
  const tilesInFocusOrder = [
    ...new Set(
      focusable
        .map((element) => element.closest('.zd-ws-tile'))
        .filter(Boolean)
        .map((t) => t.dataset.tileId)
    ),
  ];
  assert.deepEqual(tilesInFocusOrder, tileOrder(document));
  assert.equal(document.querySelector('.zd-ws-skip').getAttribute('href'), '#zd-ws-board');
  assert.equal(document.getElementById('zd-ws-live').getAttribute('aria-live'), 'polite');
  for (const section of document.querySelectorAll('.zd-ws-tile')) {
    assert.equal(document.getElementById(section.getAttribute('aria-labelledby')).tagName, 'H2');
  }
});

test('Add, remove, settings, collapse and Arrange mode', async () => {
  const storage = memoryStorage();
  const w = bootWorkspace({ storage });
  const { document } = w;
  const add = document.getElementById('zd-ws-add');
  click(add);
  assert.equal(add.getAttribute('aria-expanded'), 'true');
  assert.deepEqual(
    Array.from(document.querySelectorAll('[data-zd-ws-add]')).map((b) => b.dataset.zdWsAdd),
    [
      'text',
      'reading',
      'ipa',
      'homophones',
      'dictionary',
      'guide',
      'tones',
      'pronunciation-daw',
      'glyph-galaxy',
      'about',
    ]
  );
  assert.equal(document.activeElement, document.querySelector('[data-zd-ws-add="text"]'));
  click(document.querySelector('[data-zd-ws-add="homophones"]'));
  assert.equal(document.getElementById('zd-ws-tray').hidden, true);
  assert.equal(tileOrder(document).at(-1), 'homophones-1');
  assert.equal(document.activeElement, tile(document, 'homophones-1'));
  await settle(50);
  assert.equal(live(document), 'Added Homophones (Hà Nội), 6 of 6.');
  const chip = tile(document, 'homophones-1').querySelector('select');
  chip.value = 'quangnam';
  chip.dispatchEvent(new w.window.Event('change', { bubbles: true }));
  assert.equal(tile(document, 'homophones-1').dataset.dialect, 'quangnam');
  assert.equal(chip.dataset.value, 'quangnam');
  assert.equal(
    JSON.parse(storage.map.get('zoopdogWorkspace')).layouts.pronunciation.tiles[5].params.dialect,
    'quangnam'
  );
  click(action(document, 'reading-2', 'collapse'));
  assert.equal(tile(document, 'reading-2').querySelector('.zd-ws-tile-body').hidden, true);
  assert.equal(action(document, 'reading-2', 'collapse').getAttribute('aria-expanded'), 'false');
  click(action(document, 'reading-2', 'arrange'));
  click(action(document, 'reading-2', 'remove'));
  assert.equal(tile(document, 'reading-2'), null);
  assert.equal(document.activeElement, tile(document, 'reading-3'), 'focus goes to the next tile');
  const arrange = document.getElementById('zd-ws-arrange');
  click(arrange);
  assert.equal(arrange.getAttribute('aria-pressed'), 'true');
  assert.ok(document.getElementById('zd-ws-board').classList.contains('is-arranging'));
  assert.equal(document.getElementById('zd-ws-hint').hidden, false);
  assert.ok(
    Array.from(document.querySelectorAll('.zd-ws-arrange')).every((panel) => !panel.hidden),
    'every tile shows its panel'
  );
  click(arrange);
  assert.ok(Array.from(document.querySelectorAll('.zd-ws-arrange')).every((panel) => panel.hidden));
  // Remove everything: the empty board says how to add, focus goes to Add.
  for (const id of tileOrder(document)) {
    click(action(document, id, 'arrange'));
    click(action(document, id, 'remove'));
  }
  assert.equal(document.getElementById('zd-ws-empty').hidden, false);
  assert.equal(document.activeElement, add);
  click(document.getElementById('zd-ws-layout'));
  click(document.querySelector('[data-zd-ws-command="reset"]'));
  assert.deepEqual(tileOrder(document), ['text-1', 'reading-1', 'reading-2', 'reading-3', 'about-1']);
});

test('one shared text: typing re-renders every tile once per pause; presets keep a typed text, swap an untouched sample', async () => {
  const w = bootWorkspace({ storage: memoryStorage() });
  const { document } = w;
  await settle(20);
  const field = document.querySelector('.zd-ws-text');
  field.value = 'ba';
  field.dispatchEvent(new w.window.Event('input'));
  const before = tile(document, 'reading-1').querySelector('.pron').textContent;
  await settle(150);
  assert.notEqual(tile(document, 'reading-1').querySelector('.pron').textContent, before);
  field.value = '';
  field.dispatchEvent(new w.window.Event('input'));
  await settle(150);
  assert.match(tile(document, 'reading-2').textContent, /Type Vietnamese text in a Text tile/);
  // An untouched sample gives way to the next preset's.
  const other = bootWorkspace({ storage: memoryStorage() });
  click(other.document.querySelector('[data-zd-ws-preset="homophones"]'));
  assert.equal(other.document.querySelector('.zd-ws-text').value, 'Giảm giá là gì? Nguyễn Hoàng là ai?');
  // A typed text stays.
  field.value = 'Sài Gòn';
  field.dispatchEvent(new w.window.Event('input'));
  click(document.querySelector('[data-zd-ws-preset="homophones"]'));
  assert.equal(document.querySelector('.zd-ws-text').value, 'Sài Gòn');
  assert.deepEqual(tileOrder(document), ['text-1', 'homophones-1', 'homophones-2', 'about-1']);
});

test('export writes the workspace file; import replaces it, or refuses a foreign file with a notice', async () => {
  const storage = memoryStorage();
  const w = bootWorkspace({ storage });
  const { document, window } = w;
  let blob = null;
  window.URL.createObjectURL = (value) => {
    blob = value;
    return 'blob:zoopdog-test';
  };
  window.URL.revokeObjectURL = () => {};
  let downloaded = null;
  window.HTMLAnchorElement.prototype.click = function clickDownload() {
    downloaded = { href: this.href, name: this.download };
  };
  click(action(document, 'reading-1', 'later'));
  click(document.getElementById('zd-ws-layout'));
  click(document.querySelector('[data-zd-ws-command="export"]'));
  assert.deepEqual(downloaded, { href: 'blob:zoopdog-test', name: 'zoopdog-workspace.json' });
  const exported = await new Promise((resolve) => {
    const reader = new window.FileReader();
    reader.addEventListener('load', () => resolve(reader.result));
    reader.readAsText(blob);
  });
  assert.equal(JSON.parse(exported).kind, 'zoopdog-workspace');
  assert.equal(JSON.parse(exported).layouts.pronunciation.tiles[2].id, 'reading-1');

  const input = document.getElementById('zd-ws-import-file');
  const pick = async (text) => {
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [new window.File([text], 'layout.json', { type: 'application/json' })],
    });
    input.dispatchEvent(new window.Event('change'));
    await settle(30);
  };
  const imported = JSON.parse(exported);
  imported.current = 'homophones';
  imported.layouts.homophones.tiles.reverse();
  await pick(JSON.stringify(imported));
  assert.deepEqual(tileOrder(document), ['about-1', 'homophones-2', 'homophones-1', 'text-1']);
  assert.equal(JSON.parse(storage.map.get('zoopdogWorkspace')).current, 'homophones');
  await pick('{"hello": "world"}');
  assert.match(
    document.getElementById('zd-ws-notice-text').textContent,
    /Layout not imported: The file is not a Zoopdog workspace layout/
  );
  assert.deepEqual(
    tileOrder(document),
    ['about-1', 'homophones-2', 'homophones-1', 'text-1'],
    'a refused file changes nothing'
  );
});

test("results equal Classic's: the same reading and homophones for the same text and dialect", async () => {
  const text = 'Nguyễn Thị Minh Khai! Quyển sách này giá 125.000 đồng? Khuya rồi.';
  // Classic: pronunciation.html and homophones.html with their own scripts, run in order.
  const classic = (page) => {
    const dom = new JSDOM(read(page), {
      url: `https://zoopdog.test/${page}`,
      runScripts: 'outside-only',
      pretendToBeVisual: true,
    });
    stubCanvas(dom.window);
    dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    guardNetwork(dom.window);
    const context = dom.getInternalVMContext();
    for (const script of dom.window.document.querySelectorAll('script[src]')) {
      const src = script.getAttribute('src');
      if (src.includes('zd-look.js')) continue;
      new vm.Script(read(src), { filename: src }).runInContext(context);
    }
    dom.window.document.getElementById('input').value = text;
    return dom;
  };
  const pron = classic('pronunciation.html');
  vm.runInContext('pronounceMe()', pron.getInternalVMContext());
  const homs = classic('homophones.html');
  vm.runInContext('homophoneMe()', homs.getInternalVMContext());

  const storage = memoryStorage({
    zoopdogWorkspace: JSON.stringify({
      v: 1,
      current: 'pronunciation',
      layouts: {
        pronunciation: {
          tiles: [
            { id: 't', widget: 'text', w: 2, h: 1 },
            ...['hanoi', 'quangnam', 'saigon'].map((dialect) => ({
              id: `r-${dialect}`,
              widget: 'reading',
              params: { dialect },
              w: 1,
              h: 1,
            })),
            ...['hanoi', 'quangnam', 'saigon'].map((dialect) => ({
              id: `h-${dialect}`,
              widget: 'homophones',
              params: { dialect },
              w: 1,
              h: 1,
            })),
          ],
        },
      },
    }),
  });
  const w = bootWorkspace({ storage });
  await settle(20);
  const field = w.document.querySelector('.zd-ws-text');
  field.value = text;
  field.dispatchEvent(new w.window.Event('input'));
  await settle(150);
  for (const dialect of ['hanoi', 'quangnam', 'saigon']) {
    const mine = tile(w.document, `r-${dialect}`).querySelector('.pron');
    const theirs = pron.window.document.querySelector(`.block[dialect=${dialect}] .pron`);
    assert.ok(mine.querySelector('.zoopdog-word'), dialect);
    assert.equal(withoutDrawing(mine), withoutDrawing(theirs), `reading ${dialect}`);
    const myList = tile(w.document, `h-${dialect}`);
    const theirList = homs.window.document.querySelector(`.block[dialect=${dialect}] .pron`);
    const texts = (root, selector) => Array.from(root.querySelectorAll(selector)).map((node) => node.textContent);
    assert.deepEqual(texts(myList, '.total'), texts(theirList, '.total'), `count ${dialect}`);
    assert.deepEqual(texts(myList, '.ipa'), texts(theirList, '.ipa'), `IPA ${dialect}`);
    assert.deepEqual(texts(myList, '.warning'), texts(theirList, '.warning'), `warning ${dialect}`);
    assert.deepEqual(
      texts(myList, 'p.homophone'),
      texts(theirList, 'p.homophone').filter((item) => item.trim()),
      `homophones ${dialect}`
    );
  }
});

test('contract: the Workspace calls no endpoint: no network API outside ws-data.js, no host in its sources, nothing fetched for a pronunciation board', async () => {
  const sources = fs
    .readdirSync(path.join(root, 'js/workspace'))
    .filter((name) => name.endsWith('.js'))
    .map((name) => [name, read(`js/workspace/${name}`)]);
  // Phase 3 added ws-edit, ws-names, ws-drag, ws-lookup, ws-palette and ws-dict-tile (the tile out of ws-dictionary.js);
  // 2026-12-20 the Tones tile (ws-tones.js); 2026-12-23 the Tile style menu (ws-skin.js).
  assert.equal(sources.length, 15);
  for (const [name, source] of sources) {
    // Phase 2: ws-data.js is the one reader of the site's files (an allowlist, test/workspace-dictionary.test.js).
    const network = name === 'ws-data.js' ? [] : [/\bfetch\s*\(/, /XMLHttpRequest/];
    for (const pattern of [
      ...network,
      /sendBeacon/,
      /WebSocket/,
      /EventSource/,
      /importScripts/,
      /https?:\/\//,
      /:8770/,
      /\/v1\//,
      /zoopdog_search/,
      /\.localhost/,
    ]) {
      assert.doesNotMatch(source, pattern, `${name}: ${pattern}`);
    }
  }
  // The only files it asks for at run time are its script groups, all local and present.
  const { GROUPS } = require('../js/workspace/ws-widgets.js');
  for (const file of Object.values(GROUPS).flat()) assert.ok(fs.existsSync(path.join(root, file)), file);
  const w = bootWorkspace({ storage: memoryStorage() });
  await settle(20);
  click(w.document.getElementById('zd-ws-add'));
  click(w.document.querySelector('[data-zd-ws-add="homophones"]'));
  const field = w.document.querySelector('.zd-ws-text');
  field.value = 'xin chào';
  field.dispatchEvent(new w.window.Event('input'));
  await settle(150);
  assert.deepEqual(w.network, []);
  assert.ok(w.requested.every((src) => Object.values(GROUPS).flat().includes(src)));
  // The page itself links only local files, and none of Classic's look.
  const html = read('workspace.html');
  for (const match of html.matchAll(/<(?:link|script)\b[^>]*\b(?:href|src)="([^"]+)"/g)) {
    assert.doesNotMatch(match[1], /^(?:[a-z]+:)?\/\//i, match[1]);
    assert.ok(fs.existsSync(path.join(root, match[1].split(/[?#]/)[0])), match[1]);
  }
  assert.doesNotMatch(html, /css\/style\.css|css\/look\.css|zd-look\.js|fonts\.googleapis/);
});

const css = read('css/workspace.css');
const phone = { media: (text) => /max-width:\s*(?:599|1023)px/.test(text) };
const tablet = { media: (text) => /max-width:\s*1023px/.test(text) };
const coarse = { media: (text) => /pointer:\s*coarse/.test(text) };

test('phone (390 px): one column in layout order, the actions in a bottom bar, popovers above it, width hidden', () => {
  const w = bootWorkspace({ storage: memoryStorage() });
  const window = documentWithCss(w.document.body.innerHTML, ['css/workspace.css']);
  const document = window.document;
  const board = document.getElementById('zd-ws-board');
  assert.equal(cascaded(window, board, 'grid-template-columns'), 'repeat(4, minmax(0, 1fr))');
  assert.equal(cascaded(window, board, 'grid-template-columns', tablet), 'repeat(2, minmax(0, 1fr))');
  assert.equal(cascaded(window, board, 'grid-template-columns', phone), 'minmax(0, 1fr)');
  const about = document.querySelector('[data-tile-id="about-1"]');
  assert.equal(cascaded(window, about, 'grid-column'), 'auto/span 4');
  assert.equal(cascaded(window, about, 'grid-column', tablet), 'auto/span 2');
  assert.equal(cascaded(window, about, 'grid-column', phone), 'auto/span 1');
  assert.equal(cascaded(window, document.querySelector('[data-tile-id="reading-1"]'), 'grid-row', phone), 'auto');
  const actions = document.querySelector('.zd-ws-actions');
  assert.equal(cascaded(window, actions, 'position', phone), 'fixed');
  assert.equal(cascaded(window, actions, 'bottom', phone), '0');
  // Find (Phase 3), Add, Arrange, Layout, Classic.
  assert.equal(cascaded(window, actions, 'grid-template-columns', phone), 'repeat(5, 1fr)');
  assert.equal(cascaded(window, document.getElementById('zd-ws-tray'), 'position', phone), 'fixed');
  assert.equal(cascaded(window, document.querySelector('[data-zd-ws-group="width"]'), 'display', phone), 'none');
  assert.equal(cascaded(window, document.querySelector('.zd-ws-tile-body'), 'flex', phone), 'none');
  // No fixed width wider than a phone anywhere in the sheet.
  for (const [, value] of css.matchAll(/(?:^|[;\s{])(?:min-)?width:\s*(\d+)px/g))
    assert.ok(Number(value) <= 360, `width ${value}px`);
});

test('touch: 44 px targets and 16 px fields; DOM order is the visual order (no `order`, no `dense`)', () => {
  const w = bootWorkspace({ storage: memoryStorage() });
  const window = documentWithCss(w.document.body.innerHTML, ['css/workspace.css']);
  const document = window.document;
  for (const selector of [
    '#zd-ws-add',
    '.zd-ws-preset',
    '.zd-ws-chip',
    '[data-zd-ws-action="earlier"]',
    '[data-zd-ws-action="remove"]',
    '.zd-ws-tray-item, .zd-ws-menu-item',
  ]) {
    const element = document.querySelector(selector) || document.querySelector('.zd-ws-menu-item');
    assert.equal(cascaded(window, element, 'min-height', coarse), '44px', selector);
  }
  assert.equal(cascaded(window, document.querySelector('.zd-ws-chip'), 'font-size', coarse), '16px');
  assert.ok(
    parseFloat(cascaded(window, document.querySelector('.zd-ws-text'), 'font')) >= 16 ||
      /20px/.test(cascaded(window, document.querySelector('.zd-ws-text'), 'font'))
  );
  assert.doesNotMatch(css, /(?:^|[;{\s])order\s*:|grid-auto-flow:\s*[^;]*dense/m);
});

test('motion only without prefers-reduced-motion, never on results; the glide is skipped for readers who ask for less', () => {
  const motion = /(?:transition|animation)\s*:/g;
  const outside = css.replace(/@media \(prefers-reduced-motion: no-preference\)\s*\{[\s\S]*$/, '');
  assert.equal(
    (outside.match(motion) || []).length,
    0,
    'every transition and animation sits in the no-preference block'
  );
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\)/);
  assert.doesNotMatch(
    css.match(/@media \(prefers-reduced-motion: no-preference\)[\s\S]*$/)[0],
    /\.pron|\.homophone|\.ipa|zoopdog-word/
  );
  const moving = bootWorkspace({ storage: memoryStorage() });
  click(action(moving.document, 'reading-3', 'earlier'));
  assert.ok(moving.animations.length > 0, 'tiles glide');
  assert.ok(moving.animations.every((item) => item.timing.duration <= 200));
  const still = bootWorkspace({ storage: memoryStorage(), reducedMotion: true });
  click(action(still.document, 'reading-3', 'earlier'));
  assert.equal(still.animations.length, 0, 'no glide under reduced motion');
});

test('palette: text 4.5:1 and control borders 3:1 on the Workspace surfaces; light only; no url() or external font', () => {
  const styl = read('css/workspace.styl');
  const token = (name) => parseColor(styl.match(new RegExp(`^\\$${name} = (#[0-9A-Fa-f]{6})`, 'm'))[1]);
  const pairs = [
    ['ws-ink', 'ws-page', 4.5],
    ['ws-muted', 'ws-page', 4.5],
    ['ws-muted', 'ws-surface', 4.5],
    ['ws-accent', 'ws-page', 4.5],
    ['ws-accent', 'ws-surface', 4.5],
    ['ws-accent', 'ws-accent-tint', 4.5],
    ['ws-muted', 'ws-sunken', 4.5],
    ['ws-muted', 'ws-wash', 4.5],
    ['ws-danger', 'ws-surface', 4.5],
    ['ws-warn-ink', 'ws-warn-bg', 4.5],
    ['ws-hanoi-ink', 'ws-hanoi-bg', 4.5],
    ['ws-quangnam-ink', 'ws-quangnam-bg', 4.5],
    ['ws-saigon-ink', 'ws-saigon-bg', 4.5],
    ['ws-control-line', 'ws-page', 3],
    ['ws-control-line', 'ws-surface', 3],
    ['ws-accent', 'ws-surface', 3],
  ];
  for (const [fg, bg, min] of pairs) {
    const ratio = contrastRatio(token(fg), token(bg));
    assert.ok(ratio >= min, `${fg} on ${bg}: ${ratio.toFixed(2)}`);
  }
  assert.equal(
    contrastRatio(parseColor('#FFFFFF'), token('ws-accent')) >= 4.5,
    true,
    'white on the accent (skip link, mark)'
  );
  assert.doesNotMatch(css, /url\(|@import|@font-face|prefers-color-scheme/);
  assert.match(css, /color-scheme: light/);
});
