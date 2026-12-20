'use strict';

// D3, joined tone letters (docs/2026-12-20-style-ideas-research.md): the IPA line should show a tone such as
// ˧˩˦ as one contour glyph. The check of the font (below) found this is already so: the shipped Charis SIL joins
// the five Chao tone letters in its `ccmp` feature, which browsers apply by default, and every IPA line already
// names Charis SIL first. So D3 ships as these guards, which fail if a change breaks the joining: another face
// first on an IPA line, a look that tracks the IPA line (letter-spacing pulls the joined pieces apart), or a
// stylesheet that turns `ccmp` off.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const zdLook = require('./support/zd-look.js');
const { builtPage, cascaded } = require('./support/css-cascade');
const { woffTables, glyphIds, readGsub } = require('./support/woff-tables');

const root = path.join(__dirname, '..');
const CHARIS = path.join(root, 'zd-extension/css/fonts/CharisSIL-R.woff');
const TONE_LETTERS = [0x02e5, 0x02e6, 0x02e7, 0x02e8, 0x02e9]; // ˥ ˦ ˧ ˨ ˩
const LOOKS = zdLook.LOOKS.map((look) => look.id);
const PHONE = { media: (text) => /max-width:\s*700px/.test(text) };

test('the shipped Charis SIL joins tone letters in ccmp: each letter takes a contour form chosen by its neighbour', () => {
  const tables = woffTables(CHARIS);
  const ids = glyphIds(tables.cmap, TONE_LETTERS);
  const letters = TONE_LETTERS.map((cp) => ids.get(cp));
  assert.ok(
    letters.every((gid) => gid > 0),
    `every tone letter has a glyph: ${letters}`
  );
  const { features, lookups } = readGsub(tables.GSUB);
  const ccmp = new Set(features.filter((feature) => feature.tag === 'ccmp').flatMap((feature) => feature.lookups));
  assert.ok(ccmp.size > 0, 'a ccmp feature');
  // The chained-context lookups of ccmp whose input is a tone letter, and the single substitutions they call.
  const forms = new Set();
  for (const index of ccmp) {
    for (const sub of lookups[index].subtables) {
      if (!sub.input || !sub.input.some((glyphs) => letters.every((gid) => glyphs.includes(gid)))) continue;
      for (const record of sub.records) {
        for (const nested of lookups[record.lookup].subtables) {
          if (lookups[record.lookup].type !== 1 || !nested.map) continue;
          const targets = letters.map((gid) => (nested.map.get(gid) || [])[0]);
          if (targets.every((gid, n) => gid && gid !== letters[n])) forms.add(targets.join(','));
        }
      }
    }
  }
  // One set of contour forms per level of the following letter (five), each different from the plain letters.
  assert.ok(forms.size >= 5, `${forms.size} contour form sets`);
});

/** The nearest author value of an inherited `property` on `element` or above it, or null. */
function inherited(window, element, property, options) {
  for (let node = element; node && node.nodeType === 1; node = node.parentElement) {
    const value = cascaded(window, node, property, options);
    if (value) return value;
  }
  return null;
}

/** homophones.html under `look` with one IPA line in the Hà Nội block, as js/zd-pron.js writes it. */
function homophonesWithIpa(look) {
  const window = builtPage('homophones.html');
  zdLook.apply(window.document.documentElement, look);
  for (const block of Array.from(window.document.querySelectorAll('#output-row .block'))) block.classList.add('on');
  window.document
    .querySelector('.block[dialect="hanoi"] .pron')
    .insertAdjacentHTML('beforeend', '<div class="ipa">tʰəwŋ˧˩˦</div>');
  return window;
}

test('the homophones IPA line is set in Charis SIL, untracked, in Classic and in every look, desktop and phone', () => {
  for (const look of LOOKS) {
    for (const options of [{}, PHONE]) {
      const window = homophonesWithIpa(look);
      const ipa = window.document.querySelector('.ipa');
      const where = `${look}${options.media ? ' phone' : ''}`;
      assert.match(
        inherited(window, ipa, 'font-family', options) || '',
        /^"Charis SIL", "CharisSILW"/,
        `${where}: font`
      );
      const spacing = inherited(window, ipa, 'letter-spacing', options);
      assert.ok(spacing === null || /^(?:normal|0(?:px|em)?)$/.test(spacing), `${where}: letter-spacing ${spacing}`);
    }
  }
  // The page loads the face it names (a local WOFF, no network).
  assert.match(
    fs.readFileSync(path.join(root, 'homophones.html'), 'utf8'),
    /href="zd-extension\/css\/fonts\/fonts\.css"/
  );
});

test('the hover IPA of each word and the Workspace IPA lines are set in Charis SIL too', () => {
  const window = builtPage('pronunciation.html');
  window.document
    .querySelector('.block[dialect="hanoi"] .pron')
    .insertAdjacentHTML(
      'beforeend',
      '<div><div class="zoopdog-word" tone="˧˩˦"><div class="source-ipa">ʔa˧˩˦</div></div></div>'
    );
  assert.match(
    cascaded(window, window.document.querySelector('.source-ipa'), 'font-family') || '',
    /^"Charis SIL", "CharisSILW"/
  );
  const board = builtPage('workspace.html');
  board.document.body.insertAdjacentHTML(
    'beforeend',
    '<div class="zd-ws-ipa"><div class="ipa">ʔa˧˩˦</div></div><div class="zd-ws-homophones"><div class="ipa">ʔa˧˩˦</div></div>'
  );
  for (const ipa of Array.from(board.document.querySelectorAll('.ipa'))) {
    const font = cascaded(board, ipa, 'font-family') || cascaded(board, ipa, 'font') || '';
    assert.match(font, /"Charis SIL", "CharisSILW"/, ipa.parentElement.className);
    assert.doesNotMatch(font, /^[^"]*"(?!Charis)/, `${ipa.parentElement.className}: Charis first`);
    const spacing = inherited(board, ipa, 'letter-spacing');
    assert.ok(
      spacing === null || /^(?:normal|0(?:px|em)?)$/.test(spacing),
      `${ipa.parentElement.className}: letter-spacing ${spacing}`
    );
  }
});

test('no stylesheet turns ccmp off or asks for speed over shaping', () => {
  const sheets = [
    ...fs
      .readdirSync(path.join(root, 'css'))
      .filter((file) => file.endsWith('.css'))
      .map((file) => `css/${file}`),
    ...fs
      .readdirSync(path.join(root, 'zd-extension/css'))
      .filter((file) => file.endsWith('.css'))
      .map((file) => `zd-extension/css/${file}`),
  ];
  assert.ok(sheets.length >= 6, sheets.join(' '));
  for (const sheet of sheets) {
    const css = fs.readFileSync(path.join(root, sheet), 'utf8');
    assert.doesNotMatch(css, /["']ccmp["']\s*(?:0|off)/, sheet);
    assert.doesNotMatch(css, /text-rendering:\s*optimizeSpeed/i, sheet);
    assert.doesNotMatch(css, /font-variant-ligatures:\s*none/i, sheet);
  }
});
