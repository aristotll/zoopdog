'use strict';

// The Workspace's Tones tile (docs/2026-12-20-style-ideas-research.md, D2, "How the pick ships", Part 2):
// registered in the `pron` group, listed in the Add tray and the Find palette, six tones x three dialects
// read from the engine's `tones` table, tones with one contour in a dialect outlined together, drawn with
// the board's other contours (one style read per draw, shown cells only, once per size), and dropped by
// the layout normaliser in a build that does not know it.

const assert = require('node:assert/strict');
const test = require('node:test');
const { bootWorkspace, memoryStorage, settle, tileOrder } = require('./support/workspace-dom');
const { documentWithCss, cascaded, elementContrast } = require('./support/css-cascade');
const { tones } = require('../zd-extension/js/zd-pron-data.js');
const widgets = require('../js/workspace/ws-widgets.js');
const layout = require('../js/workspace/ws-layout.js');
const atlas = require('../js/workspace/ws-tones.js');

const click = (element) =>
  element.dispatchEvent(new element.ownerDocument.defaultView.MouseEvent('click', { bubbles: true }));
const key = (element, init) =>
  element.dispatchEvent(
    new element.ownerDocument.defaultView.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  );
const DIALECTS = ['hanoi', 'quangnam', 'saigon'];
const NAMES = ['ngang', 'huyền', 'sắc', 'hỏi', 'ngã', 'nặng'];
const MARKS = ['‾', '\\', '/', '?', '~', '.'];

/** Lays the atlas cells out at 60 x 18 px (jsdom lays nothing out); other elements stay 0 wide. */
function layOutAtlas(window, width = 60) {
  for (const [name, value] of [
    ['offsetWidth', width],
    ['offsetHeight', 18],
  ]) {
    Object.defineProperty(window.HTMLElement.prototype, name, {
      configurable: true,
      get() {
        return this.closest && this.closest('.zd-ws-tones') ? value : 0;
      },
    });
  }
}

/** A board with a Tones tile added through the Add tray. */
async function boardWithTones() {
  const w = bootWorkspace({ storage: memoryStorage() });
  layOutAtlas(w.window);
  await settle(20);
  click(w.document.getElementById('zd-ws-add'));
  click(w.document.querySelector('[data-zd-ws-add="tones"]'));
  await settle(40);
  return w;
}

test("registry: Tones is a pron-group widget, its script is the group's last file, and the tray lists it", async () => {
  const widget = widgets.get('tones');
  assert.equal(widget.title, 'Tones');
  assert.equal(widget.group, 'pron');
  assert.equal(widget.classic, 'pronguide.html');
  assert.deepEqual(widget.size, { min: { w: 2, h: 1 }, default: { w: 2, h: 2 } });
  assert.equal(widgets.GROUPS.pron.at(-1), 'js/workspace/ws-tones.js');
  assert.ok(
    widgets.GROUPS.pron.indexOf('zd-extension/js/zd-pron-drawtones.js') < widgets.GROUPS.pron.length - 1,
    'after drawtones'
  );
  const w = await boardWithTones();
  assert.deepEqual(tileOrder(w.document), ['text-1', 'reading-1', 'reading-2', 'reading-3', 'about-1', 'tones-1']);
  assert.ok(w.document.querySelector('.zd-ws-tile[data-tile-id="tones-1"] .zd-ws-tones-table'));
  assert.deepEqual(w.network, []);
  assert.ok(
    w.requested.every((src) => widgets.GROUPS.pron.includes(src)),
    'nothing but the pron group is asked for'
  );
  // The Find palette offers it from the registry too.
  key(w.document.body, { key: 'k', ctrlKey: true });
  const input = w.document.getElementById('zd-ws-palette-input');
  input.value = 'tones';
  input.dispatchEvent(new w.window.Event('input'));
  const found = Array.from(
    w.document.querySelectorAll('#zd-ws-palette-list [role="option"]'),
    (option) => option.firstChild.textContent
  );
  assert.ok(found.includes('Add Tones') && found.includes('Go to Tones'), found.join(' | '));
});

test("the atlas: 18 cells whose tone values are the engine's, with the tone and dialect names as headers", async () => {
  const w = await boardWithTones();
  const table = w.document.querySelector('[data-tile-id="tones-1"] .zd-ws-tones-table');
  assert.deepEqual(
    Array.from(table.querySelectorAll('thead th[scope="col"] .zd-ws-tones-name'), (th) => th.textContent),
    NAMES
  );
  assert.deepEqual(
    Array.from(table.querySelectorAll('tbody th[scope="row"]'), (th) => th.textContent),
    ['Hà Nội', 'Quảng Nam', 'Sài Gòn']
  );
  assert.equal(table.querySelectorAll('td .zoopdog-word[tone]').length, 18);
  for (const dialect of DIALECTS) {
    const row = table.querySelector(`tbody tr[data-dialect="${dialect}"]`);
    assert.deepEqual(
      Array.from(row.querySelectorAll('.zoopdog-word'), (word) => word.getAttribute('tone')),
      MARKS.map((mark) => tones[mark][dialect]),
      dialect
    );
    // The letters under each contour, as the IPA line writes a tone (no glottal or short mark).
    assert.deepEqual(
      Array.from(row.querySelectorAll('.zd-ws-tones-letters'), (span) => span.textContent),
      MARKS.map((mark) => tones[mark][dialect].replace(/[ʔ_]/g, '').normalize()),
      dialect
    );
  }
  // The drawing is decoration: the canvas word is hidden from assistive tech, the letters are text.
  assert.ok(
    Array.from(table.querySelectorAll('.zoopdog-word')).every((word) => word.getAttribute('aria-hidden') === 'true')
  );
  assert.equal(
    table.querySelector('caption').textContent,
    'The six tones in each dialect, as pitch contours on five levels'
  );
});

test('tones with one contour in a dialect are outlined together and named (Quảng Nam and Sài Gòn hỏi / ngã)', async () => {
  const w = await boardWithTones();
  const merges = (dialect) =>
    Array.from(w.document.querySelectorAll(`tr[data-dialect="${dialect}"] td`), (td) => td.dataset.merge || '');
  assert.deepEqual(merges('hanoi'), ['', '', '', '', '', '']);
  assert.deepEqual(merges('quangnam'), ['', '', '', 'start', 'end', '']);
  assert.deepEqual(merges('saigon'), ['', '', '', 'start', 'end', '']);
  const hidden = (dialect, index) =>
    w.document.querySelectorAll(`tr[data-dialect="${dialect}"] td`)[index].querySelector('.zd-ws-visually-hidden');
  assert.equal(hidden('quangnam', 3).textContent, ', the same contour as ngã');
  assert.equal(hidden('saigon', 4).textContent, ', the same contour as hỏi');
  assert.equal(hidden('hanoi', 3), null);
  assert.equal(
    w.document.querySelector('.zd-ws-tones-note').textContent,
    'Outlined tones share one contour, so they sound alike: hỏi and ngã in Quảng Nam and Sài Gòn.'
  );
  // The grouping follows the data, not the names: a table with no shared contour has no outline.
  const rows = atlas.rows(
    { '‾': { x: '˧' }, '\\': { x: '˨˩' }, '/': { x: '˧˥' }, '?': { x: '˧˩˦' }, '~': { x: '˧˩˦' }, '.': { x: '˧˩˦' } },
    [{ id: 'x', label: 'X' }]
  );
  assert.deepEqual(
    rows[0].cells.map((cell) => cell.merge),
    [null, null, null, 'start', 'middle', 'end']
  );
  assert.equal(atlas.note(rows), 'Outlined tones share one contour, so they sound alike: hỏi, ngã and nặng in X.');
  assert.equal(
    atlas.note(
      atlas
        .rows({ '‾': { x: '˧' } }, [{ id: 'x', label: 'X' }])
        .map((row) => ({ ...row, cells: row.cells.slice(0, 1) }))
    ),
    'Each dialect keeps its six tones apart.'
  );
});

test("drawing: with the board's contours, one style read per draw, shown cells only, once per size", async () => {
  const w = await boardWithTones();
  const words = () => Array.from(w.document.querySelectorAll('.zd-ws-tones .zoopdog-word'));
  assert.ok(
    words().every((word) => word.querySelector('canvas.zd-tone-canvas')),
    "the board's draw drew every cell"
  );
  assert.ok(words().every((word) => word.dataset.zdWsDrawn === '60x18'));
  let reads = 0;
  const getComputedStyle = w.window.getComputedStyle.bind(w.window);
  w.window.getComputedStyle = (element, pseudo) => {
    reads += 1;
    return getComputedStyle(element, pseudo);
  };
  const board = w.document.getElementById('zd-ws-board');
  assert.equal(w.window.zdWorkspace.tones.draw(board), 0, 'nothing to redraw at the same size');
  assert.equal(reads, 0);
  layOutAtlas(w.window, 72);
  assert.equal(w.window.zdWorkspace.tones.draw(board), 18, 'a new size redraws');
  assert.equal(reads, 1, 'one style read for 18 cells');
  assert.ok(
    words().every((word) => word.querySelectorAll('canvas').length === 1),
    'the old canvas is replaced, not stacked'
  );
  // A hidden tile (0 wide) is not drawn until it shows.
  layOutAtlas(w.window, 0);
  reads = 0;
  assert.equal(w.window.zdWorkspace.tones.draw(board), 0);
  assert.equal(reads, 0);
  // A window resize redraws on the next frame.
  layOutAtlas(w.window, 80);
  w.window.dispatchEvent(new w.window.Event('resize'));
  await settle(40);
  assert.ok(words().every((word) => word.dataset.zdWsDrawn === '80x18'));
});

test('removing the tile drops its resize listener and its markup', async () => {
  const w = await boardWithTones();
  const tile = w.document.querySelector('[data-tile-id="tones-1"]');
  click(tile.querySelector('[data-zd-ws-action="remove"]'));
  await settle(20);
  assert.equal(w.document.querySelector('.zd-ws-tones'), null);
  layOutAtlas(w.window, 90);
  w.window.dispatchEvent(new w.window.Event('resize'));
  await settle(40);
  assert.deepEqual(tileOrder(w.document), ['text-1', 'reading-1', 'reading-2', 'reading-3', 'about-1']);
});

test('a saved board with a Tones tile: kept here; a build without the widget drops it and says so on import', async () => {
  const saved = {
    v: 2,
    current: 'pronunciation',
    layouts: {
      pronunciation: {
        tiles: [
          { id: 'text-1', widget: 'text', w: 2, h: 1 },
          { id: 'tones-1', widget: 'tones', w: 2, h: 2 },
        ],
      },
    },
  };
  const specs = widgets.specs();
  const kept = layout.read(memoryStorage({ zoopdogWorkspace: JSON.stringify(saved) }), specs);
  assert.equal(kept.status, 'ok');
  assert.deepEqual(
    kept.workspace.layouts.pronunciation.tiles.map((tile) => tile.widget),
    ['text', 'tones']
  );
  const older = { ...specs };
  delete older.tones;
  const dropped = layout.read(memoryStorage({ zoopdogWorkspace: JSON.stringify(saved) }), older);
  assert.equal(dropped.status, 'repaired');
  assert.deepEqual(
    dropped.workspace.layouts.pronunciation.tiles.map((tile) => tile.widget),
    ['text']
  );
  const imported = layout.importText(layout.exportText(kept.workspace), older);
  assert.equal(imported.ok, true);
  assert.equal(imported.repaired, true, 'the import notice says tiles were left out');
  // And this build boots the saved board with the atlas in it.
  const w = bootWorkspace({ storage: memoryStorage({ zoopdogWorkspace: JSON.stringify(saved) }) });
  await settle(30);
  assert.deepEqual(tileOrder(w.document), ['text-1', 'tones-1']);
  assert.equal(w.document.querySelectorAll('.zd-ws-tones .zoopdog-word').length, 18);
});

test('the atlas look: dialect tints on the row names, outlines and text readable, letters in the Vietnamese face', async () => {
  const w = await boardWithTones();
  const window = documentWithCss(w.document.querySelector('[data-tile-id="tones-1"]').outerHTML, [
    'zd-extension/css/zd-pron.css',
    'css/workspace.css',
  ]);
  const $ = (selector) => window.document.querySelector(selector);
  for (const dialect of DIALECTS) {
    const name = $(`tr[data-dialect="${dialect}"] .zd-ws-tones-dialect-name`);
    assert.ok(elementContrast(window, name) >= 4.5, dialect);
  }
  assert.ok(elementContrast(window, $('.zd-ws-tones-letters')) >= 4.5, 'letters');
  assert.ok(elementContrast(window, $('.zd-ws-tones-note')) >= 4.5, 'note');
  assert.ok(elementContrast(window, $('.zd-ws-tones-example')) >= 4.5, 'example syllable');
  const start = $('tr[data-dialect="quangnam"] td[data-merge="start"]');
  assert.match(cascaded(window, start, 'border-left'), /#4b556a/i, 'the outline is $ws-muted, 7.5:1 on white');
  assert.match(cascaded(window, start, 'background'), /#f7f8fc/i);
  assert.match(cascaded(window, $('.zd-ws-tones-letters'), 'font'), /Charis SIL/);
  assert.equal(cascaded(window, $('.zd-ws-tones .zoopdog-word'), 'max-width'), '64px');
  assert.equal(cascaded(window, $('.zd-ws-tones-scroll'), 'overflow-x'), 'auto', 'a narrow tile scrolls the table');
  // No motion, no transform on the tile's contours.
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'css/workspace.css'), 'utf8');
  for (const rule of css.match(/[^{}]*\.zd-ws-tones[^{}]*\{[^}]*\}/g))
    assert.doesNotMatch(rule, /animation|transition|transform/, rule);
});
