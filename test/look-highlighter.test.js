'use strict';

// The Highlighter look (R4, docs/2026-12-20-style-ideas-research.md "2026-12-23 round"; docs/look.md): headings
// swiped with a slanted fluorescent marker band across their lower half, one marker per dialect, the chosen switch
// ringed by a hand-drawn loop. The rules every look keeps are in test/look-styles.test.js.

const assert = require('node:assert/strict');
const test = require('node:test');
const zdLook = require('./support/zd-look.js');
const { builtPage } = require('./support/css-cascade');
const { lookValue, lookPage, ratio, tokens } = require('./support/look-rules');

const ID = 'highlighter';
const band = (mark) =>
  `linear-gradient(178deg, transparent 0, transparent 52%, var(--${mark}) 52%, var(--${mark}) 90%, transparent 90%)`;

test('highlighter: in the picker after Gạch bông, and one step back to Classic', () => {
  const ids = zdLook.LOOKS.map((look) => look.id);
  assert.equal(ids[ids.indexOf('gachbong') + 1], ID);
  assert.equal(zdLook.LOOKS[ids.indexOf(ID)].label, 'Highlighter');
  const { document } = builtPage('pronguide.html');
  zdLook.apply(document.documentElement, ID);
  zdLook.apply(document.documentElement, 'classic');
  assert.equal(document.documentElement.getAttribute('data-app-look'), 'classic');
});

test('highlighter: each dialect heading is swiped with its own marker, cloned onto every wrapped line', () => {
  const { document } = lookPage('pronunciation.html', ID);
  const marks = Object.fromEntries(
    Array.from(document.querySelectorAll('#output-row .block')).map((block) => [
      block.getAttribute('dialect'),
      lookValue(block.querySelector('h1'), 'background'),
    ])
  );
  assert.deepEqual(marks, { hanoi: band('mark1'), quangnam: band('mark2'), saigon: band('mark3') });
  const heading = document.querySelector('#output-row .block h1');
  assert.equal(lookValue(heading, 'display'), 'inline');
  assert.equal(lookValue(heading, 'box-decoration-break'), 'clone');
  assert.equal(lookValue(heading, '-webkit-box-decoration-break'), 'clone');
  // The IPA line is a blue marker panel.
  document.querySelector('.block .pron').insertAdjacentHTML('beforeend', '<div class="ipa">ʔɓa˧˥</div>');
  assert.equal(lookValue(document.querySelector('.ipa'), 'background'), 'var(--mark4)');
});

test('highlighter: the home title, the key phrase, the guide headings and the popup headword are swiped too', () => {
  const home = lookPage('index.html', ID).document;
  assert.equal(lookValue(home.querySelector('h1.main-header'), 'background'), band('mark1'));
  assert.equal(lookValue(home.querySelector('p.subtitle .emph'), 'background'), band('mark3'));
  assert.equal(lookValue(home.querySelector('.cta-card.primary .cta-title'), 'background'), band('mark1'));
  assert.equal(lookValue(home.querySelector('.cta-card:not(.primary) .cta-title'), 'background'), band('mark2'));
  const guide = lookPage('pronguide.html', ID).document;
  assert.equal(lookValue(guide.querySelector('#legend h2'), 'background'), band('mark1'));
  const frame = builtPage('zd-extension/frame.html').document;
  zdLook.apply(frame.documentElement, ID);
  frame.body.insertAdjacentHTML('beforeend', '<div id="zoopdog-popup-body"><h1>chào</h1><ul><li>hello</li></ul></div>');
  assert.equal(lookValue(frame.querySelector('#zoopdog-popup-body h1'), 'background'), band('mark1'));
});

test('highlighter: the chosen switch is ringed by a hand-drawn loop; ink reads on every marker', () => {
  const { document } = lookPage('pronunciation.html', ID);
  const on = document.querySelector('#toggle-row .button');
  on.classList.add('on');
  assert.equal(lookValue(on, 'border-radius'), '255px 15px 225px 15px / 15px 225px 15px 255px');
  assert.equal(lookValue(on, 'border'), '2px solid var(--accent)');
  const t = tokens(ID);
  for (const mark of ['mark1', 'mark2', 'mark3', 'mark4']) assert.ok(ratio(t.text, t[mark]) >= 7, mark);
  assert.ok(ratio(t.accent, t.surface) >= 4.5, 'ballpoint links');
});
