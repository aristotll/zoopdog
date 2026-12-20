'use strict';

// The 2026-12-20 looks (docs/2026-12-20-style-ideas-research.md; docs/look.md): Specimen (T1) with the tone
// hues (C2), Exhibit (T3) and Đông Hồ (C1). The shared rules every look keeps (scoping, contrast of the
// token pairs, the same elements in the same order, no hiding, phones, no network url()) are in
// test/look-styles.test.js, which runs over every registered look; this file checks what each of these
// looks claims to draw.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const zlib = require('node:zlib');
const { JSDOM } = require('jsdom');
const zdLook = require('./support/zd-look.js');
const { tones } = require('../zd-extension/js/zd-pron-data.js');
const {
  cascaded,
  builtPage,
  contrastRatio,
  parseColor,
  splitSelectors,
  specificity,
} = require('./support/css-cascade');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const LOOK_CSS = read('css/look.css');
const PHONE = { media: (text) => /max-width:\s*700px/.test(text) };
const NEW_LOOKS = ['specimen', 'exhibit', 'dongho'];

/** {token: value} of one look's token block in css/look.css. */
function tokens(id) {
  const block = LOOK_CSS.match(new RegExp(`html\\[data-app-look="${id}"\\] \\{([^}]*)\\}`));
  assert.ok(block, id);
  return Object.fromEntries(
    [...block[1].matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map((match) => [match[1], match[2].trim()])
  );
}
const ratio = (a, b) => contrastRatio(parseColor(a), parseColor(b));

/** A built page under `look`, its dialect blocks shown as the page script shows them. */
function page(file, look, html) {
  const window = builtPage(file);
  zdLook.apply(window.document.documentElement, look);
  for (const block of Array.from(window.document.querySelectorAll('#output-row .block'))) block.classList.add('on');
  if (html) window.document.querySelector(html[0]).insertAdjacentHTML('beforeend', html[1]);
  return window;
}

/** Each style rule of look.css: {selector, style, media}. */
function lookRules() {
  const { document } = new JSDOM(`<style>${LOOK_CSS}</style>`).window;
  const rules = [];
  const visit = (list, media) => {
    for (const rule of Array.from(list)) {
      if (rule.selectorText) rules.push({ selector: rule.selectorText, style: rule.style, media });
      else if (rule.cssRules && rule.media) visit(rule.cssRules, rule.media.mediaText);
      else if (rule.cssRules && rule.conditionText) visit(rule.cssRules, rule.conditionText);
    }
  };
  visit(document.styleSheets[0].cssRules, '');
  return rules;
}

/**
 * The winning value of `property` on `element` among look.css's rules for the element itself (not its
 * ::before / ::after, which css-cascade's cascaded() folds in), screen rules plus the phone block when
 * `phone`. Page rules are left out: a look's scoped rule outranks them, and this is what the look sets.
 */
function lookValue(element, property, phone = false) {
  let best = null;
  lookRules().forEach((rule, order) => {
    if (rule.media && !(phone && /max-width:\s*700px/.test(rule.media))) return;
    const value = rule.style.getPropertyValue(property);
    if (!value) return;
    for (const selector of splitSelectors(rule.selector)) {
      if (/::?(?:before|after|first-letter)/.test(selector) || !element.matches(selector)) continue;
      const spec = specificity(selector);
      const candidate = { value: value.trim(), spec, order };
      const wins =
        !best || spec[0] - best.spec[0] || spec[1] - best.spec[1] || spec[2] - best.spec[2] || order - best.order;
      if (!best || wins > 0) best = candidate;
    }
  });
  return best ? best.value : null;
}

test('the 2026-12-20 looks are in the picker, after the earlier ones, and switch back to Classic in one step', () => {
  const ids = zdLook.LOOKS.map((look) => look.id);
  assert.deepEqual(ids.slice(ids.indexOf('press') + 1, ids.indexOf('press') + 1 + NEW_LOOKS.length), NEW_LOOKS);
  for (const id of NEW_LOOKS) {
    const { document } = builtPage('pronunciation.html');
    assert.ok(document.querySelector('[data-zd-look-control] select'), id); // options come from the registry at runtime
    zdLook.apply(document.documentElement, id);
    assert.equal(document.documentElement.getAttribute('data-app-look'), id);
    zdLook.apply(document.documentElement, 'classic');
    assert.equal(document.documentElement.getAttribute('data-app-look'), 'classic');
  }
});

test('none of the 2026-12-20 looks moves: no animation or transition, nothing to switch off for reduced motion', () => {
  for (const rule of lookRules()) {
    if (!NEW_LOOKS.some((id) => rule.selector.includes(`data-app-look="${id}"`))) continue;
    for (const property of ['animation', 'animation-name', 'transition', 'transform']) {
      assert.equal(rule.style.getPropertyValue(property), '', `${rule.selector} { ${property} }`);
    }
  }
});

// -- Specimen (T1)

/** The OpenType feature tags of a WOFF 1.0 font's GSUB table. */
function gsubFeatures(file) {
  const data = fs.readFileSync(file);
  assert.equal(data.toString('latin1', 0, 4), 'wOFF');
  const count = data.readUInt16BE(12);
  for (let i = 0; i < count; i += 1) {
    const at = 44 + i * 20;
    if (data.toString('latin1', at, at + 4) !== 'GSUB') continue;
    const offset = data.readUInt32BE(at + 4);
    const compressed = data.readUInt32BE(at + 8);
    const original = data.readUInt32BE(at + 12);
    const raw = data.subarray(offset, offset + compressed);
    const table = compressed === original ? raw : zlib.inflateSync(raw);
    const list = table.readUInt16BE(6);
    const features = table.readUInt16BE(list);
    return Array.from({ length: features }, (_, n) => table.toString('latin1', list + 2 + n * 6, list + 6 + n * 6));
  }
  return [];
}

test('specimen: the shipped Charis SIL has the Vietnamese-style diacritics feature the look turns on (cv75)', () => {
  const features = gsubFeatures(path.join(root, 'zd-extension/css/fonts/CharisSIL-R.woff'));
  assert.ok(features.includes('cv75'), features.join(' '));
  assert.match(LOOK_CSS, /font-feature-settings: "cv75" 1/);
  // Local only: the look names the families fonts.css already declares and fetches nothing itself.
  assert.match(read('zd-extension/css/fonts/fonts.css'), /font-family: "CharisSILW";\s*src: url\(CharisSIL-R\.woff\)/);
});

test('specimen: the Vietnamese is set in Charis at display sizes, the English stays a small sans caption', () => {
  const cases = [
    ['pronunciation.html', '#input-wrapper #input', 40],
    ['pronunciation.html', '#output-row .block h1', 24],
    ['index.html', '#container > h1.main-header', 104],
    ['popupdict.html', '#container #textfield', 22],
    ['pronguide.html', '#legend h2', 36],
    ['zd-extension/frame.html', '#zoopdog-popup-body', null],
  ];
  for (const [file, selector, size] of cases) {
    if (!size) continue;
    const window = page(file, 'specimen');
    const element = window.document.querySelector(selector);
    assert.match(lookValue(element, 'font-family'), /^"Charis SIL", "CharisSILW", "Noto Serif"/, `${file} ${selector}`);
    assert.equal(lookValue(element, 'font-size'), `${size}px`, `${file} ${selector}`);
    // ... and the look's rule is the one the page ends up with (the dialect name has a ::before number,
    // which cascaded() would fold in).
    if (!/block h1$/.test(selector))
      assert.equal(cascaded(window, element, 'font-size'), `${size}px`, `${file} ${selector}`);
  }
  for (const [file, selector] of [
    ['pronunciation.html', '#input-wrapper #input'],
    ['pronunciation.html', '#output-row .block h1'],
    ['popupdict.html', '#container #textfield'],
  ]) {
    const window = page(file, 'specimen');
    assert.equal(
      lookValue(window.document.querySelector(selector), 'font-feature-settings'),
      '"cv75" 1',
      `${file} ${selector}`
    );
  }
  const window = page('pronunciation.html', 'specimen');
  const button = window.document.querySelector('#toggle-row .button');
  assert.match(cascaded(window, button, 'font-family'), /^"Fira Sans"/);
  assert.equal(cascaded(window, button, 'font-size'), '13px');
  // Phones: smaller display sizes, one column on the index.
  const phone = page('pronunciation.html', 'specimen');
  assert.equal(cascaded(phone, phone.document.querySelector('#input-wrapper #input'), 'font-size', PHONE), '28px');
  const home = page('index.html', 'specimen');
  assert.equal(
    cascaded(home, home.document.querySelector('#get-started'), 'grid-template-columns', PHONE),
    'minmax(0, 1fr)'
  );
});

test("specimen: the dialects are numbered specimen rows (a counter from the page's own order); the guide's symbols an even grid", () => {
  const window = page('pronunciation.html', 'specimen');
  const row = window.document.querySelector('#output-row');
  const block = row.querySelector('.block.on');
  assert.equal(cascaded(window, row, 'counter-reset'), 'zd-specimen');
  assert.equal(cascaded(window, block, 'counter-increment'), 'zd-specimen');
  const number = lookRules().find((rule) => /specimen.*#output-row \.block h1::before/.test(rule.selector));
  assert.equal(number.style.getPropertyValue('content'), 'counter(zd-specimen)');
  const guide = page('pronguide.html', 'specimen');
  const symbol = guide.document.querySelector('#legend dl > dt .single-phoneme');
  assert.equal(cascaded(guide, symbol, 'min-width'), '2.4em');
  assert.equal(cascaded(guide, symbol, 'text-align'), 'center');
  // The chips keep their own colours (semantic), as in every look.
  for (const property of ['background', 'background-color', 'color'])
    assert.equal(lookValue(symbol, property), null, property);
});

// -- Tone hues (C2), inside Specimen

const TONE_NAMES = { '‾': 'ngang', '\\': 'huyen', '/': 'sac', '?': 'hoi', '~': 'nga', '.': 'nang' };

/** The tone bar under a word whose tone value is `value`, in the Specimen look on the pronunciation page. */
function toneBar(value) {
  const window = page('pronunciation.html', 'specimen', [
    '#output-row .block .pron',
    `<div class="zoopdog-word"><div class="phonemes"></div></div>`,
  ]);
  const word = window.document.querySelector('.zoopdog-word');
  word.setAttribute('tone', value);
  const style = (property) => cascaded(window, word, property, { pseudo: '::after' });
  return { window, word, style };
}

/** The ::after rules of the specimen look that match `word`, last wins (as the cascade orders them here). */
function afterStyle(window, word, property) {
  let value = null;
  for (const rule of lookRules()) {
    for (const selector of splitSelectors(rule.selector)) {
      if (!selector.endsWith('::after') || !selector.includes('"specimen"')) continue;
      if (!word.matches(selector.replace(/::after$/, ''))) continue;
      const declared = rule.style.getPropertyValue(property);
      if (declared) value = declared;
    }
  }
  return value;
}

test("tone hues: every tone of every dialect gets its tone's bar; merged tones share one by their value alone", () => {
  const sp = tokens('specimen');
  for (const [mark, byDialect] of Object.entries(tones)) {
    const name = TONE_NAMES[mark];
    for (const [dialect, value] of Object.entries(byDialect)) {
      const { window, word } = toneBar(value);
      const background = afterStyle(window, word, 'background');
      assert.ok(background, `${name} ${dialect} ${value}: a bar`);
      assert.equal(afterStyle(window, word, 'content'), '""');
      // Quảng Nam and Sài Gòn say ngã as hỏi (the same tone letters), so the bar is hỏi's.
      const expected = name === 'nga' && dialect !== 'hanoi' ? 'hoi' : name;
      assert.match(background, new RegExp(`var\\(--hue-${expected}\\)`), `${name} ${dialect} ${value}: ${background}`);
      assert.ok(sp[`hue-${expected}`], expected);
    }
  }
  // A toneless word (the guide's length examples) has none.
  const { window, word } = toneBar('');
  assert.equal(afterStyle(window, word, 'content'), null);
});

test('tone hues: six patterns, one per tone, so the tone never rests on hue alone', () => {
  const patterns = new Map();
  for (const [mark, byDialect] of Object.entries(tones)) {
    const { window, word } = toneBar(byDialect.hanoi);
    const pattern = `${afterStyle(window, word, 'height')} ${afterStyle(window, word, 'background')}`.replace(
      /var\(--hue-[a-z]+\)/g,
      'HUE'
    );
    patterns.set(TONE_NAMES[mark], pattern);
  }
  assert.equal(new Set(patterns.values()).size, 6, [...patterns].join('\n'));
});

/** OKLab lightness of an sRGB hex colour. */
function oklabL(hex) {
  const [r, g, b] = parseColor(hex).map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
}

test('tone hues: one lightness for all six (OKLCH L 0.52), each a 3:1 graphic on every Specimen surface', () => {
  const sp = tokens('specimen');
  const hues = ['ngang', 'huyen', 'sac', 'hoi', 'nga', 'nang'].map((name) => sp[`hue-${name}`]);
  assert.equal(new Set(hues).size, 6);
  for (const hue of hues) {
    assert.ok(Math.abs(oklabL(hue) - 0.52) < 0.01, `${hue}: L ${oklabL(hue).toFixed(3)}`);
    for (const surface of ['bg', 'surface', 'surface2', 'tint'])
      assert.ok(ratio(hue, sp[surface]) >= 3, `${hue} on ${surface}`);
  }
});

test('tone hues: only in Specimen; the bar is a pseudo-element under the word, so the tone canvas measures the same word', () => {
  for (const rule of lookRules()) {
    if (!/\.zoopdog-word\[tone/.test(rule.selector)) continue;
    for (const selector of splitSelectors(rule.selector)) {
      assert.match(
        selector,
        /^html\[data-app-look="specimen"\] \.zoopdog-word\[tone[^\]]*\](?::not\(\[tone=""\]\))?::after$/,
        selector
      );
    }
    for (const property of ['margin', 'padding', 'border', 'width', 'display'])
      assert.equal(rule.style.getPropertyValue(property), '', `${rule.selector} { ${property} }`);
  }
  const base = lookRules().find((rule) => /\[tone\]:not\(\[tone=""\]\)::after$/.test(rule.selector));
  assert.equal(base.style.getPropertyValue('position'), 'absolute');
  // In Classic and the other looks no rule draws it.
  for (const look of zdLook.LOOKS.map((entry) => entry.id).filter((id) => id !== 'specimen')) {
    const window = builtPage('pronunciation.html');
    zdLook.apply(window.document.documentElement, look);
    window.document
      .querySelector('#output-row .block .pron')
      .insertAdjacentHTML('beforeend', '<div class="zoopdog-word" tone="˧˥"></div>');
    assert.equal(afterStyle(window, window.document.querySelector('.zoopdog-word'), 'content'), null, look);
  }
});

// -- Exhibit (T3)

test('exhibit: every result is a white label panel, its title over a hairline; flush left, sans, no shadows', () => {
  const window = page('pronunciation.html', 'exhibit');
  const block = window.document.querySelector('#output-row .block.on');
  const title = block.querySelector('h1');
  assert.equal(lookValue(block, 'background'), 'var(--surface)');
  assert.equal(lookValue(block, 'border'), '1px solid var(--line)');
  assert.equal(lookValue(block, 'border-radius'), '0');
  assert.equal(lookValue(title, 'border-bottom'), '1px solid var(--text)');
  assert.equal(lookValue(title, 'text-align'), 'left');
  const guide = page('pronguide.html', 'exhibit');
  assert.equal(lookValue(guide.document.querySelector('#legend h2'), 'border-bottom'), '1px solid var(--text)');
  const frame = page('zd-extension/frame.html', 'exhibit');
  frame.document.querySelector('#zoopdog-popup-body').innerHTML =
    '<div class="zd-definition"><h1 lang="vi">đi</h1><ul><li>to go</li></ul></div>';
  assert.equal(
    lookValue(frame.document.querySelector('#zoopdog-popup-body h1'), 'border-bottom'),
    '1px solid var(--text)'
  );
  // Sans throughout, no double rules or shadows (which would make it Press or Glass).
  for (const rule of lookRules().filter((entry) => entry.selector.includes('"exhibit"'))) {
    assert.doesNotMatch(
      rule.style.getPropertyValue('font-family'),
      /(?<!sans-)serif\b|Charis|Noto Serif/,
      rule.selector
    );
    for (const name of ['border', 'border-top', 'border-bottom'])
      assert.doesNotMatch(rule.style.getPropertyValue(name), /double/, rule.selector);
    assert.doesNotMatch(rule.style.getPropertyValue('box-shadow'), /\d+px \d+px [1-9]/, rule.selector);
  }
});

test("exhibit: the home page is the room's wall text, flush left; the credits a small tombstone line", () => {
  const home = page('index.html', 'exhibit');
  const container = home.document.querySelector('#container');
  assert.equal(lookValue(container, 'text-align'), 'left');
  assert.equal(lookValue(home.document.querySelector('#container > h1.main-header'), 'font-size'), '60px');
  assert.equal(lookValue(home.document.querySelector('#container > h1.main-header'), 'font-size', true), '42px');
  assert.equal(lookValue(home.document.querySelector('#get-started'), 'grid-template-columns'), '1fr 1fr');
  assert.equal(lookValue(home.document.querySelector('#get-started'), 'grid-template-columns', true), 'minmax(0, 1fr)');
  const footer = home.document.querySelector('footer > div');
  assert.equal(lookValue(footer, 'font-size'), '12px');
  assert.equal(lookValue(footer, 'text-align'), 'left');
  assert.equal(lookValue(footer, 'border-top'), '1px solid var(--line)');
});

// -- Đông Hồ (C1)

test('dongho: the woodblock inks keep text readable; yellow, green and rose are only fills under charcoal ink', () => {
  const t = tokens('dongho');
  for (const fill of ['ochre', 'leaf', 'rose', 'tint', 'surface', 'bg', 'surface2'])
    assert.ok(ratio(t.ink, t[fill]) >= 4.5, `ink on ${fill}`);
  assert.ok(ratio(t['on-accent'], t.accent) >= 4.5, 'paper-white on the earth-red band and headings');
  for (const bg of ['bg', 'surface', 'surface2']) assert.ok(ratio(t.ink, t[bg]) >= 3, `printed outline on ${bg}`);
  for (const rule of lookRules().filter((entry) => entry.selector.includes('"dongho"'))) {
    assert.doesNotMatch(
      rule.style.getPropertyValue('color'),
      /--(?:ochre|leaf|rose)\b/,
      `${rule.selector}: a fill colour as text`
    );
    // The second outline is never a text effect.
    assert.equal(rule.style.getPropertyValue('text-shadow'), '', rule.selector);
  }
  // Where a fill is used, the text on it is charcoal ink (or the accent's paper white on red).
  const window = page('pronunciation.html', 'dongho');
  const fills = { hanoi: 'var(--leaf)', quangnam: 'var(--rose)', saigon: 'var(--ochre)' };
  for (const [dialect, fill] of Object.entries(fills)) {
    const title = window.document.querySelector(`.block[dialect="${dialect}"] h1`);
    assert.equal(lookValue(title, 'background'), fill, dialect);
    assert.equal(lookValue(title, 'color'), 'var(--ink)', dialect);
  }
  const button = window.document.querySelector('#toggle-row .button');
  assert.equal(lookValue(button, 'background'), 'var(--ochre)');
  assert.equal(lookValue(button, 'color'), 'var(--ink)');
});

test('dongho: thick printed outlines on the panes; a 1 px second outline off register behind headings only', () => {
  const window = page('pronunciation.html', 'dongho');
  for (const selector of ['#input-wrapper #input', '#output-row .block.on']) {
    assert.equal(lookValue(window.document.querySelector(selector), 'border'), '2px solid var(--ink)', selector);
  }
  // The look picker's own arrow (.zd-site-look::after, shared by every non-Classic look) is not Đông Hồ's.
  const offsets = lookRules().filter(
    (entry) =>
      entry.selector.includes('"dongho"') && /::after/.test(entry.selector) && !entry.selector.includes('.zd-site-look')
  );
  assert.equal(offsets.length, 1);
  const [offset] = offsets;
  assert.equal(offset.style.getPropertyValue('border'), '1px solid var(--accent)');
  assert.equal(offset.style.getPropertyValue('content'), '""');
  for (const selector of splitSelectors(offset.selector))
    assert.match(selector, /(?:\bh1|\bh2)(?:\.main-header)?::after$/, selector);
  // Offset 3 px down and right, the same size as the heading: never over the readings below it (their pane
  // has 12 px or more of padding above them).
  assert.deepEqual(
    ['top', 'left', 'right', 'bottom'].map((name) => offset.style.getPropertyValue(name)),
    ['3px', '3px', '-3px', '-3px']
  );
  // Its headings are positioned, so the frame stays with them.
  for (const [file, selector] of [
    ['pronunciation.html', '#output-row .block h1'],
    ['pronguide.html', '#legend h2'],
    ['index.html', '#container > h1.main-header'],
  ]) {
    const doc = page(file, 'dongho');
    assert.equal(lookValue(doc.document.querySelector(selector), 'position'), 'relative', `${file} ${selector}`);
  }
});

test('dongho: the shell-paper sparkle is an inline SVG at 5 % ink or less, on the page and the frame', () => {
  const textures = lookRules().filter(
    (entry) =>
      entry.selector.includes('"dongho"') && /data:image\/svg\+xml/.test(entry.style.getPropertyValue('background'))
  );
  assert.equal(textures.length, 2);
  for (const { selector, style } of textures) {
    const svg = decodeURIComponent(
      style.getPropertyValue('background').match(/url\("?data:image\/svg\+xml,([^"]*)"?\)/)[1]
    );
    assert.ok(Number(svg.match(/<rect[^>]*opacity='([\d.]+)'/)[1]) <= 0.05, selector);
    assert.match(style.getPropertyValue('background'), /, var\(--bg\)$/, selector);
  }
});
