'use strict';

// The Workspace's Phase 3 (docs/2026-12-19-free-layout-shell-plan.md): the v2 layout schema (tabs, named
// layouts, Text B) and its migration from v1, tabs inside a tile (stack, unstack, the tabs pattern), Text A /
// Text B, named layouts in the Layout menu, pointer drag in Arrange mode (with the keyboard moves kept), the
// Find palette (Ctrl+K / ⌘K) and keyboard lookup (Ctrl+Enter, the Look up button, the palette).

const assert = require('node:assert/strict');
const test = require('node:test');
const { bootWorkspace, memoryStorage, settle, tileOrder } = require('./support/workspace-dom');
const { files, fakeDatabase, recordChannels, loadFrame } = require('./support/workspace-dictionary-fakes');
const layout = require('../js/workspace/ws-layout.js');
const edit = require('../js/workspace/ws-edit.js');
const widgets = require('../js/workspace/ws-widgets.js');

const specs = widgets.specs();
const click = (element) =>
  element.dispatchEvent(new element.ownerDocument.defaultView.MouseEvent('click', { bubbles: true }));
const key = (element, init) =>
  element.dispatchEvent(
    new element.ownerDocument.defaultView.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  );
const tile = (document, id) => document.querySelector(`[data-tile-id="${id}"]`);
const action = (document, id, name) => tile(document, id).querySelector(`[data-zd-ws-action="${name}"]`);
const live = (document) => document.getElementById('zd-ws-live').textContent;
const saved = (storage) => JSON.parse(storage.map.get('zoopdogWorkspace'));
const boardOf = (current, layouts, extra = {}) =>
  memoryStorage({ zoopdogWorkspace: JSON.stringify({ v: 2, current, layouts, ...extra }) });

// -- The model

test('schema v2: a v1 value migrates unchanged; tabs, Text B and named layouts are read, anything odd repaired', () => {
  const v1 = {
    v: 1,
    current: 'homophones',
    layouts: { homophones: { tiles: [{ id: 't', widget: 'text', params: {}, w: 4, h: 1 }] } },
  };
  const read = layout.normalizeWorkspace(v1, specs);
  assert.equal(read.status, 'ok');
  assert.equal(read.workspace.v, 2);
  assert.deepEqual(read.workspace.layouts.homophones.tiles, v1.layouts.homophones.tiles);
  const value = {
    v: 2,
    current: 'my-2',
    layouts: {
      pronunciation: {
        tiles: [
          {
            id: 'r',
            widget: 'reading',
            params: { dialect: 'saigon', source: 'b' },
            w: 1,
            h: 1,
            active: 9,
            tabs: [
              { id: 'r', widget: 'dictionary' },
              { widget: 'evil' },
              { id: 'g', widget: 'guide', params: { section: 'nope' } },
              ...Array.from({ length: 8 }, () => ({ widget: 'ipa' })),
            ],
          },
          { id: 't', widget: 'text', params: { source: 'a' }, w: 2, h: 1 },
        ],
      },
      'my-2': { name: '  Morning\u0007 reading  ', tiles: [{ widget: 'text', w: 4, h: 1 }] },
      'my-3': { tiles: [{ widget: 'text' }] },
      'my-4': { name: 'x'.repeat(90), tiles: [{ widget: 'about' }] },
      'yours-1': { name: 'Other', tiles: [{ widget: 'text' }] },
      ['__proto__']: { name: 'Proto', tiles: [{ widget: 'text' }] },
    },
  };
  const { workspace, status } = layout.normalizeWorkspace(JSON.parse(JSON.stringify(value)), specs);
  assert.equal(status, 'repaired');
  const [stack, text] = workspace.layouts.pronunciation.tiles;
  assert.deepEqual(
    stack.tabs.map((pane) => `${pane.id}:${pane.widget}`).slice(0, 2),
    ['dictionary-1:dictionary', 'g:guide'],
    'a duplicate tab id is replaced, an unknown widget dropped'
  );
  assert.equal(stack.tabs.length, layout.MAX_TABS - 1, 'at most six panes');
  assert.equal(stack.tabs[1].params.section, 'consonants', 'a bad setting falls back to its default');
  assert.equal(stack.active, layout.MAX_TABS - 1, 'the shown tab is clamped');
  assert.equal(stack.h, 2, 'the stack is as tall as its Dictionary pane needs');
  assert.deepEqual(stack.params, { dialect: 'saigon', source: 'b' });
  assert.deepEqual(text.params, {}, 'Text A, the default, is left out (layouts with one text read as before)');
  assert.deepEqual(Object.keys(workspace.layouts), [
    'reading',
    'pronunciation',
    'homophones',
    'compare',
    'my-2',
    'my-4',
  ]);
  assert.equal(workspace.layouts['my-2'].name, 'Morning reading', 'control characters and outer spaces go');
  assert.equal(workspace.layouts['my-4'].name.length, layout.MAX_NAME);
  assert.equal(workspace.current, 'my-2', 'a named layout can be the current one');
  assert.equal({}.name, undefined, 'no prototype pollution');
});

test('stack, unstack, tab shown and move-to reducers keep ids, sizes and minimums', () => {
  const start = layout.presetLayout('reading', specs);
  const ids = (value) => value.tiles.map((one) => one.id);
  // Stack the Sài Gòn reading (2 x 1) into the Dictionary (2 x 3): one tile, the reading shown.
  const stacked = edit.stackWithNext(start, 'dictionary-1', specs);
  assert.deepEqual(ids(stacked), ['text-1', 'dictionary-1', 'guide-1', 'about-1']);
  const stack = stacked.tiles[1];
  assert.deepEqual(
    layout.panes(stack).map((pane) => pane.id),
    ['dictionary-1', 'reading-1']
  );
  assert.equal(stack.active, 1);
  assert.deepEqual([stack.w, stack.h], [2, 3]);
  assert.equal(edit.stackWithNext(stacked, 'about-1', specs), stacked, 'the last tile has nothing to stack');
  // The tab shown changes; the same value when it is already shown.
  const first = edit.setActiveTab(stacked, 'dictionary-1', 0);
  assert.equal(first.tiles[1].active, undefined);
  assert.equal(edit.setActiveTab(first, 'dictionary-1', 0), first);
  assert.equal(edit.setActiveTab(first, 'dictionary-1', 7), first);
  // Unstacking the tile's own pane: its tab becomes the tile, the Dictionary gets a fresh id after it.
  const split = edit.unstack(first, 'dictionary-1', specs);
  assert.deepEqual(ids(split.layout), ['text-1', 'dictionary-1', 'dictionary-2', 'guide-1', 'about-1']);
  assert.equal(split.layout.tiles[1].widget, 'reading');
  assert.equal(split.id, 'dictionary-2');
  assert.equal(split.layout.tiles[2].h, 3);
  // Unstacking a tab keeps its id.
  assert.deepEqual(ids(edit.unstack(stacked, 'dictionary-1', specs).layout), [
    'text-1',
    'dictionary-1',
    'reading-1',
    'guide-1',
    'about-1',
  ]);
  assert.equal(edit.unstack(start, 'text-1', specs).id, null, 'a single pane cannot be unstacked');
  // A stack takes at most six panes.
  let many = {
    tiles: Array.from({ length: 7 }, (_, n) => ({
      id: `i${n}`,
      widget: 'ipa',
      params: { dialect: 'hanoi' },
      w: 1,
      h: 1,
    })),
  };
  for (let n = 0; n < 5; n += 1) many = edit.stackWithNext(many, 'i0', specs);
  assert.equal(layout.panes(many.tiles[0]).length, 6);
  assert.equal(edit.stackWithNext(many, 'i0', specs), many);
  // Move to a place (pointer drag), clamped.
  assert.deepEqual(ids(edit.moveTileTo(start, 'about-1', 0)), [
    'about-1',
    'text-1',
    'dictionary-1',
    'reading-1',
    'guide-1',
  ]);
  assert.deepEqual(ids(edit.moveTileTo(start, 'text-1', 99)), [
    'dictionary-1',
    'reading-1',
    'guide-1',
    'about-1',
    'text-1',
  ]);
  assert.equal(edit.moveTileTo(start, 'text-1', 0), start);
  // A setting changes on the tab shown, not on the tile's own pane.
  const chip = layout.setParam(stacked, 'dictionary-1', 'dialect', 'hanoi', specs);
  assert.equal(chip.tiles[1].params.dialect, 'saigon');
  assert.equal(chip.tiles[1].tabs[0].params.dialect, 'hanoi');
  assert.deepEqual(layout.setParam(chip, 'dictionary-1', 'source', 'a', specs).tiles[1].tabs[0].params, {
    dialect: 'hanoi',
  });
});

test('named layouts: save as copies the board, names are unique (any case, presets included), at most eight; rename; delete', () => {
  let workspace = layout.defaultWorkspace(specs);
  const saved1 = edit.saveLayoutAs(workspace, '  Evening  ');
  assert.equal(saved1.ok, true);
  workspace = saved1.workspace;
  assert.equal(workspace.current, 'my-1');
  assert.equal(workspace.layouts['my-1'].name, 'Evening');
  assert.deepEqual(workspace.layouts['my-1'].tiles, workspace.layouts.pronunciation.tiles);
  assert.notEqual(workspace.layouts['my-1'].tiles, workspace.layouts.pronunciation.tiles, 'a copy');
  assert.match(edit.saveLayoutAs(workspace, 'evening').reason, /already/);
  assert.match(edit.saveLayoutAs(workspace, 'READING').reason, /already/, 'a preset label is taken');
  assert.match(edit.saveLayoutAs(workspace, '   ').reason, /name/);
  // A layout of the reader's keeps its name through a tile change.
  workspace = layout.withLayout(workspace, layout.moveTile(workspace.layouts['my-1'], 'about-1', -9));
  assert.equal(workspace.layouts['my-1'].name, 'Evening');
  assert.deepEqual(edit.layoutIds(workspace), ['reading', 'pronunciation', 'homophones', 'compare', 'my-1']);
  for (let n = 2; n <= layout.MAX_CUSTOM; n += 1) workspace = edit.saveLayoutAs(workspace, `L${n}`).workspace;
  assert.match(edit.saveLayoutAs(workspace, 'One more').reason, /8 layouts/);
  assert.equal(edit.renameLayout(workspace, 'my-1', 'Night').workspace.layouts['my-1'].name, 'Night');
  assert.equal(edit.renameLayout(workspace, 'my-1', 'evening').ok, true, 'its own name in another case is fine');
  assert.match(edit.renameLayout(workspace, 'my-1', 'L2').reason, /already/);
  assert.equal(edit.renameLayout(workspace, 'reading', 'Mine').ok, false, 'presets keep their names');
  const deleted = edit.deleteLayout({ ...workspace, current: 'my-1' }, 'my-1');
  assert.equal(deleted.current, 'pronunciation');
  assert.equal(Object.prototype.hasOwnProperty.call(deleted.layouts, 'my-1'), false);
  assert.equal(edit.deleteLayout(workspace, 'reading'), workspace);
  // The export file carries them; a hostile file cannot smuggle markup or extra keys through a name.
  const text = layout.exportText(workspace);
  const back = layout.importText(text, specs);
  assert.equal(back.ok, true);
  assert.deepEqual(edit.layoutIds(back.workspace), edit.layoutIds(workspace));
  const hostile = layout.importText(
    JSON.stringify({
      kind: 'zoopdog-workspace',
      v: 2,
      current: 'my-1',
      layouts: {
        'my-1': {
          name: '<img src=x onerror=alert(1)>',
          tiles: [{ widget: 'text', tabs: [{ widget: 'script' }, 'x', null] }],
          extra: 1,
        },
      },
    }),
    specs
  );
  assert.equal(hostile.ok, true);
  assert.deepEqual(Object.keys(hostile.workspace.layouts['my-1']), ['name', 'tiles']);
  assert.equal(hostile.workspace.layouts['my-1'].tiles[0].tabs, undefined);
});

// -- Tabs inside a tile

test('tabs: Stack puts the next tile into this one as a tab (the tabs pattern), Unstack splits it out, saved in this browser', async () => {
  const storage = memoryStorage();
  const w = bootWorkspace({ storage });
  const { document } = w;
  await settle(30);
  click(action(document, 'reading-1', 'arrange'));
  click(action(document, 'reading-1', 'stack'));
  assert.deepEqual(tileOrder(document), ['text-1', 'reading-1', 'reading-3', 'about-1']);
  await settle(40);
  assert.equal(live(document), 'Reading (Quảng Nam) stacked into Reading (Hà Nội) as a tab.');
  assert.equal(document.activeElement, action(document, 'reading-1', 'stack'), 'focus stays on the button');
  const section = tile(document, 'reading-1');
  const list = section.querySelector('[role="tablist"]');
  assert.equal(list.hidden, false);
  const tabs = Array.from(list.querySelectorAll('[role="tab"]'));
  assert.deepEqual(
    tabs.map((one) => one.textContent),
    ['Reading (Hà Nội)', 'Reading (Quảng Nam)']
  );
  assert.deepEqual(
    tabs.map((one) => one.getAttribute('aria-selected')),
    ['false', 'true']
  );
  assert.deepEqual(
    tabs.map((one) => one.getAttribute('tabindex')),
    ['-1', null],
    'one tab stop: the selected tab'
  );
  const panels = Array.from(section.querySelectorAll('[role="tabpanel"]'));
  assert.deepEqual(
    panels.map((panel) => panel.hidden),
    [true, false]
  );
  assert.equal(panels[1].getAttribute('aria-labelledby'), tabs[1].id);
  assert.equal(tabs[1].getAttribute('aria-controls'), panels[1].id);
  assert.match(panels[0].textContent, /\S/, 'the hidden tab stays mounted (no reload when it is shown)');
  const hiddenReading = panels[0].firstChild;
  assert.equal(section.querySelector('select').value, 'quangnam', "the chip is the shown tab's");
  assert.equal(saved(storage).layouts.pronunciation.tiles[1].tabs[0].id, 'reading-2');
  // Arrows, Home and End move between tabs and show them; the panel keeps its widget.
  key(tabs[1], { key: 'ArrowLeft' });
  assert.equal(document.activeElement, tabs[0]);
  assert.deepEqual(
    Array.from(section.querySelectorAll('[role="tab"]'), (one) => one.getAttribute('aria-selected')),
    ['true', 'false']
  );
  assert.equal(section.querySelector('[role="tabpanel"]:not([hidden])').firstChild, hiddenReading);
  assert.equal(section.querySelector('select').value, 'hanoi');
  key(tabs[0], { key: 'End' });
  assert.equal(document.activeElement, tabs[1]);
  click(tabs[0]);
  assert.equal(saved(storage).layouts.pronunciation.tiles[1].active, undefined);
  // The chip changes the shown tab only; the Classic link follows the shown pane.
  // Unstack: the shown pane (Hà Nội, the tile's own) becomes a tile after it.
  click(action(document, 'reading-1', 'unstack'));
  assert.deepEqual(tileOrder(document), ['text-1', 'reading-1', 'reading-4', 'reading-3', 'about-1']);
  assert.equal(tile(document, 'reading-1').querySelector('select').value, 'quangnam');
  assert.equal(tile(document, 'reading-4').querySelector('select').value, 'hanoi');
  assert.equal(tile(document, 'reading-1').querySelector('[role="tablist"]').hidden, true);
  assert.equal(action(document, 'reading-1', 'unstack').disabled, true);
  assert.equal(action(document, 'about-1', 'stack').disabled, true, 'the last tile has nothing to stack');
});

// -- Text A / Text B

test('Text A / Text B: Compare reads two texts; each tile follows its own; a second Text tile is Text B; chips only with two texts', async () => {
  const w = bootWorkspace({ storage: memoryStorage() });
  const { document, window } = w;
  await settle(30);
  assert.equal(
    document.querySelectorAll('select[data-zd-ws-param="source"]:not([hidden])').length,
    0,
    'one text: no Text A / B chips'
  );
  click(document.querySelector('[data-zd-ws-preset="compare"]'));
  await settle(60);
  const fields = Array.from(document.querySelectorAll('.zd-ws-text'));
  assert.deepEqual(
    fields.map((field) => field.value),
    ['Chào bạn! Bạn có khoẻ không?', 'Cảm ơn bạn, tôi khoẻ.']
  );
  const reading = (id) => tile(document, id).querySelector('.pron').textContent;
  assert.match(reading('reading-1'), /chào/);
  assert.match(reading('reading-2'), /cảm/);
  assert.deepEqual(
    Array.from(
      document.querySelectorAll('select[data-zd-ws-param="source"]'),
      (chip) => `${chip.hidden}:${chip.value}`
    ),
    ['false:a', 'false:b', 'false:a', 'false:b']
  );
  fields[1].value = 'Tôi đi học.';
  fields[1].dispatchEvent(new window.Event('input'));
  await settle(150);
  assert.match(reading('reading-2'), /học/);
  assert.match(reading('reading-1'), /chào/, "Text A's tiles keep their text");
  // A tile switched to Text B reads Text B.
  const chip = tile(document, 'reading-1').querySelector('select[data-zd-ws-param="source"]');
  chip.value = 'b';
  chip.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.match(reading('reading-1'), /học/);
  assert.match(live(document) + (await settle(40), live(document)), /Reading \(Hà Nội, Text B\) shown/);
  // In a layout with one Text tile, Add → Text adds Text B, and the chips appear.
  click(document.querySelector('[data-zd-ws-preset="pronunciation"]'));
  click(document.getElementById('zd-ws-add'));
  click(document.querySelector('[data-zd-ws-add="text"]'));
  const added = Array.from(document.querySelectorAll('.zd-ws-tile[data-widget="text"]')).at(-1);
  assert.equal(added.querySelector('select[data-zd-ws-param="source"]').value, 'b');
  assert.equal(
    added.querySelector('.zd-ws-text').value,
    'Tôi đi học.',
    "the texts are the board's, kept across layouts"
  );
  assert.ok(document.querySelectorAll('select[data-zd-ws-param="source"]:not([hidden])').length >= 2);
});

// -- Named layouts in the Layout menu

test('named layouts: save the board under a name, refuse a taken one in the field, rename, delete on a second press', async () => {
  const storage = memoryStorage();
  const w = bootWorkspace({ storage });
  const { document, window } = w;
  const menu = document.getElementById('zd-ws-layout-menu');
  const command = (name) => menu.querySelector(`[data-zd-ws-command="${name}"]`);
  const form = document.getElementById('zd-ws-name-form');
  const input = document.getElementById('zd-ws-name-input');
  const submit = () => form.dispatchEvent(new window.Event('submit', { cancelable: true }));
  click(document.getElementById('zd-ws-layout'));
  assert.equal(command('rename').hidden, true, 'presets are reset, not renamed');
  assert.equal(command('delete').hidden, true);
  click(command('save-as'));
  assert.equal(form.hidden, false);
  assert.equal(document.activeElement, input);
  assert.equal(input.value, 'My layout');
  assert.equal(document.querySelector('label[for="zd-ws-name-input"]').textContent, 'Name of the new layout');
  input.value = 'homophones';
  submit();
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  assert.match(document.getElementById('zd-ws-name-error').textContent, /called “homophones” already/);
  assert.equal(input.getAttribute('aria-describedby'), 'zd-ws-name-error');
  input.value = 'Tones';
  submit();
  assert.equal(menu.hidden, true);
  const tabs = () =>
    Array.from(
      document.querySelectorAll('[data-zd-ws-preset]'),
      (button) => `${button.textContent}:${button.getAttribute('aria-pressed')}`
    );
  assert.deepEqual(tabs().slice(-2), ['Compare:false', 'Tones:true']);
  assert.equal(document.activeElement, document.querySelector('[data-zd-ws-preset="my-1"]'));
  assert.equal(saved(storage).current, 'my-1');
  assert.equal(saved(storage).layouts['my-1'].name, 'Tones');
  // Changes go to the named layout; the preset keeps its tiles.
  click(action(document, 'about-1', 'remove'));
  assert.equal(saved(storage).layouts['my-1'].tiles.length, 4);
  assert.equal(saved(storage).layouts.pronunciation.tiles.length, 5);
  // Rename.
  click(document.getElementById('zd-ws-layout'));
  assert.equal(command('reset').hidden, true);
  assert.equal(command('rename').textContent, 'Rename “Tones”…');
  click(command('rename'));
  assert.equal(input.value, 'Tones');
  input.value = 'Tones and stops';
  submit();
  assert.equal(document.querySelector('[data-zd-ws-preset="my-1"]').textContent, 'Tones and stops');
  // It is read back on the next visit, current.
  const again = bootWorkspace({ storage });
  assert.equal(again.document.querySelector('[data-zd-ws-preset="my-1"]').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(tileOrder(again.document), ['text-1', 'reading-1', 'reading-2', 'reading-3']);
  // Delete: the first press asks, the second deletes and opens the default layout.
  click(document.getElementById('zd-ws-layout'));
  click(command('delete'));
  assert.equal(command('delete').textContent, 'Press again to delete “Tones and stops”');
  assert.equal(saved(storage).current, 'my-1');
  click(command('delete'));
  assert.equal(saved(storage).current, 'pronunciation');
  assert.equal(document.querySelector('[data-zd-ws-preset="my-1"]'), null);
  assert.equal(document.activeElement, document.getElementById('zd-ws-layout'));
});

// -- Pointer drag

/** Lays the board out in jsdom: tile n of the DOM order at column n % 4, row n / 4, 200 px cells. */
function gridLayout(window) {
  window.scrolled = [];
  window.innerHeight = 800;
  window.scrollBy = (x, y) => window.scrolled.push(y);
  window.HTMLElement.prototype.getBoundingClientRect = function getBoundingClientRect() {
    if (!this.classList.contains('zd-ws-tile')) return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    const index = Array.from(this.parentElement ? this.parentElement.children : []).indexOf(this);
    const left = (index % 4) * 200;
    const top = Math.floor(index / 4) * 200;
    return { left, top, right: left + 190, bottom: top + 190, width: 190, height: 190, x: left, y: top };
  };
}

/** A pointer event (jsdom has no PointerEvent). */
function pointer(target, type, x, y, pointerId = 1) {
  const event = new target.ownerDocument.defaultView.MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: 0,
  });
  Object.defineProperty(event, 'pointerId', { value: pointerId });
  Object.defineProperty(event, 'pointerType', { value: 'mouse' });
  target.dispatchEvent(event);
  return event;
}

test("drag: in Arrange mode the grip drags a tile onto another's place; the others glide; release says where; Escape puts it back", async () => {
  const storage = memoryStorage();
  const w = bootWorkspace({ storage });
  const { document, window } = w;
  gridLayout(window);
  const grip = (id) => tile(document, id).querySelector('[data-zd-ws-grip]');
  // Outside Arrange mode the grip does nothing (and is not shown: css/workspace.styl).
  pointer(grip('about-1'), 'pointerdown', 10, 210);
  pointer(document.documentElement, 'pointermove', 300, 10);
  pointer(document.documentElement, 'pointerup', 300, 10);
  assert.deepEqual(tileOrder(document), ['text-1', 'reading-1', 'reading-2', 'reading-3', 'about-1']);
  click(document.getElementById('zd-ws-arrange'));
  w.animations.length = 0;
  // About (index 4, at 0,200) over Reading Hà Nội (index 1, at 200,0).
  pointer(grip('about-1'), 'pointerdown', 10, 210);
  pointer(document.documentElement, 'pointermove', 12, 211);
  assert.equal(tile(document, 'about-1').classList.contains('is-dragging'), false, 'a few pixels are not a drag');
  pointer(document.documentElement, 'pointermove', 250, 50);
  assert.deepEqual(tileOrder(document), ['text-1', 'about-1', 'reading-1', 'reading-2', 'reading-3']);
  assert.ok(tile(document, 'about-1').classList.contains('is-dragging'));
  assert.ok(document.getElementById('zd-ws-board').classList.contains('is-dragging-tile'));
  const glided = w.animations.map((animation) => animation.element.dataset.tileId);
  assert.ok(glided.includes('reading-1'), 'the others glide');
  assert.equal(glided.includes('about-1'), false, 'the dragged tile follows the pointer instead');
  assert.match(tile(document, 'about-1').style.transform, /^translate\(/);
  // Still over the same tile: no second move (no back-and-forth).
  pointer(document.documentElement, 'pointermove', 260, 60);
  assert.deepEqual(tileOrder(document), ['text-1', 'about-1', 'reading-1', 'reading-2', 'reading-3']);
  pointer(document.documentElement, 'pointermove', 650, 50);
  assert.deepEqual(tileOrder(document), ['text-1', 'reading-1', 'reading-2', 'about-1', 'reading-3']);
  assert.ok(window.scrolled.length && window.scrolled.every((dy) => dy < 0), 'near the top edge the page scrolls up');
  pointer(document.documentElement, 'pointerup', 650, 50);
  await settle(40);
  assert.equal(live(document), 'About moved to 4 of 5.');
  assert.equal(tile(document, 'about-1').style.transform, '');
  assert.equal(tile(document, 'about-1').classList.contains('is-dragging'), false);
  assert.deepEqual(
    saved(storage).layouts.pronunciation.tiles.map((one) => one.id),
    ['text-1', 'reading-1', 'reading-2', 'about-1', 'reading-3']
  );
  // Escape during a drag puts every tile back.
  pointer(grip('text-1'), 'pointerdown', 10, 10);
  pointer(document.documentElement, 'pointermove', 450, 50);
  assert.equal(tileOrder(document)[0], 'reading-1');
  key(document.body, { key: 'Escape' });
  await settle(40);
  assert.deepEqual(tileOrder(document), ['text-1', 'reading-1', 'reading-2', 'about-1', 'reading-3']);
  assert.equal(live(document), 'Text put back.');
  pointer(document.documentElement, 'pointermove', 650, 50);
  assert.equal(tileOrder(document)[0], 'text-1', 'the drag is over');
  // Keyboard moves stay.
  action(document, 'reading-3', 'earlier').focus();
  key(action(document, 'reading-3', 'earlier'), { key: 'ArrowLeft', altKey: true });
  assert.deepEqual(tileOrder(document), ['text-1', 'reading-1', 'reading-2', 'reading-3', 'about-1']);
});

test('drag: the drop target is the tile under the pointer, never the dragged one', () => {
  const w = bootWorkspace({ storage: memoryStorage(), start: false });
  const { dropTarget } = w.window.zdWorkspace.drag;
  const rects = [
    { left: 0, top: 0, right: 100, bottom: 100 },
    { left: 110, top: 0, right: 210, bottom: 100 },
  ];
  assert.equal(dropTarget(rects, { x: 150, y: 50 }, 0), 1);
  assert.equal(dropTarget(rects, { x: 50, y: 50 }, 0), -1, 'over itself');
  assert.equal(dropTarget(rects, { x: 105, y: 50 }, 0), -1, 'in the gap');
});

// -- The Find palette

test('Find palette: Ctrl+K or ⌘K opens a dialog over a list; marks do not matter; ↓ and Enter run; Escape puts focus back', async () => {
  const w = bootWorkspace({ storage: memoryStorage() });
  const { document, window } = w;
  const palette = document.getElementById('zd-ws-palette');
  const input = document.getElementById('zd-ws-palette-input');
  const field = document.querySelector('.zd-ws-text');
  field.focus();
  key(field, { key: 'k', ctrlKey: true });
  assert.equal(palette.hidden, false);
  assert.equal(document.activeElement, input);
  assert.equal(document.getElementById('zd-ws-find').getAttribute('aria-expanded'), 'true');
  const box = palette.querySelector('[role="dialog"]');
  assert.equal(box.getAttribute('aria-modal'), 'true');
  assert.equal(input.getAttribute('role'), 'combobox');
  assert.equal(input.getAttribute('aria-controls'), 'zd-ws-palette-list');
  const options = () => Array.from(document.querySelectorAll('#zd-ws-palette-list [role="option"]'));
  assert.ok(options().length > 10);
  assert.equal(input.getAttribute('aria-activedescendant'), options()[0].id);
  key(input, { key: 'Escape' });
  assert.equal(palette.hidden, true);
  assert.equal(document.activeElement, field, 'focus goes back where it was');
  // ⌘K, a query without marks, the arrows and Enter.
  key(document.body, { key: 'K', metaKey: true });
  input.value = 'homophones sai gon';
  input.dispatchEvent(new window.Event('input'));
  assert.deepEqual(
    options().map((option) => option.firstChild.textContent),
    ['Add Homophones · Sài Gòn']
  );
  input.value = 'add reading';
  input.dispatchEvent(new window.Event('input'));
  assert.deepEqual(
    options().map((option) => option.firstChild.textContent),
    ['Add Reading · Hà Nội', 'Add Reading · Quảng Nam', 'Add Reading · Sài Gòn']
  );
  key(input, { key: 'ArrowDown' });
  key(input, { key: 'ArrowDown' });
  assert.equal(options()[2].getAttribute('aria-selected'), 'true');
  assert.equal(input.getAttribute('aria-activedescendant'), options()[2].id);
  key(input, { key: 'ArrowDown' });
  assert.equal(options()[0].getAttribute('aria-selected'), 'true', 'the list wraps');
  key(input, { key: 'ArrowUp' });
  key(input, { key: 'Enter' });
  assert.equal(palette.hidden, true);
  assert.deepEqual(tileOrder(document), ['text-1', 'reading-1', 'reading-2', 'reading-3', 'about-1', 'reading-4']);
  assert.equal(tile(document, 'reading-4').querySelector('select').value, 'saigon');
  // Open a layout, go to a tab of a stack (shown and focused), a query with no match.
  click(action(document, 'reading-1', 'stack'));
  click(document.getElementById('zd-ws-find'));
  input.value = 'go to quang nam';
  input.dispatchEvent(new window.Event('input'));
  assert.deepEqual(
    options().map((option) => option.textContent),
    ['Go to Reading (Quảng Nam)Tab']
  );
  click(options()[0]);
  assert.equal(
    tile(document, 'reading-1').querySelector('[role="tab"][aria-selected="true"]').textContent,
    'Reading (Quảng Nam)'
  );
  assert.equal(document.activeElement, tile(document, 'reading-1'));
  click(document.getElementById('zd-ws-find'));
  input.value = 'zzzz';
  input.dispatchEvent(new window.Event('input'));
  assert.equal(options().length, 0);
  assert.equal(document.getElementById('zd-ws-palette-empty').hidden, false);
  input.value = 'open homophones';
  input.dispatchEvent(new window.Event('input'));
  key(input, { key: 'Enter' });
  assert.equal(document.querySelector('[data-zd-ws-preset="homophones"]').getAttribute('aria-pressed'), 'true');
  // No lookup command without a Dictionary tile.
  click(document.getElementById('zd-ws-find'));
  input.value = 'look up';
  input.dispatchEvent(new window.Event('input'));
  assert.equal(options().length, 0);
  key(input, { key: 'Escape' });
});

test('Find palette: ranking puts label starts first, then word starts, then the rest; at most 40 shown', () => {
  const w = bootWorkspace({ storage: memoryStorage(), start: false });
  const { filter, fold } = w.window.zdWorkspace.palette;
  assert.equal(fold('Đà Nẵng Sài Gòn'), 'da nang sai gon');
  const command = (label) => ({ id: label, label, hint: 'x', run() {} });
  const list = [command('Open Reading'), command('Add Reading'), command('Reading mode')];
  assert.deepEqual(
    Array.from(filter(list, 'read'), (one) => one.label),
    ['Reading mode', 'Open Reading', 'Add Reading']
  );
  assert.equal(
    filter(
      Array.from({ length: 60 }, (_, n) => command(`Item ${n}`)),
      ''
    ).length,
    40
  );
});

// -- Keyboard lookup

const readingWithDictionary = (collapsed = false) => {
  const reading = layout.presetLayout('reading', specs);
  if (collapsed) reading.tiles[1].collapsed = true;
  const db = fakeDatabase();
  const w = bootWorkspace({
    storage: boardOf('reading', { reading }),
    files: files(),
    dictionary: { openDatabase: () => db, digest: null },
  });
  w.channels = recordChannels(w.window);
  return w;
};

test('keyboard lookup: the word at the caret, its Look up button and Ctrl+Enter / ⌘+Enter; a collapsed Dictionary tile opens', async () => {
  const w = readingWithDictionary(true);
  const { document } = w;
  await settle(60);
  const field = document.querySelector('.zd-ws-text');
  assert.equal(field.getAttribute('aria-keyshortcuts'), 'Control+Enter Meta+Enter');
  assert.ok(
    document.getElementById('zd-ws-board').classList.contains('has-dictionary'),
    'the Look up button shows (css)'
  );
  // The tile is collapsed: the lookup opens it, then the entries show in it.
  loadFrame(tile(document, 'dictionary-1').querySelector('iframe'));
  field.focus();
  field.setSelectionRange(2, 2);
  key(field, { key: 'Enter', ctrlKey: true });
  await settle(60);
  assert.equal(tile(document, 'dictionary-1').classList.contains('is-collapsed'), false);
  const channel = w.channels.at(-1);
  const populate = channel.sent.filter((message) => message.type === 'populate').at(-1);
  assert.deepEqual(
    populate.results.map((entry) => entry.key),
    ['buổi sáng', 'buổi'],
    'the word and the words after it, longest first'
  );
  assert.equal(live(document), 'buổi sáng: 2 entries in the Dictionary tile.');
  assert.equal(document.activeElement, field, 'focus stays in the text');
  // The caret just after a word looks that word up; the button reads the same field.
  field.value = 'Xin chào bạn';
  field.dispatchEvent(new w.window.Event('input'));
  field.setSelectionRange(12, 12);
  click(tile(document, 'text-1').querySelector('.zd-ws-lookup'));
  await settle(60);
  assert.deepEqual(
    channel.sent
      .filter((message) => message.type === 'populate')
      .at(-1)
      .results.map((entry) => entry.key),
    ['bạn']
  );
  // On a space between words, or a word not in the dictionary.
  field.value = 'xyz  ';
  field.dispatchEvent(new w.window.Event('input'));
  field.setSelectionRange(5, 5);
  key(field, { key: 'Enter', metaKey: true });
  await settle(40);
  assert.equal(live(document), 'Put the caret on a Vietnamese word to look it up.');
  field.setSelectionRange(1, 1);
  key(field, { key: 'Enter', ctrlKey: true });
  // The lookup finishes asynchronously, then zdWsAnnounce starts its own timer.
  const expected = 'No entries for “xyz”.';
  const deadline = Date.now() + 2000;
  while (live(document) !== expected && Date.now() < deadline) await settle(20);
  assert.equal(live(document), expected);
});

test('keyboard lookup: from the palette, and a word the caret is in (pure); without a Dictionary tile it says how', async () => {
  const w = readingWithDictionary();
  const { document, window } = w;
  await settle(60);
  loadFrame(tile(document, 'dictionary-1').querySelector('iframe'));
  const field = document.querySelector('.zd-ws-text');
  field.focus();
  field.setSelectionRange(0, 0);
  key(field, { key: 'k', ctrlKey: true });
  const input = document.getElementById('zd-ws-palette-input');
  input.value = 'look up';
  input.dispatchEvent(new window.Event('input'));
  key(input, { key: 'Enter' });
  await settle(60);
  assert.equal(live(document), 'buổi sáng: 2 entries in the Dictionary tile.');
  // Plain objects from the page's realm, compared as JSON.
  const wordAt = (text, offset) =>
    JSON.parse(JSON.stringify(window.zdWorkspace.lookup.wordAt(text, offset, window.zdIsWordChar)));
  assert.deepEqual(wordAt('Chào bạn, khoẻ không?', 6), { word: 'bạn', context: 'bạn', begin: 5 });
  assert.deepEqual(
    wordAt('Chào bạn khoẻ không?', 8),
    { word: 'bạn', context: 'bạn khoẻ không', begin: 5 },
    'just after a word'
  );
  assert.equal(wordAt('Chào  bạn', 5), null);
  assert.equal(wordAt('', 0), null);
  assert.equal(wordAt('Cho\u0300 ba', 1).word, 'Chò', 'decomposed text is folded (NFC)');
  // A board without a Dictionary tile: Ctrl+Enter says what to add, and no button shows.
  const plain = bootWorkspace({ storage: memoryStorage() });
  const text = plain.document.querySelector('.zd-ws-text');
  assert.equal(plain.document.getElementById('zd-ws-board').classList.contains('has-dictionary'), false);
  key(text, { key: 'Enter', ctrlKey: true });
  await settle(40);
  assert.equal(live(plain.document), 'Add a Dictionary tile to look words up.');
});

test('tabs and pointing: a Dictionary in a hidden tab is not docked into; the Homophones tab beside it uses the floating popup', async () => {
  const storage = boardOf('homophones', {
    homophones: {
      tiles: [
        { id: 't', widget: 'text', w: 4, h: 1 },
        {
          id: 'h',
          widget: 'homophones',
          params: { dialect: 'hanoi' },
          w: 2,
          h: 3,
          tabs: [{ id: 'd', widget: 'dictionary', params: { dialect: 'saigon' } }],
        },
      ],
    },
  });
  const db = fakeDatabase();
  const w = bootWorkspace({ storage, files: files(), dictionary: { openDatabase: () => db, digest: null } });
  const channels = recordChannels(w.window);
  const { document, window } = w;
  const field = document.querySelector('.zd-ws-text');
  field.value = 'ba';
  field.dispatchEvent(new window.Event('input'));
  await settle(200);
  const docked = tile(document, 'h').querySelector('#zd-ws-pane-d iframe');
  assert.ok(docked, 'the Dictionary tab is mounted though hidden');
  assert.equal(document.getElementById('zd-ws-pane-d').hidden, true);
  loadFrame(docked);
  const homophone = tile(document, 'h').querySelector('p.homophone');
  homophone.textContent = 'bạn';
  const node = homophone.firstChild;
  window.getWordAndContext = () => ({ node, begin: 0, word: 'bạn', context: 'bạn' });
  document.elementFromPoint = () => homophone;
  window.Range.prototype.getClientRects = () => [{ left: 10, top: 10, right: 60, bottom: 30, width: 50, height: 20 }];
  w.board.dictionary.point({ x: 20, y: 20 });
  await settle(10);
  assert.ok(document.getElementById('zoopdog-popup'), 'the floating popup, not the hidden tab');
  assert.equal(
    channels[0].sent.filter((message) => message.type === 'populate').length,
    0,
    'nothing sent to the hidden frame'
  );
});

test('drag with reduced motion: tiles still move under the pointer, nothing glides', async () => {
  const w = bootWorkspace({ storage: memoryStorage(), reducedMotion: true });
  const { document, window } = w;
  gridLayout(window);
  click(document.getElementById('zd-ws-arrange'));
  w.animations.length = 0;
  pointer(tile(document, 'about-1').querySelector('[data-zd-ws-grip]'), 'pointerdown', 10, 210);
  pointer(document.documentElement, 'pointermove', 250, 300);
  pointer(document.documentElement, 'pointermove', 250, 50);
  pointer(document.documentElement, 'pointerup', 250, 50);
  assert.deepEqual(tileOrder(document), ['text-1', 'about-1', 'reading-1', 'reading-2', 'reading-3']);
  assert.equal(w.animations.length, 0);
});
