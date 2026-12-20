'use strict';

// The Chunky look (P1, docs/2026-12-20-style-ideas-research.md; docs/look.md): round, thick shapes; pressable
// things stand on a 4 px ledge and drop onto it when pressed; nothing under #output-row moves. The rules every
// look keeps (the press motion's limits and its reduced-motion switch included) are in test/look-styles.test.js.

const assert = require('node:assert/strict');
const test = require('node:test');
const zdLook = require('./support/zd-look.js');
const { builtPage, splitSelectors } = require('./support/css-cascade');
const { lookRules, lookValue, lookPage, ratio, rulesOf, tokens } = require('./support/look-rules');

const ID = 'chunky';

/** The value the look gives `element` in its :active state (last :active rule that matches wins). */
function pressed(element, property) {
  let value = null;
  for (const rule of rulesOf(ID)) {
    for (const selector of splitSelectors(rule.selector)) {
      if (!selector.endsWith(':active') || !element.matches(selector.replace(/:active$/, ''))) continue;
      if (rule.style.getPropertyValue(property)) value = rule.style.getPropertyValue(property).trim();
    }
  }
  return value;
}

test('chunky: in the picker after Calm reading, and one step back to Classic', () => {
  const ids = zdLook.LOOKS.map((look) => look.id);
  assert.equal(ids[ids.indexOf('calm') + 1], ID);
  const { document } = builtPage('pronguide.html');
  assert.ok(document.querySelector('[data-zd-look-control] select')); // options come from the registry at runtime
  zdLook.apply(document.documentElement, ID);
  zdLook.apply(document.documentElement, 'classic');
  assert.equal(document.documentElement.getAttribute('data-app-look'), 'classic');
});

test('chunky: the dialect switches, nav links, start links and Retry stand on a 4 px ledge and drop onto it when pressed', () => {
  const page = lookPage('pronunciation.html', ID);
  const home = lookPage('index.html', ID);
  const demo = lookPage('popupdict.html', ID);
  const pressables = [
    page.document.querySelector('#toggle-row .button'),
    page.document.querySelector('nav a'),
    home.document.querySelector('#get-started .cta-card'),
    home.document.querySelector('#get-started .cta-card.primary'),
    demo.document.querySelector('#container #dictionary-retry'),
  ];
  for (const element of pressables) {
    const where = element.outerHTML.slice(0, 60);
    assert.match(lookValue(element, 'box-shadow'), /^0 4px 0 var\(--ledge(?:-soft)?\)$/, where);
    assert.equal(pressed(element, 'transform'), 'translateY(4px)', where);
    assert.match(pressed(element, 'box-shadow'), /^0 0 0 var\(--ledge(?:-soft)?\)$/, where);
    assert.match(lookValue(element, 'transition'), /^transform 0\.08s ease-out, box-shadow 0\.08s ease-out$/, where);
  }
  // A chosen switch stands on the darker ledge.
  const on = page.document.querySelector('#toggle-row .button');
  on.classList.add('on');
  assert.equal(lookValue(on, 'box-shadow'), '0 4px 0 var(--ledge)');
  assert.equal(lookValue(on, 'background'), 'var(--accent)');
});

test('chunky: nothing under #output-row moves; Show all there has a static ledge', () => {
  for (const rule of rulesOf(ID)) {
    if (!rule.selector.includes('#output-row')) continue;
    for (const property of ['transition', 'transform', 'animation'])
      assert.equal(rule.style.getPropertyValue(property), '', `${rule.selector} { ${property} }`);
  }
  const page = lookPage('homophones.html', ID);
  page.document
    .querySelector('.block .pron')
    .insertAdjacentHTML('beforeend', '<button class="show-all">Show all</button>');
  const showAll = page.document.querySelector('.show-all');
  assert.equal(lookValue(showAll, 'box-shadow'), '0 4px 0 var(--ledge)');
  assert.equal(pressed(showAll, 'transform'), null);
  // The press is switched off with every other motion under reduced motion.
  const reduce = lookRules().find(
    (rule) =>
      rule.media === '(prefers-reduced-motion: reduce)' &&
      splitSelectors(rule.selector).includes(`html[data-app-look="${ID}"] *`)
  );
  assert.ok(reduce);
  assert.equal(reduce.style.getPropertyValue('transition'), 'none');
});

test('chunky: round, thick shapes: big radii and 2 px outlines on cards and controls, static 6 px ledges under cards', () => {
  const page = lookPage('pronunciation.html', ID);
  const block = page.document.querySelector('#output-row .block.on');
  assert.equal(lookValue(block, 'border-radius'), '24px');
  assert.equal(lookValue(block, 'border'), '2px solid var(--line)');
  assert.equal(lookValue(block, 'box-shadow'), '0 6px 0 var(--ledge-soft)');
  assert.ok(parseFloat(lookValue(page.document.querySelector('#toggle-row .button'), 'border-radius')) >= 14);
  assert.ok(parseFloat(lookValue(page.document.querySelector('#input-wrapper #input'), 'border-radius')) >= 18);
  const guide = lookPage('pronguide.html', ID);
  assert.equal(lookValue(guide.document.querySelector('#legend dl'), 'border-radius'), '24px');
});

test("chunky: bright but light; ink text on each dialect's tint, white on the green and its ledge", () => {
  const t = tokens(ID);
  for (const fill of ['sky', 'sun', 'coral', 'tint', 'surface2', 'bg'])
    assert.ok(ratio(t.text, t[fill]) >= 4.5, `text on ${fill}`);
  assert.ok(ratio(t['on-accent'], t.accent) >= 4.5);
  assert.ok(ratio(t.ledge, t.bg) >= 3, 'the chosen ledge reads on the page');
  const page = lookPage('pronunciation.html', ID);
  const names = Object.fromEntries(
    Array.from(page.document.querySelectorAll('#output-row .block')).map((block) => [
      block.getAttribute('dialect'),
      lookValue(block.querySelector('h1'), 'background'),
    ])
  );
  assert.deepEqual(names, { hanoi: 'var(--sky)', quangnam: 'var(--sun)', saigon: 'var(--coral)' });
  // Light only: every token is a light colour but the green, its ledge, and the texts.
  for (const [name, value] of Object.entries(t)) {
    if (['text', 'muted', 'accent', 'ledge', 'control-line', 'focus'].includes(name)) continue;
    assert.ok(ratio(value, '#000000') >= 10, `--${name} ${value} is light`);
  }
});
