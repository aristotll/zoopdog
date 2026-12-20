'use strict';

// The North to south look (L2, docs/2026-12-20-style-ideas-research.md; docs/look.md): the dialects as stations on
// one railway line in the page's own north-to-south order. The rules every look keeps (scoping, token contrast,
// the same elements in the same order, no hiding, phones, no network) are in test/look-styles.test.js.

const assert = require('node:assert/strict');
const test = require('node:test');
const zdLook = require('./support/zd-look.js');
const { builtPage } = require('./support/css-cascade');
const { lookValue, lookPage, ratio, rulesOf, tokens } = require('./support/look-rules');

const ID = 'northsouth';
const px = (value) => {
  assert.match(value || '', /^(?:-?\d+(?:\.\d+)?px|0)$/, `a px value: ${value}`);
  return parseFloat(value);
};

test('north to south: in the picker after Đông Hồ, and one step back to Classic', () => {
  const ids = zdLook.LOOKS.map((look) => look.id);
  assert.equal(ids[ids.indexOf('dongho') + 1], ID);
  assert.equal(zdLook.LOOKS.find((look) => look.id === ID).label, 'North to south');
  const { document } = builtPage('pronunciation.html');
  assert.ok(document.querySelector('[data-zd-look-control] select')); // options come from the registry at runtime
  zdLook.apply(document.documentElement, ID);
  assert.equal(document.documentElement.getAttribute('data-app-look'), ID);
  zdLook.apply(document.documentElement, 'classic');
  assert.equal(document.documentElement.getAttribute('data-app-look'), 'classic');
});

test("north to south: the pages already list the dialects north to south, so the line draws the page's own order", () => {
  for (const file of ['pronunciation.html', 'homophones.html']) {
    const { document } = builtPage(file);
    assert.deepEqual(
      Array.from(document.querySelectorAll('#output-row .block')).map((block) => block.getAttribute('dialect')),
      ['hanoi', 'quangnam', 'saigon'],
      file
    );
  }
});

test('north to south: each shown dialect is a station on the line; the line runs from the first station to the last', () => {
  const window = lookPage('pronunciation.html', ID);
  const blocks = Array.from(window.document.querySelectorAll('#output-row .block'));
  for (const block of blocks) {
    assert.equal(lookValue(block, 'background', { pseudo: '::before' }), 'var(--rail)');
    assert.equal(lookValue(block, 'height', { pseudo: '::before' }), '4px');
    const stop = block.querySelector('h1');
    assert.equal(lookValue(stop, 'border-radius', { pseudo: '::before' }), '50%');
    assert.equal(lookValue(stop, 'border', { pseudo: '::before' }), '4px solid var(--rail)');
    assert.equal(lookValue(stop, 'background', { pseudo: '::before' }), 'var(--stop)');
  }
  // The line starts at the first shown station's centre and ends at the last one's (stop: left 8 px, 20 px wide).
  const left = (block) => lookValue(block, 'left', { pseudo: '::before' });
  const right = (block) => lookValue(block, 'right', { pseudo: '::before' });
  assert.deepEqual(blocks.map(left), ['18px', '0', '0']);
  assert.deepEqual(blocks.map(right), ['0', '0', 'calc(100% - 18px)']);
  const stopLeft = px(lookValue(blocks[0].querySelector('h1'), 'left', { pseudo: '::before' }));
  const stopSize = px(lookValue(blocks[0].querySelector('h1'), 'width', { pseudo: '::before' }));
  assert.equal(stopLeft + stopSize / 2, 18);
  // Hà Nội switched off: Quảng Nam is the first station.
  blocks[0].classList.remove('on');
  assert.deepEqual(blocks.slice(1).map(left), ['18px', '0']);
  // One dialect shown: the line has no length (from its centre to its centre).
  blocks[2].classList.remove('on');
  assert.equal(left(blocks[1]), '18px');
  assert.equal(right(blocks[1]), 'calc(100% - 18px)');
});

test('north to south: on desktop the line runs across over the cards, never under a reading, and never breaks onto a second row', () => {
  const window = lookPage('pronunciation.html', ID);
  const row = window.document.querySelector('#output-row');
  const block = row.querySelector('.block');
  const line =
    px(lookValue(block, 'top', { pseudo: '::before' })) + px(lookValue(block, 'height', { pseudo: '::before' }));
  const name = lookValue(block.querySelector('h1'), 'padding').split(' ').map(px);
  assert.ok(line < name[0], `the line (to ${line} px) is above the station name (from ${name[0]} px)`);
  // The card keeps 30 px over its first row of words: a tone canvas reaches half a word above its word.
  assert.ok(px(lookValue(block.querySelector('.pron'), 'padding').split(' ')[0]) >= 30);
  assert.equal(lookValue(row, 'gap'), '0', 'no gap: the line is continuous');
  assert.equal(lookValue(row, 'flex-wrap'), 'nowrap');
  assert.equal(lookValue(block, 'min-width'), '0');
});

test('north to south: on phones the line runs down the left, the stations stacked, the cards clear of it', () => {
  const window = lookPage('pronunciation.html', ID);
  const blocks = Array.from(window.document.querySelectorAll('#output-row .block'));
  const phone = { phone: true, pseudo: '::before' };
  assert.equal(lookValue(blocks[1], 'width', phone), '4px');
  assert.equal(lookValue(blocks[1], 'height', phone), 'auto');
  const lineRight = px(lookValue(blocks[1], 'left', phone)) + px(lookValue(blocks[1], 'width', phone));
  assert.ok(
    lineRight < px(lookValue(blocks[1].querySelector('.pron'), 'margin-left', { phone: true })),
    'cards start right of the line'
  );
  assert.equal(lookValue(blocks[1], 'min-width', { phone: true }), '100%');
  // The line starts at the first station's centre (stop top 13 px, 20 px tall) and ends at the last one's.
  assert.equal(lookValue(blocks[0], 'top', phone), '23px');
  assert.equal(lookValue(blocks[2], 'bottom', phone), 'calc(100% - 23px)');
  assert.equal(px(lookValue(blocks[0].querySelector('h1'), 'top', phone)) + 10, 23);
});

test("north to south: the home page's start links are the stations of a short branch; the guide's sections are stations down the left", () => {
  const home = lookPage('index.html', ID);
  const [first, second] = Array.from(home.document.querySelectorAll('#get-started .cta-card'));
  for (const card of [first, second]) {
    assert.equal(lookValue(card, 'border-radius', { pseudo: '::before' }), '50%');
    assert.equal(lookValue(card, 'z-index', { pseudo: '::before' }), '1', 'the stop over the line');
  }
  assert.equal(lookValue(first, 'background', { pseudo: '::after' }), 'var(--rail)');
  assert.equal(lookValue(first, 'right', { pseudo: '::after' }), '-25px', 'across the gap and both card borders');
  assert.equal(lookValue(home.document.querySelector('#get-started'), 'gap'), '24px');
  assert.equal(lookValue(second, 'right', { pseudo: '::after' }), 'calc(100% - 20px)', 'ends at the second stop');
  // Phones: the branch runs down the left of the stacked cards, beside them, never over their text.
  for (const card of [first, second]) {
    assert.equal(lookValue(card, 'left', { phone: true, pseudo: '::after' }), '-26px');
    assert.equal(lookValue(card, 'width', { phone: true, pseudo: '::after' }), '4px');
    assert.ok(parseFloat(lookValue(card, 'margin-left', { phone: true })) > 26);
  }
  const guide = lookPage('pronguide.html', ID);
  const sections = Array.from(guide.document.querySelectorAll('#legend h2'));
  assert.ok(sections.length >= 4);
  for (const h2 of sections) assert.equal(lookValue(h2, 'border-radius', { pseudo: '::before' }), '50%');
  assert.equal(lookValue(sections[0], 'top', { pseudo: '::after' }), '42px', 'the line starts at the first station');
  assert.equal(lookValue(sections[1], 'top', { pseudo: '::after' }), '0');
  assert.equal(lookValue(guide.document.querySelector('#legend dl'), 'border-left'), '4px solid var(--rail)');
});

test('north to south: the line and the stops are 3:1 graphics on every surface; the look does not move', () => {
  const t = tokens(ID);
  for (const surface of ['bg', 'surface', 'surface2', 'tint'])
    assert.ok(ratio(t.rail, t[surface]) >= 3, `rail on ${surface}`);
  assert.ok(ratio(t.rail, t.stop) >= 3, "the stop's ring against its white centre");
  for (const rule of rulesOf(ID)) {
    for (const property of ['animation', 'animation-name', 'transition', 'transform']) {
      assert.equal(rule.style.getPropertyValue(property), '', `${rule.selector} { ${property} }`);
    }
  }
});
