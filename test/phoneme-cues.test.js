'use strict';

// Pattern-coded phonemes (docs/2026-12-20-style-ideas-research.md, C3): besides its fill colour, a transition
// vowel's chip has a dotted line under it and a long vowel's or long ending's chip a double line, in one ink,
// so the encoding no longer rests on hue alone. The line is an inline bottom border: outside the letters, no
// width or height added, on the chips only (never on the letter overlay the tone drawing clones).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');
// @ts-ignore -- no types for stylus
const stylus = require('stylus');
const zdLook = require('./support/zd-look.js');
const { cascaded, builtPage, contrastRatio, parseColor } = require('./support/css-cascade');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const CUE_INK = '#4a4440';

// A word as zd-pron-core.js writes it (onset, transition vowel, long vowel, long ending, short vowel), with the
// letter overlay drawTone's drawGradients adds: a clone of .phonemes with the class blank-bg.
const WORD = `<div class='zoopdog-word' tone='˧˥'><div class='phonemes'><span class='phonemic-unit consonant'>k</span><span class='phonemic-unit glide'>w</span><span class='phonemic-unit long-vowel'>aː</span><span class='phonemic-unit short-vowel'>ă</span><span class='phonemic-unit long-consonant consonant'>ŋ</span></div><div class='source-word'>x</div></div>`;
const EXPECTED = {
  consonant: '4px solid transparent',
  glide: `4px dotted ${CUE_INK}`,
  'long-vowel': `4px double ${CUE_INK}`,
  'short-vowel': '4px solid transparent',
  'long-consonant': `4px double ${CUE_INK}`,
};

/** The chips of the first word put into `container` of a built page, with its overlay. */
function chips(window, container) {
  const host = window.document.querySelector(container);
  assert.ok(host, container);
  host.insertAdjacentHTML('beforeend', WORD);
  const word = host.querySelector('.zoopdog-word:last-child') || host.lastElementChild;
  const overlay = word.querySelector('.phonemes').cloneNode(true);
  overlay.classList.add('blank-bg');
  word.appendChild(overlay);
  return {
    units: Array.from(word.querySelectorAll('.phonemes:not(.blank-bg) .phonemic-unit')),
    overlay: Array.from(overlay.querySelectorAll('.phonemic-unit')),
  };
}

const kind = (unit) =>
  ['glide', 'long-vowel', 'long-consonant', 'short-vowel'].find((name) => unit.classList.contains(name)) || 'consonant';

const PLACES = [
  ['pronunciation.html', '#output-row .block .pron'],
  ['homophones.html', '#output-row .block .pron'],
  ['pronguide.html', '#legend dl dt'],
  ['zd-extension/frame.html', 'body'],
];

test('a transition vowel has a dotted line, a long vowel or long ending a double line, in Classic and every look', () => {
  for (const [page, container] of PLACES) {
    for (const look of zdLook.LOOKS.map((entry) => entry.id)) {
      const window = builtPage(page);
      zdLook.apply(window.document.documentElement, look);
      if (page !== 'pronguide.html' && page !== 'zd-extension/frame.html') {
        for (const block of Array.from(window.document.querySelectorAll('#output-row .block')))
          block.classList.add('on');
      }
      const { units, overlay } = chips(window, container);
      for (const unit of units) {
        const value = cascaded(window, unit, 'border-bottom');
        assert.equal(value, EXPECTED[kind(unit)], `${page} ${look}: ${kind(unit)} chip`);
        // The fill stops above the strip, so the line is on the page, not on the chip's colour; !important
        // outranks the inline gradient drawGradients puts on a transition vowel.
        assert.equal(cascaded(window, unit, 'background-clip'), 'padding-box', `${page} ${look}: ${kind(unit)} clip`);
      }
      const glide = units.find((unit) => kind(unit) === 'glide');
      glide.style.background = 'linear-gradient(to right, rgb(1, 2, 3) 0%, rgb(4, 5, 6) 100%)';
      assert.equal(cascaded(window, glide, 'background-clip'), 'padding-box', `${page} ${look}: inline gradient`);
      // The overlay of white letters is a clone: it must stay without a line, or it would draw a second one.
      for (const unit of overlay)
        assert.equal(cascaded(window, unit, 'border-bottom'), null, `${page} ${look}: overlay`);
    }
  }
});

test('the Workspace (which loads zd-pron.css) has the same cues', () => {
  const css = read('zd-extension/css/zd-pron.css') + read('css/workspace.css');
  const dom = new JSDOM(
    `<!doctype html><html data-zd-page="workspace"><head><style>${css}</style></head><body><div class="zd-ws-reading"></div></body></html>`
  );
  const { units } = chips(dom.window, '.zd-ws-reading');
  for (const unit of units) assert.equal(cascaded(dom.window, unit, 'border-bottom'), EXPECTED[kind(unit)], kind(unit));
});

test("the cue adds no width or height: only a bottom border (and the fill's clip), on the chip spans, which are inline", () => {
  const { document } = new JSDOM(`<style>${read('zd-extension/css/zd-pron.css')}</style>`).window;
  const rules = Array.from(document.styleSheets[0].cssRules).filter(
    (rule) =>
      rule.selectorText && /\.phonemic-unit/.test(rule.selectorText) && rule.style.getPropertyValue('border-bottom')
  );
  assert.equal(rules.length, 4);
  for (const rule of rules) {
    assert.deepEqual(
      Array.from(rule.style).filter((name) => !name.startsWith('border-bottom') && name !== 'background-clip'),
      [],
      rule.selectorText
    );
    assert.match(
      rule.selectorText,
      /\.phonemes:not\(\.blank-bg\) \.phonemic-unit(?:\.(?:glide|long-vowel|long-consonant))?$/
    );
  }
  const window = builtPage('pronunciation.html');
  const { units } = chips(window, '#output-row .block .pron');
  for (const unit of units) assert.equal(cascaded(window, unit, 'display'), 'inline');
});

test('the cue ink reads against every surface the chips sit on (3:1, a graphic): Classic, the looks, the Workspace', () => {
  const ink = parseColor(CUE_INK);
  const tokens = {};
  for (const [, name, value] of read('css/design.styl').matchAll(/^\$([a-z0-9-]+) = (#[0-9A-Fa-f]{6})/gm))
    tokens[name] = value;
  assert.equal(tokens['cue-ink'].toLowerCase(), CUE_INK);
  const surfaces = [tokens['page-tool'], tokens.sunken, tokens.surface, tokens.paper, tokens.page, '#ECE2D0'];
  const looks = read('css/look.css');
  for (const [, block] of looks.matchAll(/html\[data-app-look="[a-z]+"\] \{([^}]*)\}/g)) {
    for (const name of ['bg', 'surface', 'surface2', 'tint']) {
      const match = block.match(new RegExp(`--${name}: (#[0-9A-Fa-f]{6})`));
      if (match) surfaces.push(match[1]);
    }
  }
  assert.ok(surfaces.length > 30, `${surfaces.length} surfaces`);
  for (const surface of surfaces) assert.ok(contrastRatio(ink, parseColor(surface)) >= 3, `${CUE_INK} on ${surface}`);
});

test('$phoneme-cues is the switch: `none` emits no cue rule, so going back is one line', async () => {
  const source = read('zd-extension/css/zd-pron.styl').replace(
    /^@import '\.\.\/\.\.\/css\/design'$/m,
    (line) => `${line}\n$phoneme-cues = none`
  );
  const css = await new Promise((resolve, reject) =>
    stylus(source)
      .set('filename', path.join(root, 'zd-extension/css/zd-pron.styl'))
      .render((error, out) => (error ? reject(error) : resolve(out)))
  );
  assert.doesNotMatch(css, /border-bottom: 4px (?:dotted|double|solid)|background-clip/);
  assert.match(read('zd-extension/css/zd-pron.css'), /border-bottom: 4px dotted #4a4440/);
});

test('the notation guide says what the lines mean, in words', () => {
  const guide = read('pronguide.html');
  assert.match(guide, /A long vowel has a double line under it\./);
  assert.match(guide, /with a double line under them/);
  assert.match(guide, /the dotted line under them/);
});
