'use strict';

// The Gạch bông look (R3, docs/2026-12-20-style-ideas-research.md "2026-12-23 round"; docs/look.md): one 24 px
// cement-tile pattern, drawn with gradients only, as the border band of the nav and of each pane; text never sits
// on it; headings are solid teal plaques. The rules every look keeps are in test/look-styles.test.js.

const assert = require('node:assert/strict');
const test = require('node:test');
const zdLook = require('./support/zd-look.js');
const { builtPage } = require('./support/css-cascade');
const { lookValue, lookPage, ratio, rulesOf, tokens } = require('./support/look-rules');

const ID = 'gachbong';

/** The pattern's layers: four terracotta corners, a cream ring and a mustard dot on teal, every 24 px. */
function assertTiled(background, where) {
  assert.match(background, /^linear-gradient\(var\(--surface\), var\(--surface\)\) padding-box, /, where);
  for (const at of ['0 0', '100% 0', '0 100%', '100% 100%'])
    assert.ok(background.includes(`radial-gradient(circle at ${at}, var(--tile-b) 0`), `${where}: corner ${at}`);
  assert.ok(background.includes('var(--tile-c) 3px, transparent 4px) 0 0 / 24px 24px border-box'), `${where}: dot`);
  assert.match(background, /linear-gradient\(var\(--tile-a\), var\(--tile-a\)\) border-box$/, where);
}

test('gachbong: in the picker after Air mail, labelled "Gạch bông", and one step back to Classic', () => {
  const ids = zdLook.LOOKS.map((look) => look.id);
  assert.equal(ids[ids.indexOf('airmail') + 1], ID);
  assert.equal(zdLook.LOOKS[ids.indexOf(ID)].label, 'Gạch bông');
  const { document } = builtPage('homophones.html');
  zdLook.apply(document.documentElement, ID);
  zdLook.apply(document.documentElement, 'classic');
  assert.equal(document.documentElement.getAttribute('data-app-look'), 'classic');
});

test('gachbong: the nav band, the text box, each dialect, the home pane and the start links are bordered by the tiles', () => {
  const page = lookPage('pronunciation.html', ID);
  const home = lookPage('index.html', ID);
  const nav = page.document.querySelector('nav');
  assertTiled(lookValue(nav, 'background'), 'nav');
  assert.equal(lookValue(nav, 'border-bottom'), '10px solid transparent');
  for (const element of [
    page.document.querySelector('#input-wrapper #input'),
    page.document.querySelector('#output-row .block'),
    home.document.querySelector('#container'),
    home.document.querySelector('.cta-card'),
    lookPage('pronguide.html', ID).document.querySelector('#legend dl'),
  ]) {
    const where = element.outerHTML.slice(0, 40);
    assertTiled(lookValue(element, 'background'), where);
    assert.match(lookValue(element, 'border'), /^\d+px solid transparent$/, where);
  }
});

test('gachbong: headings are teal plaques with cream letters over a mustard rule; nothing is drawn under text', () => {
  const page = lookPage('pronunciation.html', ID);
  for (const heading of [
    page.document.querySelector('#output-row .block h1'),
    lookPage('index.html', ID).document.querySelector('h1.main-header'),
    lookPage('pronguide.html', ID).document.querySelector('#legend h2'),
  ]) {
    assert.equal(lookValue(heading, 'background'), 'var(--accent)');
    assert.equal(lookValue(heading, 'color'), 'var(--on-accent)');
    assert.match(lookValue(heading, 'border-bottom'), /solid var\(--tile-c\)$/);
  }
  // The pattern is only ever a border band: every rule that draws it clips a paper fill to the padding box.
  for (const rule of rulesOf(ID)) {
    const background = rule.style.getPropertyValue('background');
    if (background.includes('--tile-b')) assert.ok(background.includes('padding-box'), rule.selector);
  }
});

test('gachbong: cream on teal, ink on paper, and the tiles read against the page', () => {
  const t = tokens(ID);
  assert.ok(ratio(t['on-accent'], t.accent) >= 4.5);
  for (const fill of ['surface', 'surface2', 'tint', 'bg']) assert.ok(ratio(t.text, t[fill]) >= 4.5, fill);
  // The pattern is decoration: its teal and terracotta stand out from the page (3:1), its dot from the teal.
  for (const ink of ['tile-a', 'tile-b']) assert.ok(ratio(t[ink], t.bg) >= 3, ink);
  assert.ok(ratio(t['tile-c'], t['tile-a']) >= 3, 'mustard on teal');
});
