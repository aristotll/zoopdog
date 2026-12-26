'use strict';

// Faults found by loading the site in a real WebKit (WebKitGTK 2.52, the engine of Safari and of Stay on the iPhone)
// on 2026-12-26 and measuring it (docs/2026-12-20-style-ideas-research.md, "2026-12-26 round"). Each test reads the
// page's own stylesheets in their real order (css/look-site.css and css/look-popup.css load after css/look.css), so
// it sees what the browser saw, not only what one look's partial asks for.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');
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

/** The popup frame (frame.html's sheets in order: tokens, the shared card skin's flat rules, look.css) under `look`. */
function frame(look) {
  const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const styles = [read('css/look-tokens.css'), flatRules(read('css/look-popup.css')), read('css/look.css')];
  const { window } = new JSDOM(
    `<!doctype html><html class="zd-look-frame" lang="en" data-zd-page="frame"><head>${styles
      .map((css) => `<style>${css}</style>`)
      .join('')}</head><body><div id="zoopdog-popup-lock-icon">📌</div><div id="zoopdog-popup-body">
      <div class="zd-definition"><h1 lang="vi">hạnh phúc</h1><div class="zd-pronunciation">hạnh phúc</div>
      <ul><li>happiness, happy</li></ul></div><div class="zd-definition"><h1 lang="vi">hạnh</h1>
      <div class="zd-pronunciation">hạnh</div><ul><li>luck</li></ul></div></div></body></html>`
  );
  zdLook.apply(window.document.documentElement, look);
  const $ = (selector) => window.document.querySelector(selector);
  return { $, value: (element, property) => cascaded(window, element, property) };
}

test('Conversation and Lacquer: the frame headword is readable on its bubble / plaque (it was 1:1 and 1.76:1)', () => {
  const expected = { conversation: ['on-accent', 'accent'], lacquer: ['on-lacquer', 'lacquer'] };
  for (const [look, [ink, fill]] of Object.entries(expected)) {
    const { $, value } = frame(look);
    const h1 = $('#zoopdog-popup-body h1');
    assert.equal(token(value(h1, 'color')), ink, look);
    assert.equal(token(value(h1, 'background-color')), fill, look);
    const t = tokens(look);
    assert.ok(ratio(t[ink], t[fill]) >= 4.5, `${look}: ${ratio(t[ink], t[fill])}`);
  }
});

test('Conversation: the bubbles are pushed right by auto margins, so the frame measures them (it came out 92 px)', () => {
  // frame.js measures the card at width 0: an item aligned to the end of the column overflows to the left, outside
  // the measurement; an auto margin resolves to 0 and the item overflows to the right, inside it.
  const { $, value } = frame('conversation');
  for (const selector of ['#zoopdog-popup-body h1', '#zoopdog-popup-body .zd-pronunciation']) {
    const element = $(selector);
    assert.notEqual(value(element, 'align-self'), 'flex-end', selector);
    assert.match(value(element, 'margin-left') || value(element, 'margin') || '', /auto/, selector);
  }
  // The senses keep the card's 200 px minimum, so a short sense does not shrink the card.
  assert.equal(value($('#zoopdog-popup-body ul'), 'min-width'), '200px');
  // The first bubble keeps clear of the pin; the next ones need not.
  assert.equal(value($('.zd-definition:first-child h1'), 'margin-right'), '28px');
  assert.notEqual(value($('.zd-definition + .zd-definition h1'), 'margin-right'), '28px');
});

test('desktop: a long result list leaves the fixed footer tab clear at the bottom of the page, in every look', () => {
  // From 1024 px the footer is a 25 px tab fixed at the bottom and under #output-row (z-index 1 against 2) until
  // it is hovered. #main overflows the body's fixed height, so only #main's own box (not its margin) makes the
  // page scrollable: without bottom padding the homophones list ended at the bottom edge and covered the tab at
  // every scroll position (WebKit, 2026-12-26). Looks that set #main's padding must keep that room too.
  const desktop = viewport(1280);
  const { LOOKS } = zdLook;
  for (const { id } of LOOKS) {
    const { $, value } = page('homophones.html', id);
    const main = $('#main');
    const footer = value($('footer'), 'position', desktop);
    if (footer === 'static') continue; // the layout looks put the footer after the page instead
    const padding = value(main, 'padding-bottom', desktop);
    assert.ok(padding && parseFloat(padding) >= 32, `${id}: #main padding-bottom ${padding}`);
  }
});
