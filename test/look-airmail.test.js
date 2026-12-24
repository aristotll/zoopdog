'use strict';

// The Air mail look (R2, docs/2026-12-20-style-ideas-research.md "2026-12-23 round"; docs/look.md): panels framed
// by the diagonal air-mail stripe with text only on the plain paper inside, dialect names as postage stamps, a
// postmark ring beside the home title. The rules every look keeps are in test/look-styles.test.js.

const assert = require('node:assert/strict');
const test = require('node:test');
const zdLook = require('./support/zd-look.js');
const { builtPage, specificity, splitSelectors } = require('./support/css-cascade');
const { lookValue, lookPage, ratio, rulesOf, tokens } = require('./support/look-rules');

const ID = 'airmail';
const STRIPE =
  /repeating-linear-gradient\(-45deg, var\(--stripe-1\) 0(?:px)?, var\(--stripe-1\) 10px, var\(--paper\) 10px/;

test('airmail: in the picker after Bento, labelled "Air mail", and one step back to Classic', () => {
  const ids = zdLook.LOOKS.map((look) => look.id);
  assert.equal(ids[ids.indexOf('bento') + 1], ID);
  assert.equal(zdLook.LOOKS[ids.indexOf(ID)].label, 'Air mail');
  const { document } = builtPage('pronunciation.html');
  zdLook.apply(document.documentElement, ID);
  zdLook.apply(document.documentElement, 'classic');
  assert.equal(document.documentElement.getAttribute('data-app-look'), 'classic');
});

test('airmail: the text box, each dialect, the home envelope and the start links are framed by the stripe, text on plain paper', () => {
  const page = lookPage('pronunciation.html', ID);
  const home = lookPage('index.html', ID);
  const framed = [
    page.document.querySelector('#input-wrapper #input'),
    page.document.querySelector('#output-row .block'),
    home.document.querySelector('#container'),
    home.document.querySelector('.cta-card'),
  ];
  for (const element of framed) {
    const where = element.outerHTML.slice(0, 50);
    const background = lookValue(element, 'background');
    // The paper fill is clipped to the padding box: the stripe only ever shows in the transparent border.
    assert.match(background, /^linear-gradient\(var\(--surface\), var\(--surface\)\) padding-box, /, where);
    assert.match(background, STRIPE, where);
    assert.match(background, /border-box$/, where);
    assert.match(lookValue(element, 'border'), /^\d+px solid transparent$/, where);
  }
  // Single-position colour stops only (each band names its colour at both ends).
  for (const rule of rulesOf(ID))
    assert.doesNotMatch(rule.style.cssText, /var\(--[a-z0-9-]+\) \d+px \d+px/, rule.selector);
});

test('airmail: dialect names and guide headings are stamps with a perforation ring; the title has a postmark', () => {
  const page = lookPage('pronunciation.html', ID);
  const stamp = page.document.querySelector('#output-row .block h1');
  assert.equal(lookValue(stamp, 'background'), 'var(--stamp)');
  assert.equal(lookValue(stamp, 'outline'), '2px dashed var(--control-line)');
  assert.equal(lookValue(stamp, 'outline-offset'), '3px');
  const guide = lookPage('pronguide.html', ID);
  assert.equal(lookValue(guide.document.querySelector('#legend h2'), 'outline'), '2px dashed var(--control-line)');
  const home = lookPage('index.html', ID);
  const title = home.document.querySelector('h1.main-header');
  assert.equal(lookValue(title, 'content', { pseudo: '::after' }), '""');
  assert.equal(lookValue(title, 'border-radius', { pseudo: '::after' }), '50%');
  assert.equal(lookValue(title, 'position'), 'relative');
});

test('airmail: ink on paper and stamps, the stripes read against the paper, and the rules outrank look-site.css', () => {
  const t = tokens(ID);
  for (const fill of ['paper', 'stamp', 'surface', 'surface2', 'tint']) {
    assert.ok(ratio(t.text, t[fill]) >= 4.5, `text on ${fill}`);
    assert.ok(ratio(t.muted, t[fill]) >= 4.5, `muted on ${fill}`);
  }
  for (const band of ['stripe-1', 'stripe-2', 'stripe-3', 'postmark'])
    assert.ok(ratio(t[band], t.paper) >= 3, `${band} against the paper`);
  const heading = rulesOf(ID).find((rule) => rule.selector.endsWith('#output-row .block h1'));
  assert.ok(specificity(splitSelectors(heading.selector)[0])[1] > 4, heading.selector);
});
