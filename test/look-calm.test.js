'use strict';

// The Calm reading look (A1, docs/2026-12-20-style-ideas-research.md; docs/look.md): cream page, 18 px text, 1.5
// leading, +0.035 em tracking, flush left, lines of 66 characters or fewer, no italics; GOV.UK's yellow focus with
// an ink bar. The rules every look keeps are in test/look-styles.test.js.

const assert = require('node:assert/strict');
const test = require('node:test');
const zdLook = require('./support/zd-look.js');
const { builtPage, cascaded, splitSelectors } = require('./support/css-cascade');
const { lookValue, lookPage, ratio, rulesOf, tokens } = require('./support/look-rules');

const ID = 'calm';

test('calm reading: in the picker after North to south, and one step back to Classic', () => {
  const ids = zdLook.LOOKS.map((look) => look.id);
  assert.equal(ids[ids.indexOf('northsouth') + 1], ID);
  assert.equal(zdLook.LOOKS.find((look) => look.id === ID).label, 'Calm reading');
  const { document } = builtPage('index.html');
  assert.ok(document.querySelector('[data-zd-look-control] select')); // options come from the registry at runtime
  zdLook.apply(document.documentElement, ID);
  zdLook.apply(document.documentElement, 'classic');
  assert.equal(document.documentElement.getAttribute('data-app-look'), 'classic');
});

test('calm reading: 18 px text, 1.5 leading, +0.035 em tracking in a local sans with Vietnamese; 17 px on phones', () => {
  for (const file of ['index.html', 'pronunciation.html', 'pronguide.html', 'popupdict.html']) {
    const body = lookPage(file, ID).document.body;
    assert.equal(lookValue(body, 'font-size'), '18px', file);
    assert.equal(lookValue(body, 'line-height'), '1.5', file);
    assert.equal(lookValue(body, 'letter-spacing'), '0.035em', file);
    assert.match(lookValue(body, 'font-family'), /^Verdana, "Noto Sans", "DejaVu Sans"/, file);
    assert.equal(lookValue(body, 'font-size', { phone: true }), '17px', file);
  }
  // Local faces only: no @font-face or web font anywhere in look.css (test/look-styles.test.js); none named here
  // is a web font the site would have to fetch.
  for (const rule of rulesOf(ID))
    assert.doesNotMatch(rule.style.getPropertyValue('font-family'), /Atkinson|Lexend|OpenDyslexic/, rule.selector);
});

test("calm reading: no italics: every element is upright, the subtitle, the hint, the guide's note and the popup's headword included", () => {
  // The real cascade (the pages' own rules too): those italics are set with id selectors.
  const upright = (window, element) =>
    assert.equal(cascaded(window, element, 'font-style'), 'normal', element.outerHTML.slice(0, 60));
  const home = lookPage('index.html', ID);
  upright(home, home.document.querySelector('p.subtitle:not([lang])'));
  const page = lookPage('pronunciation.html', ID);
  page.document.querySelector('.block .pron').insertAdjacentHTML('beforeend', '<p class="empty-hint">Type above</p>');
  upright(page, page.document.querySelector('.empty-hint'));
  const guide = lookPage('pronguide.html', ID);
  upright(guide, guide.document.querySelector('#legend dl .note'));
  const frame = lookPage('zd-extension/frame.html', ID);
  frame.document.querySelector('#zoopdog-popup-body').innerHTML =
    '<div class="zd-definition"><h1>ba lê</h1><ul><li><span class="zoopdog-headword">ba lê</span> ballet</li></ul></div>';
  upright(frame, frame.document.querySelector('.zoopdog-headword'));
  // ... and in Classic they are italic, so the look is what straightens them.
  const classic = builtPage('pronguide.html');
  assert.equal(cascaded(classic, classic.document.querySelector('#legend dl .note'), 'font-style'), 'italic');
  for (const rule of rulesOf(ID)) assert.notEqual(rule.style.getPropertyValue('font-style'), 'italic', rule.selector);
});

test('calm reading: flush left and one measure (66 characters or fewer) for running text', () => {
  const home = lookPage('index.html', ID);
  assert.equal(lookValue(home.document.querySelector('#container'), 'text-align'), 'left');
  assert.equal(lookValue(home.document.querySelector('#container > p.subtitle'), 'max-width'), '66ch');
  const page = lookPage('pronunciation.html', ID);
  assert.equal(lookValue(page.document.querySelector('#output-row .block h1'), 'text-align'), 'left');
  const guide = lookPage('pronguide.html', ID);
  assert.equal(lookValue(guide.document.querySelector('#legend h2'), 'text-align'), 'left');
  for (const selector of ['#legend dl > dd', '#legend dl > p.note'])
    assert.equal(lookValue(guide.document.querySelector(selector), 'max-width'), '66ch', selector);
  const demo = lookPage('popupdict.html', ID);
  for (const selector of ['#container #instructions', '#container #textfield'])
    assert.equal(lookValue(demo.document.querySelector(selector), 'max-width'), '66ch', selector);
  assert.equal(lookValue(demo.document.querySelector('#container #textfield'), 'text-align'), 'left');
});

test('calm reading: the phoneme chips and the IPA line keep their own spacing (untracked)', () => {
  const page = lookPage('homophones.html', ID);
  page.document
    .querySelector('.block .pron')
    .insertAdjacentHTML('beforeend', '<div class="ipa">ʔa˧˩˦</div><div class="zoopdog-word" tone="˧"></div>');
  for (const selector of ['.ipa', '.zoopdog-word'])
    assert.equal(lookValue(page.document.querySelector(selector), 'letter-spacing'), '0', selector);
  const guide = lookPage('pronguide.html', ID);
  assert.equal(lookValue(guide.document.querySelector('.single-phoneme'), 'letter-spacing'), '0');
});

test('calm reading: focus is a yellow fill with an ink bar on links and buttons, a yellow ring with an ink edge on fields', () => {
  const t = tokens(ID);
  assert.ok(ratio(t.focus, t['focus-fill']) >= 4.5, 'ink text on the yellow fill');
  // The bar, not the yellow, is what shows on every surface.
  for (const surface of ['bg', 'surface', 'surface2', 'tint'])
    assert.ok(ratio(t.focus, t[surface]) >= 3, `ink bar on ${surface}`);
  assert.ok(ratio(t['focus-fill'], t.accent) >= 3, 'the yellow fill on the blue primary card and chosen switches');
  const page = lookPage('pronunciation.html', ID);
  const link = page.document.querySelector('nav a');
  const button = page.document.querySelector('#toggle-row .button');
  const field = page.document.querySelector('#input-wrapper #input');
  const focused = (element, property) => {
    let value = null;
    for (const rule of rulesOf(ID)) {
      for (const selector of splitSelectors(rule.selector)) {
        if (!selector.endsWith(':focus-visible')) continue;
        const plain = selector.replace(/:focus-visible$/, '').replace(/\s$/, ' *');
        if (!element.matches(plain)) continue;
        if (rule.style.getPropertyValue(property)) value = rule.style.getPropertyValue(property).trim();
      }
    }
    return value;
  };
  for (const element of [link, button]) {
    assert.equal(focused(element, 'background-color'), 'var(--focus-fill)');
    assert.equal(focused(element, 'color'), 'var(--focus)');
  }
  assert.match(focused(button, 'box-shadow'), /0 4px var\(--focus\)/);
  assert.equal(focused(field, 'outline'), '3px solid var(--focus-fill)');
  assert.equal(focused(field, 'box-shadow'), 'inset 0 0 0 2px var(--focus)');
  assert.equal(focused(field, 'background-color'), 'var(--surface)', 'what is typed keeps its background');
  // A chosen switch still says it is chosen while focused: an inset ring in the accent.
  button.classList.add('on');
  assert.match(focused(button, 'box-shadow'), /^inset 0 0 0 3px var\(--accent\)/);
});

test('calm reading: no motion', () => {
  for (const rule of rulesOf(ID)) {
    for (const property of ['animation', 'animation-name', 'transition', 'transform']) {
      assert.equal(rule.style.getPropertyValue(property), '', `${rule.selector} { ${property} }`);
    }
  }
});
