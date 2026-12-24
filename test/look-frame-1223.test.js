'use strict';

// The popup frame under the looks of the 2026-12-23 round (Bento, Air mail, Gạch bông, Highlighter;
// docs/2026-12-20-style-ideas-research.md "2026-12-23 round"): their headword rules against the shared card skin
// css/look-popup.css, which the frame loads too. That sheet uses CSS nesting further down, which jsdom cannot parse,
// so its flat top-level rules (the shared heading and headword colours among them) are read on their own.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const zdLook = require('./support/zd-look.js');
const { cascaded } = require('./support/css-cascade');
const { lookValue, tokens, ratio } = require('./support/look-rules');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

/** The top-level rules of `css` that hold no nested block (and no at-rule), in order. */
function flatRules(css) {
  const out = [];
  let depth = 0;
  let start = 0;
  let nested = false;
  for (let i = 0; i < css.length; i += 1) {
    if (css[i] === '{') {
      if (depth === 1) nested = true;
      depth += 1;
    } else if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        const rule = css
          .slice(start, i + 1)
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .trim();
        if (!nested && !rule.startsWith('@')) out.push(rule);
        nested = false;
        start = i + 1;
      }
    }
  }
  return out.join('\n');
}

/** The frame (frame.html's stylesheets in its order: tokens, the shared card skin, look.css) under `look`. */
function frame(look) {
  const styles = [read('css/look-tokens.css'), flatRules(read('css/look-popup.css')), read('css/look.css')];
  const { window } = new JSDOM(
    `<!doctype html><html class="zd-look-frame" lang="en" data-zd-page="frame"><head>${styles
      .map((css) => `<style>${css}</style>`)
      .join('')}</head><body><div id="zoopdog-popup-lock-icon">📌</div><div id="zoopdog-popup-body">
      <div class="zd-definition"><h1 lang="vi">hai mươi</h1><div class="zd-pronunciation">hai mươi</div>
      <ul><li><span class="zoopdog-headword">ba lê</span>ballet</li></ul></div></div></body></html>`
  );
  zdLook.apply(window.document.documentElement, look);
  const $ = (selector) => window.document.querySelector(selector);
  return { window, $, value: (element, property) => cascaded(window, element, property) };
}

test("the shared card skin's flat rules are read (the heading colour among them)", () => {
  const flat = flatRules(read('css/look-popup.css'));
  assert.match(flat, /h1,[^{]*\{\s*font-family: var\(--zd-look-heading\);\s*color: var\(--zd-look-accent\);/);
  // The reader drops nested rules instead of mis-parsing them.
  assert.doesNotMatch(flat, /\{[^}]*\{/);
});

test('the round looks keep their own headword colour and family in the frame over the shared card skin', () => {
  // look-popup.css sets the frame's h1 colour from :is(… #zoopdog-popup-body, #zoopdog-userscript-popup … ) h1:
  // two ids. Gạch bông's plaque is var(--accent) and --zd-look-accent is the same teal, so before this the
  // headword was teal on teal (1:1) and could not be read; the others lost their ink for the accent.
  const expected = {
    bento: ['var(--text)', 'var(--tile1)'],
    airmail: ['var(--text)', 'var(--stamp)'],
    gachbong: ['var(--on-accent)', 'var(--accent)'],
    highlighter: ['var(--text)', null],
  };
  for (const [look, [color, fill]] of Object.entries(expected)) {
    const { $, value } = frame(look);
    const h1 = $('#zoopdog-popup-body h1');
    assert.equal(value(h1, 'color'), color, look);
    assert.doesNotMatch(value(h1, 'font-family'), /--zd-look-heading/, look);
    assert.equal(value($('.zoopdog-headword'), 'color'), 'var(--accent)', look);
    if (fill) {
      assert.equal(value(h1, 'background'), fill, look);
      const t = tokens(look);
      assert.ok(ratio(t[color.slice(6, -1)], t[fill.slice(6, -1)]) >= 4.5, `${look}: headword on its plaque`);
    }
  }
  // Large Type still enlarges the headword: the lifted rule carries no size.
  const { window, $, value } = frame('gachbong');
  window.document.documentElement.setAttribute('data-large-type', '');
  assert.equal(value($('#zoopdog-popup-body h1'), 'font-size'), '1.55em');
});

/** The right side of a margin or padding shorthand (jsdom keeps the shorthand as written). */
const right = (shorthand) => {
  const sides = String(shorthand).trim().split(/\s+/);
  return sides[sides.length === 1 ? 0 : 1];
};

test("the round looks keep the frame headword's first line off a pinned popup's 📌, as Classic's 28 px does", () => {
  // The pin is fixed 15 px from the frame's right edge and 16pt wide; Classic's headword keeps 28 px on its right.
  // These looks replaced that padding with their own, so a long headword ran under the pin (WeasyPrint measure of
  // a 390 px frame: text to 351-372 px, the pin from 348 px).
  for (const look of ['bento', 'gachbong']) {
    const { $, value } = frame(look);
    assert.equal(right(value($('#zoopdog-popup-body h1'), 'padding')), '30px', look);
  }
  // Air mail's headword is an inline-block stamp with a dashed outline 5 px out: the stamp itself stops short.
  const airmail = frame('airmail');
  assert.equal(right(airmail.value(airmail.$('#zoopdog-popup-body h1'), 'margin')), '30px');
  // Highlighter's headword is inline (the marker follows its lines): a float at the first entry's top right keeps
  // its first line short; later entries need none.
  const highlighter = frame('highlighter');
  const first = highlighter.$('.zd-definition');
  assert.equal(lookValue(first, 'float', { pseudo: '::before' }), 'right');
  assert.equal(lookValue(first, 'width', { pseudo: '::before' }), '30px');
  assert.equal(lookValue(first, 'content', { pseudo: '::before' }), '""');
  first.insertAdjacentHTML('afterend', '<div class="zd-definition"><h1>ba</h1></div>');
  assert.equal(lookValue(first.nextElementSibling, 'float', { pseudo: '::before' }), null);
});
