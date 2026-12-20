'use strict';

// L1, intrinsic dialect columns (docs/2026-12-20-style-ideas-research.md; Every Layout's Switcher): with all
// three dialects shown, Classic's columns are all side by side or all stacked, by the width of the row itself.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const zdLook = require('./support/zd-look.js');
const { builtPage, cascaded } = require('./support/css-cascade');

const root = path.join(__dirname, '..');
const CSS = fs.readFileSync(path.join(root, 'css/pronunciation.css'), 'utf8');
const RULE =
  /([^{}]*#output-row:has\([^{}]*\)[^{}]*)\{\s*flex-basis: calc\(\((\d+)px - 100%\) \* 999\) !important;\s*\}/;

/** The Switcher rule's selector and its switch width. */
function switcher() {
  const match = CSS.match(RULE);
  assert.ok(match, 'the Switcher rule is in css/pronunciation.css');
  return { selector: match[1].trim(), width: Number(match[2]) };
}

/**
 * The width a block takes in a row `row` px wide when `count` are shown, as a flex row with wrapping lays them
 * out: the basis (the Switcher's, clamped at 0 like any negative computed basis, else the inline `flex: 1`'s
 * 0%), floored by min-width; a line holds as many as fit, then they share it.
 */
function blockWidths(row, count, minWidth, switchAt) {
  const basis = switchAt === null ? 0 : Math.max(0, (switchAt - row) * 999);
  const size = Math.max(basis, minWidth);
  const perLine = Math.max(1, Math.floor(row / size));
  const widths = [];
  for (let start = 0; start < count; start += perLine) {
    const line = Math.min(perLine, count - start);
    for (let k = 0; k < line; k += 1) widths.push(Math.round(row / line));
  }
  return widths;
}

test("the switch width is where three of the row's own columns stop fitting (3 x min-width, no column gap)", () => {
  const window = builtPage('pronunciation.html');
  const row = window.document.querySelector('#output-row');
  const block = window.document.querySelector('#output-row .block');
  block.classList.add('on');
  const minWidth = parseFloat(cascaded(window, block, 'min-width'));
  assert.equal(minWidth, 240);
  assert.equal(cascaded(window, row, 'column-gap'), null);
  assert.equal(cascaded(window, row, 'gap'), null);
  assert.equal(switcher().width, 3 * minWidth);
});

test('three shown: all in a row or all stacked, never two and a lone wider third; wide windows unchanged', () => {
  const { width } = switcher();
  for (const row of [320, 374, 480, 560, 640, 700, 719]) {
    const before = blockWidths(row, 3, 240, null);
    const after = blockWidths(row, 3, 240, width);
    assert.deepEqual(after, [row, row, row], `${row} px: stacked`);
    if (row >= 480) assert.equal(new Set(before).size, 2, `${row} px: before, a 2 + 1 wrap`);
  }
  for (const row of [720, 800, 1040]) {
    assert.deepEqual(blockWidths(row, 3, 240, width), blockWidths(row, 3, 240, null), `${row} px: as before`);
    assert.equal(new Set(blockWidths(row, 3, 240, width)).size, 1);
  }
});

test("the rule reaches Classic's blocks only when all three are shown, on both generators, and no look", () => {
  const { selector } = switcher();
  assert.match(selector, /^:where\(html:not\(\[data-app-look\]\), html\[data-app-look="classic"\]\)/, 'Classic only');
  for (const page of ['pronunciation.html', 'homophones.html']) {
    const { document } = builtPage(page);
    const blocks = Array.from(document.querySelectorAll('#output-row .block'));
    assert.equal(blocks.length, 3);
    blocks.forEach((block) => block.classList.add('on'));
    assert.deepEqual(
      blocks.map((block) => block.matches(selector)),
      [true, true, true],
      page
    );
    blocks[1].classList.remove('on');
    assert.deepEqual(
      blocks.map((block) => block.matches(selector)),
      [false, false, false],
      `${page}: two shown`
    );
    blocks[1].classList.add('on');
    for (const look of zdLook.LOOKS.map((entry) => entry.id).filter((id) => id !== 'classic')) {
      zdLook.apply(document.documentElement, look);
      assert.ok(
        blocks.every((block) => !block.matches(selector)),
        `${page} ${look}`
      );
    }
  }
});

test('the basis outranks the inline flex the page script sets as a dialect grows in', () => {
  const window = builtPage('pronunciation.html');
  const blocks = Array.from(window.document.querySelectorAll('#output-row .block'));
  for (const block of blocks) {
    block.classList.add('on');
    block.style.flex = '1';
    block.style.display = 'inline-block';
  }
  assert.equal(cascaded(window, blocks[0], 'flex-basis'), `calc((${switcher().width}px - 100%) * 999)`);
  // The compiled sheet is what jsdom parses: the :has() selector is kept whole.
  const { document } = new JSDOM(`<style>${CSS}</style>`).window;
  assert.ok(
    Array.from(document.styleSheets[0].cssRules).some(
      (rule) => rule.selectorText && rule.selectorText.includes(':has(> .block.on ~ .block.on ~ .block.on)')
    )
  );
});
