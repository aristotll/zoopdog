'use strict';

// Faults found by loading the site in a real WebKit (WebKitGTK 2.52, the engine of Safari and of Stay on the iPhone)
// on 2026-12-26 and measuring it (docs/2026-12-20-style-ideas-research.md, "2026-12-26 round"). Each test reads the
// page's own stylesheets in their real order (css/look-site.css and css/look-popup.css load after css/look.css), so
// it sees what the browser saw, not only what one look's partial asks for.

const assert = require('node:assert/strict');
const test = require('node:test');
const zdLook = require('./support/zd-look.js');
const { builtPage, cascaded, viewport } = require('./support/css-cascade');
const { flatRules, tokens, ratio } = require('./support/look-rules');

/**
 * A built page under `look`, its dialect blocks shown. A sheet jsdom cannot parse whole (look-site.css and
 * look-popup.css use CSS nesting in places) keeps its flat top-level rules, which hold the shared colours.
 */
function page(file, look) {
  const window = builtPage(file);
  for (const style of Array.from(window.document.querySelectorAll('style'))) {
    if ((!style.sheet || style.sheet.cssRules.length === 0) && style.textContent.trim())
      style.textContent = flatRules(style.textContent);
  }
  zdLook.apply(window.document.documentElement, look);
  for (const block of Array.from(window.document.querySelectorAll('#output-row .block'))) block.classList.add('on');
  const $ = (selector) => window.document.querySelector(selector);
  return { window, $, value: (element, property, options) => cascaded(window, element, property, options) };
}

const token = (value) => value && value.match(/^var\(--([a-z0-9-]+)\)$/)?.[1];

test('Đông Hồ: the dialect switches keep charcoal ink on ochre in the browser (they were muted ink, 4.27:1)', () => {
  const { $, value } = page('pronunciation.html', 'dongho');
  const off = $('#toggle-row .button:not(.on)') || $('#toggle-row .button');
  off.classList.remove('on');
  assert.equal(value(off, 'color'), 'var(--ink)');
  assert.equal(value(off, 'background-color'), 'var(--ochre)');
  const t = tokens('dongho');
  assert.ok(ratio(t.ink, t.ochre) >= 4.5, `ink on ochre ${ratio(t.ink, t.ochre)}`);
  off.classList.add('on');
  assert.equal(value(off, 'color'), 'var(--on-accent)');
  assert.equal(value(off, 'background-color'), 'var(--accent)');
});

test('Đông Hồ and Chunky: each dialect name keeps its own block colour and ink over the shared heading colour', () => {
  const expected = {
    dongho: { hanoi: 'leaf', quangnam: 'rose', saigon: 'ochre', ink: 'ink' },
    chunky: { hanoi: 'sky', quangnam: 'sun', saigon: 'coral', ink: 'text' },
  };
  for (const [look, fills] of Object.entries(expected)) {
    const { window, value } = page('pronunciation.html', look);
    const t = tokens(look);
    for (const dialect of ['hanoi', 'quangnam', 'saigon']) {
      const h1 = window.document.querySelector(`#output-row .block[dialect="${dialect}"] h1`);
      assert.equal(token(value(h1, 'background-color')), fills[dialect], `${look} ${dialect}`);
      assert.equal(token(value(h1, 'color')), fills.ink, `${look} ${dialect} ink`);
      assert.ok(ratio(t[fills.ink], t[fills[dialect]]) >= 4.5, `${look} ${dialect} contrast`);
    }
  }
});
