'use strict';

// The Bento look (R1, docs/2026-12-20-style-ideas-research.md "2026-12-23 round"; docs/look.md): every part of a
// page is a rounded tile in a grid of mixed sizes, placed by spans only so the reading order is the page's own. The
// rules every look keeps are in test/look-styles.test.js.

const assert = require('node:assert/strict');
const test = require('node:test');
const zdLook = require('./support/zd-look.js');
const { builtPage, specificity, splitSelectors } = require('./support/css-cascade');
const { lookValue, lookPage, ratio, rulesOf, tokens } = require('./support/look-rules');

const ID = 'bento';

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

test('bento: the home page is five tiles a quarter, three quarters and half a row wide, in page order', () => {
  const { document } = lookPage('index.html', ID);
  const container = document.querySelector('#container');
  assert.equal(lookValue(container, 'display'), 'flex');
  assert.equal(lookValue(container, 'flex-wrap'), 'wrap');
  const widths = {
    '#logo': 'calc(25% - 11px)',
    'p.subtitle[lang]': 'calc(75% - 4px)',
    'h1.main-header': 'calc(50% - 8px)',
    'p.subtitle:not([lang])': 'calc(50% - 8px)',
  };
  for (const [selector, width] of Object.entries(widths)) {
    const tile = container.querySelector(`:scope > ${selector}`);
    assert.equal(lookValue(tile, 'width'), width, selector);
    assert.equal(lookValue(tile, 'flex'), '0 0 auto', selector);
  }
  assert.equal(lookValue(container.querySelector(':scope > #get-started'), 'flex'), '0 0 100%');
  // The two start links are a wide and a narrow tile.
  assert.equal(lookValue(document.querySelector('.cta-card.primary'), 'flex'), '2 1 0%');
  assert.equal(lookValue(document.querySelector('.cta-card:not(.primary)'), 'flex'), '1 1 0%');
  // Classic centres the logo with auto margins under two ids; the tile drops them so it sits in its row.
  assert.equal(lookValue(container.querySelector('#logo'), 'margin'), '0');
  for (const tile of [container.querySelector('#logo'), document.querySelector('.cta-card')])
    assert.equal(lookValue(tile, 'border-radius'), '22px');
  // On phones: logo and the Vietnamese line share a row, the title and the start links take whole rows.
  assert.equal(lookValue(container.querySelector('#logo'), 'width', { phone: true }), 'calc(50% - 6px)');
  assert.equal(lookValue(container.querySelector('h1.main-header'), 'width', { phone: true }), '100%');
  assert.equal(lookValue(document.querySelector('.cta-card.primary'), 'flex', { phone: true }), '0 0 100%');
});

test('bento: the generators put the text box in a wide tile beside a narrow tile of switches; one column on phones', () => {
  const { document } = lookPage('pronunciation.html', ID);
  const main = document.querySelector('#main');
  assert.equal(lookValue(main, 'display'), 'flex');
  assert.equal(lookValue(document.querySelector('#input-wrapper'), 'flex'), '2 1 0%');
  assert.equal(lookValue(document.querySelector('#toggle-row'), 'flex'), '1 1 0%');
  assert.equal(lookValue(document.querySelector('#toggle-row'), 'flex-direction'), 'column');
  assert.equal(lookValue(document.querySelector('#output-row'), 'flex'), '0 0 100%');
  assert.equal(lookValue(document.querySelector('#output-row .block'), 'flex'), '1 1 260px');
  for (const id of ['#input-wrapper', '#toggle-row'])
    assert.equal(lookValue(document.querySelector(id), 'flex', { phone: true }), '0 0 100%', id);
  assert.equal(lookValue(document.querySelector('#toggle-row'), 'flex-direction', { phone: true }), 'row');
});

test('bento: each dialect is a tile with its own tint under ink, and nothing is reordered', () => {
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
  for (const rule of rulesOf(ID)) {
    for (const property of ['order', 'grid-row', 'grid-area', 'flex-direction'])
      assert.doesNotMatch(rule.style.getPropertyValue(property), /\d|reverse/, `${rule.selector} { ${property} }`);
  }
});

test('bento: its rules outrank the shared look sheets that load after look.css (headings, panes)', () => {
  // look-site.css paints every look's dialect headings with one --zd-look-panel at (1,4,2); a bento heading
  // needs more to keep its own tint.
  const heading = rulesOf(ID).find((rule) => rule.selector.includes('[dialect="hanoi"] h1'));
  const [selector] = splitSelectors(heading.selector);
  assert.ok(specificity(selector)[1] > 4, selector);
  const { document } = lookPage('pronunciation.html', ID);
  assert.ok(document.querySelector('#output-row .block[dialect="hanoi"] h1').matches(selector));
});

test("bento: the guide's rows are a tinted symbol tile beside a white description tile", () => {
  const { document } = lookPage('pronguide.html', ID);
  const dl = document.querySelector('#legend dl');
  assert.equal(lookValue(dl, 'display'), 'flex');
  assert.equal(lookValue(dl.querySelector('dt'), 'flex'), '0 0 180px');
  assert.equal(lookValue(dl.querySelector('dd'), 'flex'), '1 1 60%');
  assert.equal(lookValue(dl.querySelector('dt'), 'background'), 'var(--tint)');
  assert.equal(lookValue(dl.querySelector('dd'), 'background'), 'var(--surface)');
  assert.equal(lookValue(dl.querySelector('p.note'), 'flex'), '0 0 100%');
  assert.equal(lookValue(dl.querySelector('dd'), 'flex', { phone: true }), '0 0 100%');
});
