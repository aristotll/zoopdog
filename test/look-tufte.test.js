'use strict';

// The Tufte look (G1, docs/2026-12-20-style-ideas-research.md "2026-12-26 round"; docs/look.md), after
// edwardtufte/tufte-css (MIT, ideas only): an ivory handout in a book serif, italic headings at normal weight, no
// boxes, and the notation guide's notes as sidenotes in the right-hand margin. The rules every look keeps are in
// test/look-styles.test.js; these read the page's sheets in their real order where look-site.css could win.

const assert = require('node:assert/strict');
const test = require('node:test');
const zdLook = require('./support/zd-look.js');
const { builtPage, cascaded } = require('./support/css-cascade');
const { flatRules, lookValue, lookPage, ratio, tokens } = require('./support/look-rules');

const ID = 'tufte';

/** A built page under Tufte with every sheet in order (flat rules of the ones jsdom cannot parse whole). */
function inOrder(file) {
  const window = builtPage(file);
  for (const style of Array.from(window.document.querySelectorAll('style'))) {
    if ((!style.sheet || style.sheet.cssRules.length === 0) && style.textContent.trim())
      style.textContent = flatRules(style.textContent);
  }
  zdLook.apply(window.document.documentElement, ID);
  for (const block of Array.from(window.document.querySelectorAll('#output-row .block'))) block.classList.add('on');
  return { document: window.document, value: (element, property) => cascaded(window, element, property) };
}

test('tufte: in the picker after Highlighter, and one step back to Classic', () => {
  const ids = zdLook.LOOKS.map((look) => look.id);
  assert.equal(ids[ids.indexOf('highlighter') + 1], ID);
  assert.equal(zdLook.LOOKS[ids.indexOf(ID)].label, 'Tufte');
  const { document } = builtPage('index.html');
  zdLook.apply(document.documentElement, ID);
  assert.equal(document.documentElement.getAttribute('data-app-look'), ID);
  zdLook.apply(document.documentElement, 'classic');
  assert.equal(document.documentElement.getAttribute('data-app-look'), 'classic');
});

test('tufte: an ivory page in a book serif; near-black ink; every text pair well over 4.5:1', () => {
  const t = tokens(ID);
  assert.equal(t.bg.toLowerCase(), '#fffff8');
  const { document } = lookPage('pronunciation.html', ID);
  assert.match(lookValue(document.body, 'font-family'), /^"Noto Serif", "Palatino Linotype"/);
  for (const fill of ['bg', 'surface', 'surface2', 'tint']) {
    assert.ok(ratio(t.text, t[fill]) >= 15, `text on ${fill}`);
    assert.ok(ratio(t.muted, t[fill]) >= 7, `muted on ${fill}`);
  }
});

test('tufte: no boxes: the dialects sit on the page under italic names over a hairline', () => {
  const { document, value } = inOrder('pronunciation.html');
  const block = document.querySelector('#output-row .block');
  assert.equal(value(block, 'background'), 'transparent');
  assert.match(value(block, 'border'), /^0(px)?$/);
  const h1 = block.querySelector('h1');
  // In the browser's order: look-site.css's shared panel colour and accent lose to the look's own.
  assert.equal(value(h1, 'background-color'), 'transparent');
  assert.equal(value(h1, 'color'), 'var(--text)');
  assert.equal(value(h1, 'font-style'), 'italic');
  assert.equal(value(h1, 'font-weight'), '400');
  assert.equal(value(h1, 'border-bottom'), '1px solid var(--line)');
});

test("tufte: the guide's notes are sidenotes floated into the list's right padding; on phones back in the column", () => {
  const { document, value } = inOrder('pronguide.html');
  const dl = document.querySelector('#legend dl');
  const note = dl.querySelector('p.note');
  assert.ok(note, 'a note in the first section');
  assert.equal(lookValue(dl, 'padding'), '16px 38% 10px 0');
  assert.equal(lookValue(note, 'float'), 'right');
  assert.equal(lookValue(note, 'clear'), 'right');
  // The note's width plus its negative margin stays inside the padding (62% content, 38% padding of the list).
  assert.equal(lookValue(note, 'width'), '56%');
  assert.equal(lookValue(note, 'margin'), '4px -61% 12px 0');
  assert.ok(0.56 * 0.62 <= 0.38 && 0.61 * 0.62 <= 0.38 + 0.001);
  assert.equal(lookValue(note, 'float', { phone: true }), 'none');
  assert.equal(lookValue(note, 'width', { phone: true }), 'auto');
  // The heading keeps its own italic on the page, not the shared panel (the WebKit check: it tied and lost).
  const h2 = document.querySelector('#legend h2');
  assert.equal(value(h2, 'background-color'), 'transparent');
  assert.equal(value(h2, 'color'), 'var(--text)');
  // Nothing moves in the DOM: the note is still the list's first child.
  assert.equal(dl.firstElementChild, note);
});
