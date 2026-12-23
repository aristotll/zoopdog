'use strict';

// The Workspace's layout model and widget registry (docs/2026-12-19-free-layout-shell-plan.md, Phase 1):
// presets, the saved-layout schema (save, load, migrate, fall back on anything invalid), export and
// import of a layout file, the move / resize / add / remove reducers, and the registry's rules.

const assert = require('node:assert/strict');
const test = require('node:test');
const layout = require('../js/workspace/ws-layout.js');
const widgets = require('../js/workspace/ws-widgets.js');
const { memoryStorage } = require('./support/workspace-dom');

const specs = widgets.specs();
const fresh = () => layout.defaultWorkspace(specs);
const current = (workspace) => workspace.layouts[workspace.current];

test('presets: Reading (Phase 2), Pronunciation (Text and the three dialect readings), Homophones and Compare (Phase 3), each a valid layout', () => {
  assert.deepEqual(
    layout.PRESETS.map((preset) => preset.id),
    ['reading', 'pronunciation', 'homophones', 'compare']
  );
  const workspace = fresh();
  assert.equal(workspace.v, 2);
  assert.equal(workspace.current, 'pronunciation');
  const summary = (id) =>
    workspace.layouts[id].tiles.map(
      (tile) =>
        `${tile.widget}${Object.values(tile.params)
          .map((value) => ':' + value)
          .join('')}`
    );
  // Reading: the text, the dictionary to point at, a Sài Gòn reading and the vowels of the guide (plan, Phase 2).
  assert.deepEqual(summary('reading'), ['text', 'dictionary:saigon', 'reading:saigon', 'guide:vowels', 'about']);
  assert.deepEqual(summary('pronunciation'), ['text', 'reading:hanoi', 'reading:quangnam', 'reading:saigon', 'about']);
  assert.deepEqual(summary('homophones'), ['text', 'homophones:hanoi', 'homophones:saigon', 'about']);
  // Compare: Text A and Text B side by side, each over its Hà Nội reading (Text A is left out of the params).
  assert.deepEqual(summary('compare'), ['text', 'text:b', 'reading:hanoi', 'reading:hanoi:b', 'about']);
  assert.ok(layout.preset('compare').sampleB);
  for (const preset of layout.PRESETS) {
    const ids = workspace.layouts[preset.id].tiles.map((tile) => tile.id);
    assert.equal(new Set(ids).size, ids.length, 'tile ids are unique');
    assert.ok(preset.sample && preset.classic.endsWith('.html'));
  }
});

test('the registry has the Phase 1 and 2 widgets and Tones, refuses malformed or duplicate ones and names the script groups', () => {
  assert.deepEqual(
    widgets.list().map((widget) => widget.id),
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
  assert.deepEqual(
    widgets.list().map((widget) => widget.group),
    [null, 'pron', 'pron', 'pron', 'dictionary', 'pron', 'pron', 'pron', 'dictionary', null]
  );
  assert.throws(
    () => widgets.register({ id: 'reading', title: 'Again', group: null, mount() {} }),
    /registered already/
  );
  assert.throws(() => widgets.register({ id: 'Bad id', title: 'x', group: null, mount() {} }), /id/);
  assert.throws(() => widgets.register({ id: 'nomount', title: 'x', group: null }), /mount/);
  assert.throws(() => widgets.register({ id: 'nogroup', title: 'x', group: 'sounds', mount() {} }), /script group/);
  assert.throws(
    () =>
      widgets.register({
        id: 'baddefault',
        title: 'x',
        group: null,
        mount() {},
        params: { a: { values: ['x'], default: 'y' } },
      }),
    /default/
  );
  // A Phase 1 board loads one group, and a board of Text and About none.
  assert.deepEqual(widgets.groupsFor(current(fresh())), ['pron']);
  assert.deepEqual(widgets.groupsFor({ tiles: [{ widget: 'text' }, { widget: 'about' }] }), []);
  // The Reading preset needs both: the dictionary for its Dictionary tile, the engines for the rest.
  assert.deepEqual(widgets.groupsFor(fresh().layouts.reading).sort(), ['dictionary', 'pron']);
  // The pronunciation group is the generators' scripts in load order (realwords before the core).
  const pron = widgets.GROUPS.pron;
  assert.ok(pron.indexOf('zd-extension/js/realwords.js') < pron.indexOf('zd-extension/js/zd-pron-core.js'));
  assert.ok(pron.indexOf('zd-extension/js/zd-pron-core.js') < pron.indexOf('zd-extension/js/zd-pron-functions.js'));
});

test('the script loader loads a group once, in order, and tries again after a failure', async () => {
  const calls = [];
  let fail = true;
  const loader = widgets.createLoader((src) => {
    calls.push(src);
    return fail && src.endsWith('zd-pron-core.js') ? Promise.reject(new Error('offline')) : Promise.resolve();
  });
  await assert.rejects(loader.load('pron'));
  assert.equal(loader.loaded('pron'), false);
  assert.deepEqual(
    calls,
    widgets.GROUPS.pron.slice(0, widgets.GROUPS.pron.indexOf('zd-extension/js/zd-pron-core.js') + 1)
  );
  fail = false;
  calls.length = 0;
  await Promise.all([loader.load('pron'), loader.load('pron')]);
  assert.deepEqual(calls, [...widgets.GROUPS.pron], 'a retry loads the whole group again, once for two callers');
  assert.equal(loader.loaded('pron'), true);
  await loader.load('pron');
  assert.equal(calls.length, widgets.GROUPS.pron.length, 'a loaded group is not loaded again');
  await assert.rejects(loader.load('nope'), /Unknown/);
});

test('save and load: a saved workspace reads back the same; nothing saved gives the presets', () => {
  const storage = memoryStorage();
  assert.equal(layout.read(storage, specs).status, 'empty');
  let workspace = fresh();
  workspace = layout.withLayout(workspace, layout.moveTile(current(workspace), 'reading-3', -2));
  workspace = { ...workspace, current: 'homophones' };
  assert.equal(layout.write(storage, workspace), true);
  assert.ok(storage.map.has('zoopdogWorkspace'));
  const read = layout.read(storage, specs);
  assert.equal(read.status, 'ok');
  assert.deepEqual(read.workspace, workspace);
  assert.equal(layout.clear(storage), true);
  assert.equal(layout.read(storage, specs).status, 'empty');
});

test('invalid saved values fall back to the presets, never throw', () => {
  const presets = fresh();
  const cases = [
    ['not json', '{"v":1,'],
    ['null', 'null'],
    ['an array', '[1,2]'],
    ['a number', '42'],
    ['a newer version', JSON.stringify({ ...presets, v: 3 })],
    ['no version', JSON.stringify({ layouts: presets.layouts })],
    ['layouts not an object', JSON.stringify({ v: 1, current: 'pronunciation', layouts: [] })],
    [
      'only unknown widgets',
      JSON.stringify({ v: 1, current: 'pronunciation', layouts: { pronunciation: { tiles: [{ widget: 'evil' }] } } }),
    ],
  ];
  for (const [name, text] of cases) {
    const read = layout.read(memoryStorage({ zoopdogWorkspace: text }), specs);
    assert.equal(read.status, 'invalid', name);
    assert.deepEqual(read.workspace, presets, name);
  }
  for (const storage of [null, undefined, memoryStorage({}, { throws: true })]) {
    const read = layout.read(storage, specs);
    assert.equal(read.status, 'unavailable');
    assert.deepEqual(read.workspace, presets);
    assert.equal(layout.write(storage, presets), false);
    assert.equal(layout.clear(storage), false);
  }
});

test('a partly broken layout is repaired: bad tiles dropped, sizes clamped, settings defaulted, ids made unique', () => {
  const value = {
    v: 1,
    current: 'nowhere',
    layouts: {
      pronunciation: {
        tiles: [
          { id: 'a', widget: 'reading', params: { dialect: 'saigon', extra: 'x' }, w: 9, h: 0 },
          { id: 'a', widget: 'reading', params: { dialect: 'tokyo' }, w: 2.4, h: 'tall' },
          { id: '<img>', widget: 'text', w: 1, h: 1, collapsed: true },
          { widget: 'nope', w: 1, h: 1 },
          null,
          'text',
        ],
      },
      homophones: 'broken',
      ['__proto__']: { tiles: [{ widget: 'text' }] },
    },
  };
  const { workspace, status } = layout.normalizeWorkspace(JSON.parse(JSON.stringify(value)), specs);
  assert.equal(status, 'repaired');
  assert.equal(workspace.current, 'pronunciation');
  assert.deepEqual(workspace.layouts.pronunciation.tiles, [
    { id: 'a', widget: 'reading', params: { dialect: 'saigon' }, w: 4, h: 1 },
    { id: 'reading-1', widget: 'reading', params: { dialect: 'hanoi' }, w: 2, h: 2 },
    { id: 'text-1', widget: 'text', params: {}, w: 1, h: 1, collapsed: true },
  ]);
  assert.deepEqual(workspace.layouts.homophones, fresh().layouts.homophones, 'a broken layout keeps its preset');
  assert.deepEqual(Object.keys(workspace.layouts), ['reading', 'pronunciation', 'homophones', 'compare']);
  assert.equal({}.tiles, undefined, 'no prototype pollution');
  // At most 24 tiles.
  const many = {
    v: 1,
    current: 'pronunciation',
    layouts: { pronunciation: { tiles: Array.from({ length: 40 }, () => ({ widget: 'text' })) } },
  };
  assert.equal(layout.normalizeWorkspace(many, specs).workspace.layouts.pronunciation.tiles.length, layout.MAX_TILES);
});

test('migrations run step by step up to the current version; a missing or throwing step falls back', () => {
  const migrations = {
    0: (value) => ({ v: 1, current: value.preset, layouts: { [value.preset]: { tiles: value.tiles } } }),
    1: (value) => ({ ...value, v: 2, note: 'two' }),
  };
  const old = { v: 0, preset: 'homophones', tiles: [{ widget: 'text', w: 4, h: 1 }] };
  assert.deepEqual(layout.migrate(old, migrations, 1), {
    v: 1,
    current: 'homophones',
    layouts: { homophones: { tiles: [{ widget: 'text', w: 4, h: 1 }] } },
  });
  assert.equal(layout.migrate(old, migrations, 2).note, 'two');
  assert.equal(layout.migrate({ v: 3 }, migrations, 2), null, 'no downgrade');
  assert.equal(layout.migrate({ v: 0 }, {}, 1), null, 'a missing step');
  assert.equal(
    layout.migrate(
      { v: 0 },
      {
        0: () => {
          throw new Error('bad');
        },
      },
      1
    ),
    null,
    'a throwing step'
  );
  assert.equal(layout.migrate({ v: 0 }, { 0: () => 'text' }, 1), null, 'a step that answers no object');
  assert.equal(layout.migrate({ v: 1.5 }, migrations, 2), null);
  // Through the normaliser: a v0 value is migrated and kept.
  const { workspace, status } = layout.normalizeWorkspace(old, specs, migrations);
  assert.equal(status, 'ok');
  assert.equal(workspace.current, 'homophones');
  assert.deepEqual(
    workspace.layouts.homophones.tiles.map((tile) => tile.widget),
    ['text']
  );
  assert.deepEqual(workspace.layouts.pronunciation, fresh().layouts.pronunciation);
});

test('export and import: the file round-trips; hostile or foreign files are refused with a reason', () => {
  let workspace = fresh();
  workspace = layout.withLayout(workspace, layout.removeTile(current(workspace), 'about-1'));
  const text = layout.exportText(workspace);
  assert.equal(JSON.parse(text).kind, 'zoopdog-workspace');
  const back = layout.importText(text, specs);
  assert.equal(back.ok, true);
  assert.deepEqual(back.workspace, workspace);
  assert.equal(back.repaired, false);
  const refused = [
    ['', /empty/],
    [42, /empty/],
    ['x'.repeat(layout.MAX_FILE_BYTES + 1), /too large/],
    ['{oops', /not JSON/],
    ['[]', /not a Zoopdog/],
    [JSON.stringify(workspace), /not a Zoopdog/],
    [
      JSON.stringify({
        kind: 'zoopdog-workspace',
        v: 1,
        current: 'pronunciation',
        layouts: { pronunciation: { tiles: [{ widget: 'script' }] } },
      }),
      /no layout/,
    ],
    [JSON.stringify({ kind: 'zoopdog-workspace', v: 99, layouts: {} }), /no layout/],
    ['{"kind":"zoopdog-workspace","__proto__":{"polluted":true},"v":1,"layouts":{}}', /no layout/],
  ];
  for (const [input, reason] of refused) {
    const result = layout.importText(input, specs);
    assert.equal(result.ok, false, String(input).slice(0, 40));
    assert.match(result.reason, reason);
  }
  assert.equal({}.polluted, undefined);
  const partial = layout.importText(
    JSON.stringify({
      kind: 'zoopdog-workspace',
      v: 1,
      current: 'homophones',
      layouts: { homophones: { tiles: [{ widget: 'text' }, { widget: 'future-widget' }] } },
    }),
    specs
  );
  assert.equal(partial.ok, true);
  assert.equal(partial.repaired, true);
  assert.deepEqual(
    partial.workspace.layouts.homophones.tiles.map((tile) => tile.widget),
    ['text']
  );
});

test('reducers: move, resize within limits, add, remove, settings and collapse; unchanged at a limit', () => {
  const start = current(fresh());
  const ids = (value) => value.tiles.map((tile) => tile.id);
  assert.deepEqual(ids(layout.moveTile(start, 'reading-2', 1)), [
    'text-1',
    'reading-1',
    'reading-3',
    'reading-2',
    'about-1',
  ]);
  assert.deepEqual(ids(layout.moveTile(start, 'reading-2', -9)), [
    'reading-2',
    'text-1',
    'reading-1',
    'reading-3',
    'about-1',
  ]);
  assert.equal(layout.moveTile(start, 'text-1', -1), start, 'the first tile cannot move earlier');
  assert.equal(layout.moveTile(start, 'missing', 1), start);
  const wider = layout.resizeTile(start, 'reading-1', 1, 1, specs);
  assert.deepEqual(wider.tiles[1], { ...start.tiles[1], w: 3, h: 3 });
  assert.equal(layout.resizeTile(wider, 'reading-1', 0, 1, specs), wider, 'three rows is the most');
  assert.equal(layout.resizeTile(start, 'about-1', 1, 0, specs), start, 'four columns is the most');
  const narrow = layout.resizeTile(layout.resizeTile(start, 'text-1', -1, -1, specs), 'text-1', -1, -1, specs);
  assert.equal(narrow.tiles[0].w, 1);
  assert.equal(narrow.tiles[0].h, 1);
  const added = layout.addTile(start, 'reading', specs, { params: { dialect: 'saigon' } });
  assert.equal(added.id, 'reading-4');
  assert.deepEqual(added.layout.tiles.at(-1), {
    id: 'reading-4',
    widget: 'reading',
    params: { dialect: 'saigon' },
    w: 2,
    h: 2,
  });
  assert.deepEqual(ids(layout.addTile(start, 'text', specs, { afterId: 'text-1' }).layout).slice(0, 2), [
    'text-1',
    'text-2',
  ]);
  assert.deepEqual(layout.addTile(start, 'unknown', specs), { layout: start, id: null });
  let full = { tiles: [] };
  for (let i = 0; i < layout.MAX_TILES; i += 1) full = layout.addTile(full, 'about', specs).layout;
  assert.equal(layout.addTile(full, 'about', specs).id, null, 'a full board takes no more');
  assert.deepEqual(ids(layout.removeTile(start, 'reading-1')), ['text-1', 'reading-2', 'reading-3', 'about-1']);
  assert.equal(layout.removeTile(start, 'missing'), start);
  assert.equal(layout.setParam(start, 'reading-1', 'dialect', 'quangnam', specs).tiles[1].params.dialect, 'quangnam');
  assert.equal(layout.setParam(start, 'reading-1', 'dialect', 'tokyo', specs), start, 'an unlisted value is ignored');
  assert.equal(layout.setParam(start, 'text-1', 'dialect', 'hanoi', specs), start, 'Text has no dialect');
  const collapsed = layout.setCollapsed(start, 'about-1', true);
  assert.equal(collapsed.tiles[4].collapsed, true);
  assert.equal('collapsed' in layout.setCollapsed(collapsed, 'about-1', false).tiles[4], false);
  assert.equal(layout.setCollapsed(start, 'about-1', false), start);
  assert.deepEqual(start, current(fresh()), 'reducers never change their input');
});
