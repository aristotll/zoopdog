'use strict';

// Fluid type (docs/2026-12-20-style-ideas-research.md, T4): Classic's headings and typed text grow smoothly
// with the window (clamp()) between a 1.15 scale at 360 px and the fixed 1.2 scale at 1240 px, so a desktop
// page keeps its sizes. Controls keep fixed sizes; the looks are untouched (the rules are Classic-scoped).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const zdLook = require('./support/zd-look.js');
const { cascaded, builtPage, viewport } = require('./support/css-cascade');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

/** {name: value} of the `$name = value` lines of css/design.styl, unquote('...') unwrapped. */
function designTokens() {
  const tokens = {};
  for (const [, name, value] of read('css/design.styl').matchAll(/^\$([a-z0-9-]+) = (.+?)\s*(?:\/\/.*)?$/gm)) {
    tokens[name] = value.replace(/^unquote\('(.*)'\)$/, '$1');
  }
  return tokens;
}

/** The size (px) that `clamp(min, a px + b vw, max)` gives at a window `width` px wide. */
function at(value, width) {
  const match = value.match(/^clamp\(([\d.]+)px, ([\d.]+)px \+ ([\d.]+)vw, ([\d.]+)px\)$/);
  assert.ok(match, `a fluid size: ${value}`);
  const [min, intercept, slope, max] = match.slice(1).map(Number);
  return { size: Math.min(max, Math.max(min, intercept + (slope * width) / 100)), min, max };
}

// [token, its fixed desktop size in px, the page and the element that takes it]
const FLUID = [
  ['fs-display-fluid', 40, 'index.html', 'h1.main-header'],
  ['fs-h2-fluid', 23, 'pronunciation.html', '#output-row .block h1'],
  ['fs-h2-fluid', 23, 'pronguide.html', '#legend h2'],
  ['fs-typed-fluid', (16 * 4) / 3, 'pronunciation.html', '#input-wrapper #input'],
  ['fs-typed-fluid', (16 * 4) / 3, 'homophones.html', '#input-wrapper #input'],
  ['fs-sample-fluid', (14 * 4) / 3, 'popupdict.html', '#container #textfield'],
];

test('each fluid size is its fixed size at 1240 px and wider, a 1.15 scale at 360 px, linear between', () => {
  const t = designTokens();
  for (const [name, desktop] of FLUID) {
    const value = t[name];
    assert.ok(Math.abs(at(value, 1240).size - desktop) < 0.02, `${name} at 1240 px`);
    assert.ok(Math.abs(at(value, 1920).size - desktop) < 0.02, `${name} at 1920 px`);
    const { size, min, max } = at(value, 360);
    assert.ok(Math.abs(size - min) < 0.02, `${name}: the formula meets its minimum at 360 px (${size})`);
    assert.equal(at(value, 320).size, min, `${name} at 320 px`);
    assert.ok(Math.abs(max - desktop) < 0.01, `${name} max`);
    // Linear between the two ends: halfway in width is halfway in size.
    assert.ok(Math.abs(at(value, 800).size - (min + max) / 2) < 0.03, `${name} at 800 px`);
    // A narrow range keeps browser zoom working (WCAG 1.4.4): text still grows to at least 1.6x at 200 %.
    assert.ok(max / min <= 1.25, `${name}: ${max} / ${min}`);
  }
  // The headings at 360 px are the 1.15 scale's (16 x 1.15^n, rounded to the pixel).
  assert.equal(at(t['fs-display-fluid'], 360).min, Math.round(16 * 1.15 ** 5));
  assert.equal(at(t['fs-h2-fluid'], 360).min, Math.round(16 * 1.15 ** 2));
  // Typed text never drops under 16 px, where iOS Safari would zoom the page on focus.
  for (const name of ['fs-typed-fluid', 'fs-sample-fluid']) assert.ok(at(t[name], 0).size >= 16, name);
});

test("Classic's headings and typed text take the fluid sizes, on desktop and phone; controls keep fixed sizes", () => {
  const t = designTokens();
  for (const [name, , page, selector] of FLUID) {
    for (const options of [{}, viewport(390, { touch: true }), viewport(1280)]) {
      const window = builtPage(page);
      const element = window.document.querySelector(selector);
      assert.ok(element, `${page} ${selector}`);
      assert.equal(cascaded(window, element, 'font-size', options), t[name], `${page} ${selector}`);
    }
  }
  const pron = builtPage('pronunciation.html');
  const button = pron.document.querySelector('#toggle-row .button');
  assert.equal(cascaded(pron, button, 'font-size'), '16px');
  assert.equal(
    cascaded(pron, pron.document.querySelector('nav a'), 'font-size', viewport(390, { touch: true })),
    '13px'
  );
});

test('the looks keep their own sizes: no fluid rule reaches a page under a look', () => {
  const t = designTokens();
  const fluid = new Set(FLUID.map(([name]) => t[name]));
  for (const [, , page, selector] of FLUID) {
    for (const look of zdLook.LOOKS.map((entry) => entry.id).filter((id) => id !== 'classic')) {
      const window = builtPage(page);
      zdLook.apply(window.document.documentElement, look);
      const size = cascaded(window, window.document.querySelector(selector), 'font-size');
      assert.ok(!fluid.has(size), `${page} ${selector} under ${look}: ${size}`);
    }
  }
});
