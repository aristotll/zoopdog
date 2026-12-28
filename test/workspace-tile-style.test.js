'use strict';

// The Workspace's Tile style menu (js/workspace/ws-skin.js; docs/2026-12-20-style-ideas-research.md, "2026-12-23
// round", W1-W4): a select in the Layout menu, Board first and the default; a style only sets data-zd-ws-skin on
// <html> and css/workspace.styl draws the same tiles under it. Kept in this browser apart from the layouts;
// ?reset clears it; nothing is fetched, moved, hidden or rebuilt.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { bootWorkspace, memoryStorage, settle, tileOrder, withoutDrawing, root } = require('./support/workspace-dom');
const { JSDOM } = require('jsdom');
const { contrastRatio, parseColor } = require('./support/css-cascade');

const KEY = 'zoopdogWorkspaceTileStyle';
const STYLES = ['board', 'window', 'sticky', 'cork', 'folder', 'pixel', 'dashboard', 'callout', 'luna', 'site-look'];
const CSS = fs.readFileSync(path.join(root, 'css/workspace.css'), 'utf8');
const STYL = fs.readFileSync(path.join(root, 'css/workspace.styl'), 'utf8');

/** Every rule of workspace.css whose selector names `style`. */
function rulesOf(style) {
  const { document } = new JSDOM(`<style>${CSS}</style>`).window;
  const rules = [];
  const visit = (list) => {
    for (const rule of Array.from(list)) {
      if (rule.selectorText) rules.push(rule);
      else if (rule.cssRules) visit(rule.cssRules);
    }
  };
  visit(document.styleSheets[0].cssRules);
  return rules.filter((rule) => rule.selectorText.includes(`[data-zd-ws-skin="${style}"]`));
}

const menu = (document) => document.getElementById('zd-ws-tile-style');
const choose = (document, id) => {
  const select = menu(document);
  select.value = id;
  select.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
};

test('tile style: a labelled select in the Layout menu before Reset, Board first and chosen by default', () => {
  const { document } = bootWorkspace({ storage: memoryStorage() });
  const select = menu(document);
  assert.ok(select);
  assert.equal(select.closest('label').textContent.trim().startsWith('Tile style'), true);
  assert.equal(select.closest('#zd-ws-layout-menu').id, 'zd-ws-layout-menu');
  assert.equal(select.closest('label').nextElementSibling.dataset.zdWsCommand, 'reset');
  assert.deepEqual(
    Array.from(select.options, (option) => option.value),
    STYLES
  );
  assert.equal(select.value, 'board');
  assert.equal(document.documentElement.hasAttribute('data-zd-ws-skin'), false);
});

test('tile style: a pick paints <html>, is kept apart from the layouts, and Board is one step back', async () => {
  const storage = memoryStorage();
  const w = bootWorkspace({ storage });
  await settle(20);
  const { document } = w;
  const order = tileOrder(document);
  const board = document.getElementById('zd-ws-board');
  const before = withoutDrawing(board);
  const layouts = JSON.stringify([...storage.map].filter(([key]) => key !== KEY));
  for (const id of STYLES.slice(1)) {
    choose(document, id);
    assert.equal(document.documentElement.getAttribute('data-zd-ws-skin'), id);
    assert.equal(storage.getItem(KEY), id);
    await settle(40);
    assert.match(document.getElementById('zd-ws-live').textContent, /tile style\./);
    // The same tiles, in the same order, with the same content: only the drawing changes.
    assert.deepEqual(tileOrder(document), order);
    assert.equal(withoutDrawing(board), before);
  }
  assert.equal(JSON.stringify([...storage.map].filter(([key]) => key !== KEY)), layouts, 'layouts untouched');
  choose(document, 'board');
  assert.equal(document.documentElement.hasAttribute('data-zd-ws-skin'), false);
  assert.equal(storage.getItem(KEY), null);
  assert.deepEqual(w.network, []);
});

test('tile style: the stored style returns on the next visit; unknown values, blocked storage and ?reset give Board', () => {
  const kept = memoryStorage({ [KEY]: 'window' });
  const again = bootWorkspace({ storage: kept });
  assert.equal(again.document.documentElement.getAttribute('data-zd-ws-skin'), 'window');
  assert.equal(menu(again.document).value, 'window');
  const odd = bootWorkspace({ storage: memoryStorage({ [KEY]: 'neon' }) });
  assert.equal(odd.document.documentElement.hasAttribute('data-zd-ws-skin'), false);
  assert.equal(menu(odd.document).value, 'board');
  const blocked = bootWorkspace({ storage: memoryStorage({}, { throws: true }) });
  assert.equal(menu(blocked.document).value, 'board');
  choose(blocked.document, 'window');
  assert.equal(blocked.document.documentElement.getAttribute('data-zd-ws-skin'), 'window', 'works for the visit');
  const reset = bootWorkspace({ storage: kept, url: 'https://zoopdog.test/workspace.html?reset' });
  assert.equal(reset.document.documentElement.hasAttribute('data-zd-ws-skin'), false);
  assert.equal(kept.getItem(KEY), null);
});

test('tile styles never turn, scale, reorder or hide a tile, and add no motion', () => {
  for (const id of STYLES.slice(1)) {
    const rules = rulesOf(id);
    assert.ok(rules.length >= 4, `${id} draws the tiles`);
    for (const rule of rules) {
      const text = rule.style.cssText;
      assert.doesNotMatch(
        text,
        /rotate|scale|skew|(?:^|[;\s])order\s*:|display:\s*none|visibility|transition|animation/,
        rule.selectorText
      );
      assert.doesNotMatch(rule.selectorText, /:hover/);
    }
  }
});

test('window: an ink outline with a hard offset shadow, a pinstriped title bar, the title and tools on white', () => {
  const rules = rulesOf('window');
  const find = (end) => rules.find((rule) => rule.selectorText.split(',').some((part) => part.trim().endsWith(end)));
  assert.equal(find('.zd-ws-tile').style.getPropertyValue('border'), '2px solid #141b2d');
  assert.equal(find('.zd-ws-tile').style.getPropertyValue('box-shadow'), '3px 3px 0 #141b2d');
  assert.match(
    find('.zd-ws-tile-head').style.getPropertyValue('background-image'),
    /^repeating-linear-gradient\(180deg/
  );
  for (const part of ['.zd-ws-tile-title', '.zd-ws-tile-tools'])
    assert.equal(find(part).style.getPropertyValue('background'), '#fff');
  const ink = parseColor(STYL.match(/^\$ws-window-ink = (#[0-9A-Fa-f]{6})/m)[1]);
  assert.ok(contrastRatio(ink, parseColor('#FFFFFF')) >= 4.5);
});

test('sticky wall: a whiteboard page, notes in four colours by position, a lifted corner; ink reads on every note', () => {
  const rules = rulesOf('sticky');
  const find = (end) => rules.find((rule) => rule.selectorText.trim().endsWith(end));
  const colour = (name) => parseColor(STYL.match(new RegExp(`^\\$${name} = (#[0-9A-Fa-f]{6})`, 'm'))[1]);
  assert.equal(find('.zd-ws-tile').style.getPropertyValue('border-radius'), '2px 2px 18px 2px');
  assert.equal(find('.zd-ws-tile:nth-child(4n+2)').style.getPropertyValue('background'), '#ffe1ec');
  assert.equal(find('.zd-ws-tile:nth-child(4n+4)').style.getPropertyValue('background'), '#ddebff');
  for (const note of ['ws-note-1', 'ws-note-2', 'ws-note-3', 'ws-note-4']) {
    assert.ok(contrastRatio(colour('ws-ink'), colour(note)) >= 4.5, `ink on ${note}`);
    assert.ok(contrastRatio(colour('ws-muted'), colour(note)) >= 4.5, `muted on ${note}`);
  }
  assert.ok(contrastRatio(colour('ws-muted'), colour('ws-wall')) >= 4.5, 'the empty-board text on the wall');
});

test('cork board: only the board is cork (speckled gradients), tiles are white cards with a push pin above the head', () => {
  const rules = rulesOf('cork');
  const find = (end) => rules.find((rule) => rule.selectorText.trim().endsWith(end));
  const board = find('.zd-ws-board:not(.is-arranging)');
  assert.equal(board.style.getPropertyValue('background-color'), '#c39661');
  assert.match(
    board.style.getPropertyValue('background-image'),
    /^radial-gradient\(circle, #a57a45 1px, transparent 1.5px\), radial-gradient/
  );
  const pin = find('.zd-ws-tile::before');
  assert.equal(pin.style.getPropertyValue('content'), '""');
  assert.equal(pin.style.getPropertyValue('position'), 'absolute');
  assert.equal(pin.style.getPropertyValue('border-radius'), '50%');
  assert.equal(find('.zd-ws-tile').style.getPropertyValue('position'), 'relative');
  // The pin sits in the head's extra top padding (4 px + 12 px < 18 px), above the title and tools.
  assert.equal(find('.zd-ws-tile-head').style.getPropertyValue('padding-top'), '18px');
  // The page around the board, the bar and the hints keep the Workspace's own colours.
  assert.ok(!rules.some((rule) => /^html\[data-zd-ws-skin="cork"\]$/.test(rule.selectorText.trim())));
});

test('folder: the head is a manila tab on the top-left edge, the tile below it the folder face; ink reads on both', () => {
  const rules = rulesOf('folder');
  const find = (end) => rules.find((rule) => rule.selectorText.trim().endsWith(end));
  const head = find('.zd-ws-tile-head');
  assert.equal(head.style.getPropertyValue('align-self'), 'flex-start');
  assert.equal(head.style.getPropertyValue('border-radius'), '12px 12px 0 0');
  assert.equal(head.style.getPropertyValue('background'), '#ebcd8f');
  // The face is everything under the head; the tile itself is transparent, so the page shows beside the tab.
  assert.equal(find('.zd-ws-tile').style.getPropertyValue('background'), 'transparent');
  assert.equal(find('.zd-ws-tile-head ~ *').style.getPropertyValue('background'), '#f6e3b8');
  assert.equal(find('.zd-ws-tile').style.getPropertyValue('border-radius'), '0 12px 12px 12px');
  const colour = (name) => parseColor(STYL.match(new RegExp(`^\\$${name} = (#[0-9A-Fa-f]{6})`, 'm'))[1]);
  for (const fill of ['ws-manila', 'ws-manila-tab']) {
    assert.ok(contrastRatio(colour('ws-ink'), colour(fill)) >= 4.5, `ink on ${fill}`);
    assert.ok(contrastRatio(colour('ws-muted'), colour(fill)) >= 4.5, `muted on ${fill}`);
  }
  assert.ok(contrastRatio(colour('ws-manila-edge'), colour('ws-page')) >= 3, 'the folder edge on the page');
});
