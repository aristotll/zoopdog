'use strict';

// The Bento look (R1, docs/2026-12-20-style-ideas-research.md "2026-12-23 round"; docs/look.md): every part of a
// page is a rounded tile in a grid of mixed sizes, placed by spans only so the reading order is the page's own. The
// rules every look keeps are in test/look-styles.test.js.

const assert = require('node:assert/strict');
const test = require('node:test');
const zdLook = require('./support/zd-look.js');
const { builtPage } = require('./support/css-cascade');
const { lookValue, lookPage, ratio, rulesOf, tokens } = require('./support/look-rules');

const ID = 'bento';
/** Stylus writes `1 / -1` as `1/-1`; compare without spaces. */
const flat = (value) => (value === null ? null : value.replace(/\s+/g, ''));

test('bento: in the picker after Chunky, and one step back to Classic', () => {
  const ids = zdLook.LOOKS.map((look) => look.id);
  assert.equal(ids[ids.indexOf('chunky') + 1], ID);
  assert.equal(zdLook.LOOKS[ids.indexOf(ID)].label, 'Bento');
  const { document } = builtPage('index.html');
  zdLook.apply(document.documentElement, ID);
  assert.equal(document.documentElement.getAttribute('data-app-look'), ID);
  zdLook.apply(document.documentElement, 'classic');
  assert.equal(document.documentElement.getAttribute('data-app-look'), 'classic');
});

test('bento: the home page is a four-column grid of tiles of different sizes, by spans in page order', () => {
  const { document } = lookPage('index.html', ID);
  const container = document.querySelector('#container');
  assert.equal(lookValue(container, 'display'), 'grid');
  assert.equal(lookValue(container, 'grid-template-columns'), 'repeat(4, minmax(0, 1fr))');
  const spans = {
    '#logo': 'span 1',
    'p.subtitle[lang]': 'span 3',
    'h1.main-header': 'span 2',
    'p.subtitle:not([lang])': 'span 2',
    '#get-started': '1 / -1',
  };
  for (const [selector, span] of Object.entries(spans))
    assert.equal(flat(lookValue(container.querySelector(`:scope > ${selector}`), 'grid-column')), flat(span), selector);
  // The two start links are a wide and a narrow tile.
  assert.equal(
    lookValue(document.querySelector('#get-started'), 'grid-template-columns'),
    'minmax(0, 2fr) minmax(0, 1fr)'
  );
  for (const tile of [container.querySelector('#logo'), document.querySelector('.cta-card')])
    assert.equal(lookValue(tile, 'border-radius'), '22px');
  // On phones the grid narrows to two columns and the title spans both.
  assert.equal(lookValue(container, 'grid-template-columns', { phone: true }), 'repeat(2, minmax(0, 1fr))');
  assert.equal(flat(lookValue(container.querySelector('h1.main-header'), 'grid-column', { phone: true })), '1/-1');
});

test('bento: the generators put the text box in a wide tile beside a narrow tile of switches; one column on phones', () => {
  const { document } = lookPage('pronunciation.html', ID);
  const main = document.querySelector('#main');
  assert.equal(lookValue(main, 'display'), 'grid');
  assert.equal(lookValue(main, 'grid-template-columns'), 'minmax(0, 2fr) minmax(0, 1fr)');
  assert.equal(lookValue(document.querySelector('#input-wrapper'), 'grid-column'), 'auto');
  assert.equal(lookValue(document.querySelector('#toggle-row'), 'grid-column'), 'auto');
  assert.equal(lookValue(document.querySelector('#toggle-row'), 'flex-direction'), 'column');
  assert.equal(flat(lookValue(document.querySelector('#output-row'), 'grid-column')), '1/-1');
  assert.equal(lookValue(main, 'grid-template-columns', { phone: true }), 'minmax(0, 1fr)');
  assert.equal(lookValue(document.querySelector('#toggle-row'), 'flex-direction', { phone: true }), 'row');
});

test('bento: each dialect is a tile with its own tint under ink, and placement never reorders', () => {
  const { document } = lookPage('pronunciation.html', ID);
  const tints = Object.fromEntries(
    Array.from(document.querySelectorAll('#output-row .block')).map((block) => [
      block.getAttribute('dialect'),
      lookValue(block.querySelector('h1'), 'background'),
    ])
  );
  assert.deepEqual(tints, { hanoi: 'var(--tile1)', quangnam: 'var(--tile2)', saigon: 'var(--tile3)' });
  const t = tokens(ID);
  for (const fill of ['tile1', 'tile2', 'tile3', 'tile4', 'tint', 'surface2'])
    assert.ok(ratio(t.text, t[fill]) >= 4.5, `text on ${fill}`);
  assert.ok(ratio(t.accent, t.tile4) >= 4.5, 'the primary start link title on its tile');
  assert.ok(ratio(t.accent, t.tint) >= 4.5, 'the active nav link');
  // Spans only: no explicit rows or line numbers that could move a tile away from its place in the page.
  for (const rule of rulesOf(ID)) {
    assert.equal(rule.style.getPropertyValue('grid-row'), '', rule.selector);
    assert.equal(rule.style.getPropertyValue('grid-area'), '', rule.selector);
    const column = rule.style.getPropertyValue('grid-column').trim();
    if (column) assert.match(flat(column), /^(?:auto|span\d|1\/-1)$/, rule.selector);
  }
});

test("bento: the guide's rows are a tinted symbol tile beside a white description tile", () => {
  const { document } = lookPage('pronguide.html', ID);
  const dl = document.querySelector('#legend dl');
  assert.equal(lookValue(dl, 'display'), 'grid');
  assert.equal(lookValue(dl, 'grid-template-columns'), 'minmax(120px, max-content) minmax(0, 1fr)');
  assert.equal(lookValue(dl.querySelector('dt'), 'background'), 'var(--tint)');
  assert.equal(lookValue(dl.querySelector('dd'), 'background'), 'var(--surface)');
  assert.equal(flat(lookValue(dl.querySelector('p.note'), 'grid-column')), '1/-1');
  assert.equal(lookValue(dl, 'grid-template-columns', { phone: true }), 'minmax(0, 1fr)');
});
