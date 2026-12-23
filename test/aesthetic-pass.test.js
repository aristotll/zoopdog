'use strict';

// Aesthetic pass (docs/2026-12-18-aesthetic-pass.md; owner 2026-12-18: "improve the visual pleasure and ui
// asetical", "this is a feature request"). Classic gets a design system (css/design.styl): these tests check
// that its tokens exist and are used, that the palette meets WCAG on the new surfaces, that the new rules
// reach Classic only (the looks are untouched), that motion only runs for readers who did not ask for less
// and never under the generators' #output-row, and that nothing is fetched.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const zdLook = require('node:vm').runInNewContext(
  fs.readFileSync(path.join(__dirname, '../zd-extension/js/zd-looks.js'), 'utf8') + '\nzdLooks;'
);
const {
  viewport,
  cascaded,
  builtPage,
  documentWithCss,
  elementContrast,
  contrastRatio,
  parseColor,
  splitSelectors,
} = require('./support/css-cascade');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const CLASSIC = ':where(html:not([data-app-look]), html[data-app-look="classic"])';
const SITE_PAGES = [
  'index.html',
  'popupdict.html',
  'pronunciation.html',
  'homophones.html',
  'pronguide.html',
  'zd-extension/frame.html',
];
const SHEETS = [
  'css/style.css',
  'css/pronunciation.css',
  'zd-extension/css/zd-pron.css',
  'zd-extension/css/zoopdog-frame.css',
];
const LOOKS = zdLook.options.map((look) => look.id).filter((id) => id !== 'classic');

/** {name: value} of the `$name = value` lines of css/design.styl. */
function designTokens() {
  const tokens = {};
  for (const [, name, value] of read('css/design.styl').matchAll(/^\$([a-z0-9-]+) = (.+?)\s*(?:\/\/.*)?$/gm))
    tokens[name] = value;
  return tokens;
}

/** Every style rule of a CSS text with the media condition it sits in ('' for none). */
function rules(css) {
  const { document } = new JSDOM(`<style>${css}</style>`).window;
  const list = [];
  const visit = (items, media) => {
    for (const rule of Array.from(items)) {
      if (rule.selectorText) list.push({ selector: rule.selectorText, style: rule.style, media });
      else if (rule.cssRules && rule.media) visit(rule.cssRules, rule.media.mediaText);
    }
  };
  visit(document.styleSheets[0].cssRules, '');
  return list;
}

test('the design tokens exist: palette, type scale, spacing, radius, elevation and motion', () => {
  const t = designTokens();
  for (const name of [
    'page',
    'page-top',
    'page-tool',
    'surface',
    'paper',
    'sunken',
    'ink',
    'muted',
    'accent',
    'accent-hi',
    'accent-lo',
    'plum',
    'plum-hi',
    'plum-lo',
    'tint-accent',
    'tint-plum',
    'hairline',
    'control-line',
    'focus',
  ]) {
    assert.match(t[name] || '', /^#[0-9A-Fa-f]{6}$/, name);
  }
  // A 1.2 type scale from the 16 px body.
  const px = (name) => parseFloat(t[name]);
  assert.equal(px('fs-body'), 16);
  for (const [name, steps] of [
    ['fs-h3', 1],
    ['fs-h2', 2],
    ['fs-display', 5],
  ]) {
    assert.ok(Math.abs(px(name) - 16 * 1.2 ** steps) <= 1, `${name} ${t[name]}`);
  }
  // A 4 / 8 spacing rhythm.
  assert.deepEqual(['s1', 's2', 's3', 's4', 's5', 's6', 's7'].map(px), [4, 8, 12, 16, 24, 32, 48]);
  assert.deepEqual(['radius-chip', 'radius-card', 'radius-pill'].map(px), [4, 12, 999]);
  assert.match(read('css/metrics.styl'), /\$radius-control = 6px/);
  for (const name of ['shadow-1', 'shadow-2', 'shadow-3'])
    assert.match(t[name], /^0 \d+px \d+px rgba\(43, 38, 34, 0\.\d+\), 0 /, name);
  assert.ok(parseFloat(t['t-press']) >= 100 && parseFloat(t['t-hover']) <= 200, 'short motion');
  // Every Stylus sheet of the website and the frame imports the tokens.
  for (const file of [
    'css/style.styl',
    'css/pronunciation.styl',
    'zd-extension/css/zd-pron.styl',
    'zd-extension/css/zoopdog-frame.styl',
  ]) {
    assert.match(read(file), /@import (?:design|'\.\.\/\.\.\/css\/design')/, file);
  }
});

test('the palette meets WCAG on the new surfaces: text 4.5:1, control borders and focus 3:1', () => {
  const t = designTokens();
  const surfaces = ['page', 'page-top', 'page-tool', 'surface', 'paper', 'sunken'];
  const failing = [];
  const check = (fg, bg, min) => {
    const ratio = contrastRatio(parseColor(t[fg]), parseColor(t[bg]));
    if (ratio < min) failing.push(`${fg} on ${bg}: ${ratio.toFixed(2)}`);
  };
  for (const bg of surfaces) {
    for (const fg of ['ink', 'muted', 'accent', 'plum', 'focus']) check(fg, bg, 4.5);
    check('control-line', bg, 3);
  }
  for (const fg of ['ink', 'muted', 'accent', 'accent-lo']) check(fg, 'tint-accent', 4.5);
  check('plum', 'tint-plum', 4.5);
  check('surface', 'accent', 4.5);
  check('surface', 'accent-hi', 4.5);
  check('surface', 'accent-lo', 4.5);
  check('page', 'plum-hi', 4.5);
  check('page', 'plum-lo', 4.5);
  assert.deepEqual(failing, []);
});

test('every rule of this round reaches Classic only: no look sees it, every page in Classic does', () => {
  const layer = SHEETS.flatMap((file) => rules(read(file)).map((rule) => ({ ...rule, file }))).filter((rule) =>
    rule.selector.includes(CLASSIC)
  );
  assert.ok(layer.length > 60, `${layer.length} Classic rules`);
  for (const rule of layer) {
    for (const selector of splitSelectors(rule.selector))
      assert.ok(selector.startsWith(CLASSIC), `${rule.file}: ${selector}`);
  }
  const selectors = layer
    .flatMap((rule) => splitSelectors(rule.selector))
    .map((selector) => selector.replace(/::?(?:before|after|marker)\b/g, ''));
  let reached = 0;
  for (const page of SITE_PAGES) {
    const classic = builtPage(page).document;
    reached += selectors.filter((selector) => classic.querySelector(selector)).length;
    for (const look of LOOKS) {
      const { document } = builtPage(page);
      zdLook.paint(document.documentElement, look);
      const leaking = selectors.filter((selector) => document.querySelector(selector));
      assert.deepEqual(leaking, [], `${page} ${look}`);
    }
  }
  assert.ok(reached > 40, `Classic selectors that reach the pages: ${reached}`);
  // The html background goes on html itself (a :where() rule would lose to the plain html rule).
  for (const file of ['css/style.css', 'css/pronunciation.css'])
    assert.match(
      read(file),
      /html:not\(\[data-app-look\]\),\s*html\[data-app-look="classic"\] \{\s*background-color: #/,
      file
    );
});

test('motion: every new transition runs only under prefers-reduced-motion: no-preference, never under #output-row', () => {
  for (const file of SHEETS) {
    for (const rule of rules(read(file)).filter((r) => r.selector.includes(CLASSIC))) {
      const transition = rule.style.getPropertyValue('transition');
      const moving =
        (transition && transition !== 'none') ||
        rule.style.getPropertyValue('animation') ||
        rule.style.getPropertyValue('transform');
      if (!moving) continue;
      assert.match(rule.media, /prefers-reduced-motion:\s*no-preference/, `${file}: ${rule.selector}`);
      assert.doesNotMatch(rule.selector, /#output-row/, `${file}: ${rule.selector}`);
      assert.doesNotMatch(`${transition} ${rule.style.getPropertyValue('transform')}`, /rotate|scale/, rule.selector);
    }
  }
  // Classic's older transitions on the elements this round restyles are switched off outside that block.
  const index = builtPage('index.html');
  assert.equal(cascaded(index, index.document.querySelector('#get-started .cta-card'), 'transition'), 'none');
  assert.equal(cascaded(index, index.document.querySelector('footer a'), 'transition'), 'none');
  const pron = builtPage('pronunciation.html');
  assert.equal(cascaded(pron, pron.document.querySelector('#toggle-row .button'), 'transition'), 'none');
  // ... and back with the reader's consent.
  const noPreference = { media: (text) => /no-preference/.test(text) };
  assert.match(
    cascaded(pron, pron.document.querySelector('#toggle-row .button'), 'transition', noPreference),
    /background-color 160ms/
  );
  // The userscripts: the popup's and the -local buttons' transitions are behind the same query; the toast's
  // fade is the only older one (it has its own reduce rule).
  for (const file of ['scripts/userscript/popupdict.css', 'scripts/userscript/popupdict-local.css']) {
    for (const rule of rules(read(file))) {
      if (!rule.style.getPropertyValue('transition') && !rule.style.getPropertyValue('transform')) continue;
      if (
        rule.selector === '.zd-toast' ||
        (rule.media === '' && /translateX\(-50%\)/.test(rule.style.getPropertyValue('transform')))
      )
        continue;
      if (/reduce/.test(rule.media)) continue;
      assert.match(rule.media, /no-preference/, `${file}: ${rule.selector}`);
    }
  }
  const toggle = read('scripts/userscript/nom-ruby-lifecycle.js');
  const css = toggle.slice(
    toggle.indexOf("'button { position: fixed;"),
    toggle.indexOf("].join('\\n')", toggle.indexOf("'button { position: fixed;"))
  );
  const motion = css.indexOf("'@media (prefers-reduced-motion: no-preference) {'");
  assert.ok(motion > 0, 'the 喃 toggle has a no-preference block');
  assert.doesNotMatch(css.slice(0, motion), /transition/);
  assert.match(css.slice(motion), /transition: opacity 160ms/);
});

test('nothing is fetched: no network url() in the restyled sheets, the tokens or the userscript CSS', () => {
  for (const file of [
    ...SHEETS,
    'css/design.styl',
    'scripts/userscript/popupdict.css',
    'scripts/userscript/popupdict-local.css',
  ]) {
    const css = read(file);
    for (const [, url] of css.matchAll(/url\(\s*["']?([^"')]*)/g)) {
      // The site's Fira Sans, served from this repository (css/fonts.styl; the test below).
      if (/^fonts\/FiraSans-[\w-]+\.woff2$/.test(url) && file === 'css/style.css') continue;
      assert.match(url, /^(?:data:|\.\.\/img\/)/, `${file}: ${url}`);
    }
  }
  assert.doesNotMatch(read('css/design.styl'), /url\(|@import|@font-face/);
  assert.doesNotMatch(read('zd-extension/css/zd-pron.css'), /@import|@font-face/);
});

test('Fira Sans is served from this repository: every face has its file, and no sheet or page asks Google', () => {
  const css = read('css/style.css');
  const files = [...css.matchAll(/url\("(fonts\/[^"]+)"\)/g)].map((match) => match[1]);
  assert.equal(files.length, 9, 'three faces in three subsets');
  for (const file of files)
    assert.equal(
      fs
        .readFileSync(path.join(root, 'css', file))
        .subarray(0, 4)
        .toString(),
      'wOF2',
      file
    );
  for (const file of ['css/style.css', 'zd-extension/css/zoopdog.css', 'index.html'])
    assert.doesNotMatch(read(file), /fonts\.(?:googleapis|gstatic)\.com/, file);
});

test('Classic uses the tokens: the new surfaces, fields, headers and shadows are on the pages', () => {
  const t = designTokens();
  const lower = (name) => t[name].toLowerCase();
  const index = builtPage('index.html');
  const $ = (window, selector) => window.document.querySelector(selector);
  assert.match(cascaded(index, $(index, 'body'), 'background-image'), /linear-gradient/);
  assert.equal(cascaded(index, $(index, 'body'), 'color'), lower('ink'));
  assert.match(
    cascaded(index, $(index, 'nav'), 'background-image'),
    new RegExp(`${lower('plum-hi')}.*${lower('plum-lo')}`)
  );
  assert.equal(cascaded(index, $(index, 'footer > div'), 'background-color'), lower('paper'));
  // Fluid since 2026-12-20 (T4, test/fluid-type.test.js): the display size is reached at 1240 px and wider.
  assert.match(
    cascaded(index, $(index, 'h1.main-header'), 'font-size'),
    new RegExp(`^clamp\\(.*, ${t['fs-display']}\\)$`)
  );
  assert.equal(cascaded(index, $(index, '#get-started .cta-card'), 'border-radius'), t['radius-card']);

  const demo = builtPage('popupdict.html');
  const field = $(demo, '#textfield');
  assert.match(cascaded(demo, field, 'border'), new RegExp(`^1px solid ${lower('control-line')}$`));
  assert.equal(cascaded(demo, field, 'border-radius'), t['radius-card']);
  assert.match(cascaded(demo, field, 'box-shadow'), /0 8px 20px/);
  assert.equal(cascaded(demo, $(demo, '#instructions'), 'background-color'), lower('paper'));

  const pron = builtPage('pronunciation.html');
  assert.equal(cascaded(pron, $(pron, 'body'), 'background-color'), lower('page-tool'));
  assert.equal(cascaded(pron, $(pron, '#output-row'), 'background'), 'transparent');
  assert.equal(cascaded(pron, $(pron, '#output-row .block .pron'), 'background-color'), lower('sunken'));
  assert.match(
    cascaded(pron, $(pron, '#output-row .block h1'), 'font-size'),
    new RegExp(`^clamp\\(.*, ${t['fs-h2']}\\)$`)
  );
  const guide = builtPage('pronguide.html');
  assert.equal(cascaded(guide, $(guide, '#legend dl'), 'background-color'), lower('sunken'));
  assert.equal(cascaded(guide, $(guide, '#legend dd'), 'max-width'), '68ch');
  // The morning round's sizes are untouched by the layer.
  assert.equal(cascaded(pron, $(pron, '#toggle-row .button'), 'min-height'), '32px');
  assert.equal(cascaded(pron, $(pron, '#toggle-row .button'), 'min-height', viewport(390, { touch: true })), '44px');
  assert.equal(cascaded(pron, $(pron, '#toggle-row .button'), 'border-radius'), '6px');
});

test('Classic contrast on the new surfaces, measured on the pages (text 4.5:1, field and button borders 3:1)', () => {
  const failing = [];
  const pair = (window, label, selector, min = 4.5) => {
    const element = window.document.querySelector(selector);
    assert.ok(element, `${label}: ${selector}`);
    const ratio = elementContrast(window, element);
    if (ratio < min) failing.push(`${label}: ${ratio.toFixed(2)}`);
  };
  const border = (window, label, selector, bgSelector) => {
    const element = window.document.querySelector(selector);
    const value = cascaded(window, element, 'border-color') || cascaded(window, element, 'border');
    const on = cascaded(window, window.document.querySelector(bgSelector), 'background-color');
    const ratio = contrastRatio(parseColor(value), parseColor(on));
    if (ratio < 3) failing.push(`${label} border: ${ratio.toFixed(2)}`);
  };
  const index = builtPage('index.html');
  pair(index, 'footer text', 'footer p');
  pair(index, 'footer link', 'footer a');
  pair(index, 'English tagline', 'p.subtitle:not([lang])');
  pair(index, 'demo card text', '#get-started .cta-card:not(.primary) .cta-text');
  pair(index, 'install card text', '#get-started .cta-card.primary .cta-text');
  const demo = builtPage('popupdict.html');
  pair(demo, 'instructions', '#instructions > div');
  pair(demo, 'key cap', '#instructions .key');
  pair(demo, 'sample text', '#textfield');
  pair(demo, 'sample credit', '#textcredit');
  pair(demo, 'dialect menu', '#dialect-menu');
  for (const state of ['', 'ready-current', 'ready-stale', 'unavailable']) {
    demo.document.getElementById('dictionary-status').dataset.state = state;
    pair(demo, `status ${state || 'checking'}`, '#dictionary-status');
  }
  border(demo, 'sample text box', '#textfield', 'body');
  border(demo, 'dialect menu', '#dialect-menu', '#instructions');
  border(demo, 'key cap', '#instructions .key', '#instructions');
  const homophones = builtPage('homophones.html');
  homophones.document.querySelector('.pron').innerHTML =
    '<div class="total">179 homophones</div><p class="homophone">a</p><p class="homophone">b</p>' +
    '<p class="empty-hint">x</p><button type="button" class="show-all">Show all 179</button>';
  pair(homophones, 'count pill', '.total');
  pair(homophones, 'homophone row', 'p.homophone');
  pair(homophones, 'empty hint', 'p.empty-hint');
  pair(homophones, 'show all', '.show-all');
  pair(homophones, 'inactive toggle', '#toggle-row .button');
  border(homophones, 'inactive toggle', '#toggle-row .button', 'body');
  border(homophones, 'text box', '#input', 'body');
  const guide = builtPage('pronguide.html');
  pair(guide, 'guide note', '#legend .note');
  pair(guide, 'guide description', '#legend dd');
  pair(guide, 'guide row label', '#legend dl label');
  const frame = builtPage('zd-extension/frame.html');
  frame.document.getElementById('zoopdog-popup-body').innerHTML =
    '<div class="zd-definition"><h1>hạnh phúc</h1>' +
    '<ul><li><span class="zoopdog-pos">adj</span> happy</li></ul></div>';
  pair(frame, 'frame sense', '#zoopdog-popup-body li');
  pair(frame, 'frame part of speech', '.zoopdog-pos');
  const popup = documentWithCss(
    '<div id="zoopdog-userscript-popup"><div id="zoopdog-userscript-popup-body"><div class="zd-definition">' +
      '<h1>hạnh phúc</h1><ul><li><span class="zoopdog-pos">adj</span> happy</li></ul>' +
      '<div class="zd-local-actions"><button class="zd-local-btn">Set order</button></div></div></div></div>',
    ['scripts/userscript/popupdict.css', 'scripts/userscript/popupdict-local.css']
  );
  pair(popup, 'popup sense', 'li');
  pair(popup, 'popup part of speech', '.zoopdog-pos');
  border(popup, '-local button', '.zd-local-btn', '.zd-local-btn');
  assert.deepEqual(failing, []);
});
