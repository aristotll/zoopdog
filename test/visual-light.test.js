'use strict';

// Visual fixes of docs/2026-12-14-visual-review.md (light mode only, owner 2026-12-14): the
// `[hidden]` blocks of the -local modals, the WCAG contrast of the brand colour pairs, and the
// phone layout rules. The cascade is resolved by test/support/css-cascade.js (jsdom alone ignores
// specificity), against the generated CSS the pages really load.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const {cascaded, elementContrast, documentWithCss, builtPage} = require('./support/css-cascade');

const root = path.join(__dirname, '..');
const userscriptDir = path.join(root, 'scripts', 'userscript');

// The three -local modals' markup, as zooBuildModals writes it (the fragments run in a vm, as in
// test/popup-local-runtime.test.js; only the markup builders are called).
function localModalsHtml() {
  const names = ['popup-report.js', 'local-transport.js', 'local-selection.js', 'local-modal-geometry.js',
    'local-entry-diff.js', 'local-modal-guard.js', 'local-explored-tools.js', 'local-ai-search.js',
    'local-server.js', 'local-explored-engines.js', 'local-explored-highlight.js', 'local-requests.js',
    'local-form-helpers.js', 'local-modal.js', 'local-selection-bar.js', 'local-nom-form.js',
    'local-nom-order-form.js', 'local-modal-build.js', 'popupdict-local.runtime.js'];
  const source = names.map((name) => fs.readFileSync(path.join(userscriptDir, name), 'utf8')).join('\n');
  const context = vm.createContext({
    Promise, JSON, Error, Object, String, Array, Math, Date, isFinite, clearTimeout, setTimeout, URL, atob,
    setInterval() { return 0; },
    document: {getElementById() { return null; }, addEventListener() {}, querySelectorAll() { return []; }},
    GM_xmlhttpRequest() {},
    escapeHtml(value) { return String(value); }
  });
  vm.runInContext(source, context);
  // The toast's markup is a literal inside zooBuildModals, which needs a real page to run.
  const toastHtml = source.match(/var toastHtml = '([^']*)';/)[1];
  return context.zooNomModalHtml() + context.zooOrderModalHtml() + context.zooBlacklistModalHtml() + toastHtml;
}

test('-local modals: every block the markup or the forms hide with `hidden` is really hidden', () => {
  const window = documentWithCss(`<div id="zoopdog-userscript-modals">${localModalsHtml()}</div>`,
    ['scripts/userscript/popupdict.css', 'scripts/userscript/popupdict-local.css']);
  const document = window.document;
  // The forms also set `.hidden = true` on rows the markup leaves shown (the "Replace the stored
  // spelling" row for a new entry): hide every candidate the review named, to check them too.
  for (const selector of ['.zd-entry-diff-list', '.zd-nom-order-words', 'label.zd-modal-checkbox-row']) {
    for (const node of Array.from(document.querySelectorAll(`#zoopdog-userscript-modals ${selector}`))) node.hidden = true;
  }
  const shown = [];
  for (const node of Array.from(document.querySelectorAll('#zoopdog-userscript-modals [hidden]'))) {
    const display = cascaded(window, node, 'display');
    if (display !== null && !/^none\b/.test(display)) shown.push(`${node.tagName.toLowerCase()}.${node.className}: ${display}`);
  }
  assert.deepEqual(shown, []);
  assert.ok(document.querySelectorAll('#zoopdog-userscript-modals [hidden]').length >= 15);
});

// The popup as popup-render.js and popup-nom-review.js write it (non-local build).
const POPUP_HTML = '<div id="zoopdog-userscript-popup"><div id="zoopdog-userscript-popup-body">' +
  '<div class="zd-definition"><h1>Hòa Nhạc / hòa nhạc</h1><ul>' +
  '<li><span class="zoopdog-headword">hòa nhạc</span><span class="zoopdog-pos">n</span> concert</li>' +
  '<li class="zoopdog-cjk-def">和樂</li></ul>' +
  '<button type="button" class="zd-action-btn">+ Đánh dấu Nôm</button>' +
  '<button type="button" class="zd-action-btn" disabled>Đã đánh dấu ✓</button>' +
  '</div></div></div>';

test('popup: headword, part of speech, alternate headword and the Nôm button pass WCAG AA on the beige card', () => {
  const window = documentWithCss(POPUP_HTML, ['scripts/userscript/popupdict.css']);
  const $ = (selector) => window.document.querySelector(selector);
  const ratios = {
    headword: elementContrast(window, $('h1')),
    pos: elementContrast(window, $('.zoopdog-pos')),
    altHeadword: elementContrast(window, $('.zoopdog-headword')),
    nomButton: elementContrast(window, $('.zd-action-btn:not([disabled])')),
    nomButtonDone: elementContrast(window, $('.zd-action-btn[disabled]'))
  };
  for (const [name, ratio] of Object.entries(ratios)) assert.ok(ratio >= 4.5, `${name}: ${ratio.toFixed(2)}:1`);
});

test('popup: host page rules for h1, ul, li, ::before and button do not restyle the card', () => {
  const host = '<style>h1 { text-transform: uppercase; letter-spacing: 3px; font-family: Georgia }' +
    ' ul { list-style: none } li { font-size: 22px } li::before { content: "•" }' +
    ' .article li { float: left } button { background: #ff0000; color: #ffff00; border: 3px solid #000000 }</style>';
  const window = documentWithCss(POPUP_HTML + host, ['scripts/userscript/popupdict.css']);
  const $ = (selector) => window.document.querySelector(selector);
  const h1 = $('h1');
  assert.equal(cascaded(window, h1, 'text-transform'), 'none');
  assert.equal(cascaded(window, h1, 'letter-spacing'), 'normal');
  assert.equal(cascaded(window, h1, 'font-family'), 'inherit');
  assert.equal(cascaded(window, $('ul'), 'list-style'), 'disc outside');
  assert.equal(cascaded(window, $('li'), 'font-size'), 'inherit');
  assert.equal(cascaded(window, $('li'), 'float'), 'none');
  // The button has its own colours, not the host's red/yellow, and a visible border.
  const button = $('.zd-action-btn');
  assert.equal(cascaded(window, button, 'background-color'), '#fff');
  assert.equal(cascaded(window, button, 'color'), '#26686c');
  assert.match(cascaded(window, button, 'border'), /#26686c/);
  // The reset's ::before rule exists for the four tags the host styles.
  const css = fs.readFileSync(path.join(userscriptDir, 'popupdict.css'), 'utf8');
  assert.match(css, /#zoopdog-userscript-popup-body :where\(h1, ul, li, span\)::before/);
});

const {contrastRatio, textColor, backgroundColor} = require('./support/css-cascade');

/** Every [label, element] pair must reach `min` (4.5:1 for body-size text). */
function assertPairs(window, pairs, min = 4.5) {
  const failing = [];
  for (const [label, selector] of pairs) {
    const element = window.document.querySelector(selector);
    assert.ok(element, `${label}: ${selector} is in the page`);
    const ratio = elementContrast(window, element);
    if (ratio < min) failing.push(`${label}: ${ratio.toFixed(2)}:1`);
  }
  assert.deepEqual(failing, []);
}

test('website: header, nav, links and key cap reach 4.5:1 (index, popupdict)', () => {
  const index = builtPage('index.html');
  index.document.querySelector('nav a').classList.add('active');
  assertPairs(index, [
    ['page title', 'h1.main-header'],
    ['nav link', 'nav a:not(.active)'],
    ['active nav link', 'nav a.active'],
    ['footer link', 'footer a'],
    ['subtitle emphasis', 'p.subtitle .emph']
  ]);
  const popupdict = builtPage('popupdict.html');
  assertPairs(popupdict, [['Shift key cap', '#instructions .key'], ['nav link', 'nav a']]);
});

test('website: dialect toggles, column headers and homophone badges reach 4.5:1', () => {
  const pron = builtPage('pronunciation.html');
  pron.document.querySelector('#toggle-row .button').classList.add('on');
  assertPairs(pron, [
    ['inactive dialect toggle', '#toggle-row .button:not(.on)'],
    ['active dialect toggle', '#toggle-row .button.on'],
    ['dialect column header', '#output-row .block h1']
  ]);
  const homophones = builtPage('homophones.html');
  const pron2 = homophones.document.querySelector('.pron');
  pron2.innerHTML = '<div class="total">179 homophones</div><div class="ipa">ɣaːm˧˩</div><div class="warning"></div>' +
    '<button type="button" class="show-all">Show all 179</button>';
  assertPairs(homophones, [['result count', '.total'], ['IPA line', '.ipa'], ['too-many warning', '.warning'],
    ['show-all button', '.show-all']]);
});

test('website: white phoneme letters reach 4.5:1 on every chip fill (generator and notation guide)', () => {
  const pron = builtPage('pronunciation.html');
  const kinds = ['', 'short-vowel', 'long-vowel', 'long-consonant'];
  const units = kinds.map((kind) => `<span class="phonemic-unit ${kind}">a</span>`).join('');
  pron.document.querySelector('.pron').innerHTML =
    `<div class="zoopdog-word"><span class="phonemes">${units}</span><span class="phonemes blank-bg">${units}</span></div>`;
  const failing = [];
  for (const kind of kinds) {
    const suffix = kind ? `.${kind}` : '';
    const fill = backgroundColor(pron, pron.document.querySelector(`.phonemes:not(.blank-bg) .phonemic-unit${suffix}`));
    const letter = textColor(pron, pron.document.querySelector(`.phonemes.blank-bg .phonemic-unit${suffix}`));
    const ratio = contrastRatio(letter, fill);
    if (ratio < 4.5) failing.push(`${kind || 'consonant'}: ${ratio.toFixed(2)}:1`);
  }
  assert.deepEqual(failing, []);
  const guide = builtPage('pronguide.html');
  assertPairs(guide, [
    ['legend chip', '#legend .single-phoneme'],
    ['legend section header', '#legend h2'],
    ['example highlight', '#legend .example-word .highlight']
  ]);
});

test('website popup frame: headword, part of speech and alternate headword reach 4.5:1', () => {
  const frame = builtPage('zd-extension/frame.html');
  frame.document.getElementById('zoopdog-popup-body').innerHTML = '<div class="zd-definition"><h1>hạnh phúc</h1>' +
    '<ul><li><span class="zoopdog-headword">Hạnh Phúc</span><span class="zoopdog-pos">adj</span> happy</li></ul></div>';
  assertPairs(frame, [
    ['headword', '#zoopdog-popup-body h1'],
    ['part of speech', '.zoopdog-pos'],
    ['alternate headword', '.zoopdog-headword']
  ]);
});

const SITE_PAGES = ['index.html', 'popupdict.html', 'pronunciation.html', 'homophones.html', 'pronguide.html'];

test('website: every page lays out at the device width and keeps zoom (X3, WCAG 1.4.4)', () => {
  for (const page of SITE_PAGES) {
    const window = builtPage(page);
    const content = window.document.querySelector('meta[name="viewport"]').getAttribute('content');
    assert.match(content, /width=device-width/, page);
    assert.match(content, /initial-scale=1(?:\.0)?\b/, page);
    assert.doesNotMatch(content, /user-scalable\s*=\s*(?:no|0)|maximum-scale/, page);
  }
});

test('website: no fixed widths wider than a phone, wrapping nav and dialect columns (X2)', () => {
  const index = builtPage('popupdict.html');
  const $ = (window, selector) => window.document.querySelector(selector);
  assert.equal(cascaded(index, $(index, '#container'), 'max-width'), '500px');
  assert.doesNotMatch(cascaded(index, $(index, '#container'), 'width'), /^\d+px$/);
  assert.equal(cascaded(index, $(index, '#textfield'), 'width'), '100%');
  const nav = $(index, 'nav');
  assert.equal(cascaded(index, nav, 'height'), 'auto');
  assert.equal(cascaded(index, nav, 'flex-wrap'), 'wrap');
  // On a phone the nav is in the page flow and the footer follows the content.
  const phone = {media: (text) => /max-width:\s*700px/.test(text)};
  assert.equal(cascaded(index, nav, 'position', phone), 'sticky');
  assert.equal(cascaded(index, $(index, 'footer'), 'position', phone), 'static');
  assert.equal(cascaded(index, $(index, 'footer'), 'order', phone), '10');

  const pron = builtPage('pronunciation.html');
  assert.equal(cascaded(pron, $(pron, '#output-row'), 'flex-wrap'), 'wrap');
  const block = $(pron, '.block');
  block.classList.add('on');
  assert.equal(cascaded(pron, block, 'min-width'), '240px');
  assert.equal(cascaded(pron, $(pron, '#main'), 'width', phone), 'calc(100% - 16px)');

  const guide = builtPage('pronguide.html');
  assert.equal(cascaded(guide, $(guide, '#legend'), 'max-width'), '600px');
  assert.doesNotMatch(cascaded(guide, $(guide, '#legend'), 'width'), /^\d+px$/);
});

test('home page: the calls to action install the userscript or open the demo, not the dead extension', () => {
  const window = builtPage('index.html');
  const document = window.document;
  assert.equal(document.querySelector('a[href*="chrome.google.com/webstore"]'), null);
  const hrefs = Array.from(document.querySelectorAll('#get-started a.cta-card')).map((a) => a.getAttribute('href'));
  const {releaseUrl} = require('../scripts/lib/paths');
  assert.deepEqual(hrefs, [releaseUrl('popupUserscript'), 'popupdict.html']);
  assertPairs(window, [
    ['install card title', '#get-started .cta-card.primary .cta-title'],
    ['install card text', '#get-started .cta-card.primary .cta-text'],
    ['demo card title', '#get-started .cta-card:not(.primary) .cta-title']
  ]);
});

test('website popup frame: Hán/Nôm-only senses share one line after the English senses', () => {
  const {zdGroupFrameSenses} = require('../zd-extension/js/zd-frame-senses');
  const senses = [{def: '些', pos: ''}, {def: '嗟', pos: ''}, {def: 'we (inclusive)', pos: 'pron'},
    {def: '咱 些', pos: ''}, {def: 'I, me', pos: ''}, {def: '𠊛', pos: '', headword: 'Ta'}];
  assert.deepEqual(zdGroupFrameSenses(senses), [
    {def: 'we (inclusive)', pos: 'pron'}, {def: 'I, me', pos: ''},
    {def: '些 · 嗟 · 咱 · 𠊛', pos: '', cjk: true}
  ]);
  assert.deepEqual(zdGroupFrameSenses([{def: 'friend', pos: 'n'}]), [{def: 'friend', pos: 'n'}]);

  // The template the frame really compiles (generated frame.html), fed what frame.js passes it.
  const Handlebars = require('../zd-extension/js/lib/handlebars.min.js');
  const html = fs.readFileSync(path.join(root, 'zd-extension/frame.html'), 'utf8');
  const template = html.match(/<script id="zoopdog-popup-template" type="text\/x-handlebars-template">([\s\S]*?)<\/script>/)[1];
  const frameSource = fs.readFileSync(path.join(root, 'zd-extension/js/frame.js'), 'utf8');
  assert.match(frameSource, /en: zdGroupFrameSenses\(result\.en\)/);
  const rendered = Handlebars.compile(template)({results: [{headwords: ['ta'], en: zdGroupFrameSenses(senses)}]});
  const {JSDOM} = require('jsdom');
  const items = Array.from(new JSDOM(rendered).window.document.querySelectorAll('li'));
  assert.deepEqual(items.map((li) => li.textContent.replace(/\s+/g, ' ').trim()),
    ['pron we (inclusive)', 'I, me', '些 · 嗟 · 咱 · 𠊛']);
  assert.equal(items[2].className, 'zoopdog-cjk-def');
  assert.equal(items[2].getAttribute('lang'), 'vi-Hani');
  assert.match(html, /src="js\/zd-frame-senses\.js"[^>]*><\/script><script src="js\/frame\.js"|zd-frame-senses\.js[\s\S]*frame\.js/);
});

test('popup demo page: the hint mentions tapping, and the Shift pin line is hidden on touch screens', () => {
  const window = builtPage('popupdict.html');
  const instructions = window.document.getElementById('instructions');
  assert.match(instructions.textContent, /tap/i);
  const pinHint = instructions.querySelector('.pin-hint');
  assert.match(pinHint.textContent, /Shift/);
  assert.equal(cascaded(window, pinHint, 'display', {media: (text) => /hover:\s*none/.test(text)}), 'none');
  assert.equal(cascaded(window, pinHint, 'display'), null, 'shown with a mouse');
});

// The homophone page with its real scripts, in jsdom (classic <script>s, so their top-level names are shared).
function homophonesPage() {
  const {JSDOM} = require('jsdom');
  const html = fs.readFileSync(path.join(root, 'homophones.html'), 'utf8').replace(/<script\b[^>]*><\/script>/g, '');
  const dom = new JSDOM(html, {runScripts: 'dangerously', pretendToBeVisual: true});
  const {document} = dom.window;
  for (const file of ['zd-extension/js/zd-pron-data.js', 'zd-extension/js/realwords.js', 'zd-extension/js/zd-pron-core.js', 'zd-extension/js/zd-pron-format.js',
    'zd-extension/js/zd-pron-functions.js', 'zd-extension/js/zd-browser-runtime.js', 'js/zd-pron.js']) {
    const script = document.createElement('script');
    script.textContent = fs.readFileSync(path.join(root, file), 'utf8');
    document.body.appendChild(script);
  }
  // The page starts on DOMContentLoaded (zdBrowserRuntime.runWhenReady), which jsdom fires next tick.
  return new Promise((resolve) => {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => resolve(dom.window));
    else resolve(dom.window);
  });
}

test('homophones page: names keep their capitals, "?" stays attached, and long lists show 20 then "Show all"', async () => {
  const window = await homophonesPage();
  const column = window.document.querySelector('.block[dialect=saigon] .pron');
  const lines = () => Array.from(column.querySelectorAll('p.homophone')).map((p) => p.textContent);
  const total = Number(column.querySelector('.total').textContent.match(/\d+/)[0]);
  assert.ok(total > 20, `the default sentence has many Sài Gòn homophones (${total})`);
  assert.equal(lines().length, 20);
  for (const line of lines()) {
    assert.match(line, /^\p{Lu}\S* \p{Ll}\S* \S+ \S+\? \p{Lu}\S* \p{Lu}\S* \S+ \S+\?$/u, line);
  }
  const more = column.querySelector('button.show-all');
  assert.equal(more.textContent, `Show all ${total}`);
  more.click();
  assert.equal(lines().length, total);
  assert.equal(column.querySelector('button.show-all'), null);
  // A short list has no button.
  const hanoi = window.document.querySelector('.block[dialect=hanoi] .pron');
  assert.ok(hanoi.querySelectorAll('p.homophone').length <= 20);
  assert.equal(hanoi.querySelector('button.show-all'), null);
});

test('fonts: the userscripts fetch no web font, and every Hán/Nôm surface names a Nôm-capable stack (X4, X5)', () => {
  const popupCss = fs.readFileSync(path.join(userscriptDir, 'popupdict.css'), 'utf8');
  const localCss = fs.readFileSync(path.join(userscriptDir, 'popupdict-local.css'), 'utf8');
  for (const css of [popupCss, localCss]) {
    assert.doesNotMatch(css, /@import|fonts\.googleapis/);
    assert.doesNotMatch(css, /font-family:\s*"Fira Sans",\s*sans-serif/, 'Fira Sans falls back to the system UI font');
  }
  const han = /"Zoopdog Nom Na Tong", "Nom Na Tong", "Han-Nom Gothic"/;
  const popup = documentWithCss(POPUP_HTML, ['scripts/userscript/popupdict.css']);
  assert.match(cascaded(popup, popup.document.querySelector('.zoopdog-cjk-def'), 'font-family'), han);
  const modals = documentWithCss(`<div id="zoopdog-userscript-modals">${localModalsHtml()}</div>`,
    ['scripts/userscript/popupdict.css', 'scripts/userscript/popupdict-local.css']);
  const list = modals.document.querySelector('.zd-entry-diff-list');
  list.innerHTML = '<li><ins>和樂</ins><del>咊樂</del></li>';
  for (const node of [list.querySelector('ins'), list.querySelector('del'), modals.document.getElementById('zoopdog-nom-nom'),
    modals.document.getElementById('zoopdog-nom-order-nom')]) {
    assert.match(cascaded(modals, node, 'font-family') || '', han, node.outerHTML);
  }
  const frame = builtPage('zd-extension/frame.html');
  frame.document.getElementById('zoopdog-popup-body').innerHTML = '<ul><li class="zoopdog-cjk-def">些</li></ul>';
  assert.match(cascaded(frame, frame.document.querySelector('.zoopdog-cjk-def'), 'font-family'), han);
  // The website's import names its scheme, so a page opened from file:// still gets the font.
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'css/style.css'), 'utf8'), /url\(["']?\/\//);
});

test('website: pages name their language, and the dialect toggles are real buttons with aria-pressed (X6, X7)', async () => {
  for (const page of [...SITE_PAGES, 'zd-extension/frame.html']) {
    assert.equal(builtPage(page).document.documentElement.getAttribute('lang'), 'en', page);
  }
  assert.equal(builtPage('popupdict.html').document.getElementById('textfield').getAttribute('lang'), 'vi');
  assert.equal(builtPage('index.html').document.querySelector('p.subtitle').getAttribute('lang'), 'vi');
  const demo = builtPage('popupdict.html').document;
  assert.equal(demo.querySelector('label[for="dialect-menu"]').textContent, 'Show pronunciation in which dialect?');
  assert.match(fs.readFileSync(path.join(root, 'zd-extension/frame.html'), 'utf8'), /<h1 lang="vi">/);

  const window = await homophonesPage();
  const toggles = Array.from(window.document.querySelectorAll('#toggle-row .button'));
  assert.deepEqual(toggles.map((b) => [b.tagName, b.type, b.getAttribute('lang')]),
    [['BUTTON', 'button', 'vi'], ['BUTTON', 'button', 'vi'], ['BUTTON', 'button', 'vi']]);
  const pressed = () => toggles.map((b) => b.getAttribute('aria-pressed'));
  assert.deepEqual(pressed(), ['true', 'false', 'true'], 'the page starts with Hà Nội and Sài Gòn on');
  toggles[1].click();
  assert.deepEqual(pressed(), ['true', 'true', 'true']);
  toggles[0].click();
  assert.deepEqual(pressed(), ['false', 'true', 'true']);
});

test('-local modals: dialogs are labelled, symbol-only buttons are named, the toast is announced (X7)', () => {
  const {JSDOM} = require('jsdom');
  const document = new JSDOM(`<div id="zoopdog-userscript-modals">${localModalsHtml()}</div>`).window.document;
  const dialogs = Array.from(document.querySelectorAll('form.zd-modal'));
  assert.equal(dialogs.length, 3);
  for (const form of dialogs) {
    assert.equal(form.getAttribute('role'), 'dialog');
    assert.ok(document.getElementById(form.getAttribute('aria-labelledby')).tagName === 'H2');
  }
  const unnamed = Array.from(document.querySelectorAll('button'))
    .filter((button) => !/[A-Za-z]{2}/.test(button.textContent) && !button.getAttribute('aria-label'))
    .map((button) => button.id);
  assert.deepEqual(unnamed, []);
  const toast = document.getElementById('zoopdog-toast');
  assert.equal(toast.getAttribute('role'), 'status');
  assert.equal(toast.getAttribute('aria-live'), 'polite');
});

/** Every `:focus-visible` rule of a stylesheet's text, flattened to "selector { body }". */
function focusRules(css) {
  return Array.from(css.matchAll(/([^{}]*:focus-visible[^{}]*)\{([^}]*)\}/g)).map((m) => `${m[1].trim()} {${m[2]}}`);
}

test('focus is visible and motion can be reduced, on the site and in the userscripts (X8)', () => {
  const site = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
  assert.ok(focusRules(site).some((rule) => /^:focus-visible \{[^}]*outline: 2px solid #05698a/.test(rule)), 'site focus ring');
  assert.match(site, /@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*transition-duration: 0\.01ms !important/);
  const popup = fs.readFileSync(path.join(userscriptDir, 'popupdict.css'), 'utf8');
  assert.ok(focusRules(popup).some((rule) => /#zoopdog-userscript-popup :focus-visible[\s\S]*outline: 2px solid/.test(rule)));
  const local = fs.readFileSync(path.join(userscriptDir, 'popupdict-local.css'), 'utf8');
  for (const selector of ['.zd-local-btn', '.zd-field-button', '.zd-modal-actions button', '.zd-explored-tools-button']) {
    assert.ok(focusRules(local).some((rule) => rule.includes(`${selector}:focus-visible`) && /outline: 2px solid/.test(rule)), selector);
  }
  assert.match(local, /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.zd-toast \{ transition: none; \}/);
});

test('-local buttons: big enough to hit, AA text, and the Nôm explanation green passes on the card', () => {
  const html = '<div id="zoopdog-userscript-popup"><div class="zd-local-actions">' +
    '<button class="zd-local-btn">Set order</button></div></div>' +
    '<span class="zd-explored-inline"><button class="zd-explored-tools-button">↻</button></span>' +
    `<div id="zoopdog-userscript-modals">${localModalsHtml()}</div>`;
  const window = documentWithCss(html, ['scripts/userscript/popupdict.css', 'scripts/userscript/popupdict-local.css']);
  const $ = (selector) => window.document.querySelector(selector);
  const coarse = {media: (text) => /pointer:\s*coarse/.test(text)};
  assert.equal(cascaded(window, $('.zd-local-btn'), 'min-height'), '28px');
  assert.equal(cascaded(window, $('.zd-local-btn'), 'min-height', coarse), '44px');
  assert.equal(cascaded(window, $('.zd-field-button'), 'min-height', coarse), '44px');
  assert.equal(cascaded(window, $('.zd-explored-tools-button'), 'min-height'), '24px');
  assert.equal(cascaded(window, $('.zd-explored-tools-button'), 'min-width'), '24px');
  assertPairs(window, [['local action button', '.zd-local-btn'], ['Nôm explanation', '#zoopdog-nom-explain']]);
});

test('popup demo page: the dictionary state line is a pill coloured by state, readable in each', () => {
  const window = builtPage('popupdict.html');
  const status = window.document.getElementById('dictionary-status');
  assert.equal(status.getAttribute('role'), 'status');
  for (const state of ['ready-current', 'ready-stale', 'unavailable']) {
    status.dataset.state = state;
    assertPairs(window, [[state, '#dictionary-status']]);
  }
  assert.equal(cascaded(window, status, 'background-color'), '#fdecea');
  assertPairs(window, [['retry button', '#dictionary-retry']]);
});

test('pronunciation and homophone pages: an empty input says what to do; "too many" is real text', async () => {
  const window = await homophonesPage();
  const input = window.document.getElementById('input');
  input.value = '';
  window.eval('homophoneMe()');
  const hints = Array.from(window.document.querySelectorAll('.pron p.empty-hint')).map((p) => p.textContent);
  assert.deepEqual(hints, Array(3).fill('Type Vietnamese text above to see its homophones.'));
  assertPairs(window, [['empty hint', '.pron p.empty-hint']]);
  input.value = 'ba ba ba ba ba ba ba ba ba ba ba ba ba ba';
  window.eval('homophoneMe()');
  const warning = window.document.querySelector('.pron .warning');
  assert.equal(warning.textContent, 'The number of results is too large to show.');
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'css/pronunciation.css'), 'utf8'), /\.warning::after/);
});

test('frame and popup headwords keep clear of the pin and wrap; the guide opens in the same tab', () => {
  const frame = builtPage('zd-extension/frame.html');
  frame.document.getElementById('zoopdog-popup-body').innerHTML = '<div class="zd-definition"><h1>x</h1></div>';
  const h1 = frame.document.querySelector('#zoopdog-popup-body h1');
  assert.equal(cascaded(frame, h1, 'padding-right'), '28px');
  assert.equal(cascaded(frame, h1, 'white-space'), 'normal');
  const popup = documentWithCss(POPUP_HTML, ['scripts/userscript/popupdict.css']);
  assert.equal(cascaded(popup, popup.document.querySelector('h1'), 'padding-right'), '22px');
  const nav = builtPage('index.html').document.querySelector('nav a[href="pronguide.html"]');
  assert.equal(nav.getAttribute('target'), null);
});

test('pronunciation: the plum tone line is drawn over a beige halo, so it reads across dark chips', () => {
  const {JSDOM} = require('jsdom');
  const dom = new JSDOM('<div class="zoopdog-word" tone="˧˧"><span class="phonemes"></span></div>', {runScripts: 'dangerously'});
  const {window} = dom;
  const strokes = [];
  const recorder = new Proxy({}, {
    get(target, name) {
      if (name === 'stroke') return () => strokes.push([target.strokeStyle, target.lineWidth]);
      if (name in target) return target[name];
      return () => {};
    },
    set(target, name, value) { target[name] = value; return true; }
  });
  window.HTMLCanvasElement.prototype.getContext = () => recorder;
  const script = window.document.createElement('script');
  script.textContent = fs.readFileSync(path.join(root, 'zd-extension/js/zd-pron-drawtones.js'), 'utf8');
  window.document.body.appendChild(script);
  window.eval('drawTone(document.querySelector(".zoopdog-word"), "˧˧")');
  assert.deepEqual(strokes.slice(0, 2), [['#F2ECE1', 5], ['#B6638F', 2]]);
  assert.ok(contrastRatio([0xb6, 0x63, 0x8f], [0xf2, 0xec, 0xe1]) >= 3, 'graphics contrast of the line on its halo');
});

test('ruby layers: Nôm and Jyutping readings are a plum that passes AA on white, Nôm never below 10 px', () => {
  const nomRuby = fs.readFileSync(path.join(userscriptDir, 'nom-ruby.runtime.js'), 'utf8');
  const rtBlock = nomRuby.slice(nomRuby.indexOf("'ruby.zoopdog-nom-ruby > rt.zoopdog-nom-rt {'"), nomRuby.indexOf("'}'", nomRuby.indexOf('rt.zoopdog-nom-rt {')));
  const rtColor = rtBlock.match(/color: (#[0-9A-Fa-f]{6})/)[1];
  const white = [255, 255, 255];
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  assert.ok(contrastRatio(rgb(rtColor), white) >= 4.5, `nom-ruby rt ${rtColor}`);
  assert.match(rtBlock, /font-size: max\(0\.65em, 10px\)/);
  const overlay = fs.readFileSync(path.join(userscriptDir, 'nom-ruby-annotate.js'), 'utf8').match(/scale: 0\.65, color: '(#[0-9A-Fa-f]{6})'/)[1];
  assert.equal(overlay, rtColor, 'the translated-page overlay draws the same colour');
  const cjk = fs.readFileSync(path.join(userscriptDir, 'cjk-ruby.runtime.js'), 'utf8').match(/'\.zd-cjk-rt \{ color: (#[0-9A-Fa-f]{6}); \}'/);
  assert.ok(cjk && contrastRatio(rgb(cjk[1]), white) >= 4.5, 'cjk-ruby label colour');
});
