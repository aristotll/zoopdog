'use strict';

// The look stylesheet (css/look.css from css/look.styl and its css/look-<id>.styl partials,
// docs/look.md): every look is registered, scoped, light, readable, and only rearranges. The owner's
// rule (2026-12-16): "The layout cn be changed e.g. Button display but the ui elements cannot".

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {JSDOM} = require('jsdom');
const zdLook = require('../zd-extension/js/zd-look.js');
const {cascaded, builtPage, contrastRatio, parseColor, splitSelectors} = require('./support/css-cascade');
const {inventory} = require('./support/ui-inventory');

const root = path.join(__dirname, '..');
const LOOK_CSS = fs.readFileSync(path.join(root, 'css/look.css'), 'utf8');
const LOOKS = zdLook.LOOKS.map((look) => look.id).filter((id) => id !== 'classic');
const PAGES = ['index.html', 'popupdict.html', 'pronunciation.html', 'homophones.html', 'pronguide.html', 'zd-extension/frame.html'];
const PHONE = {media: (text) => /max-width:\s*700px/.test(text)};

/** Every style rule of look.css with the media condition it sits in ('' for none). */
function lookRules() {
  const {document} = new JSDOM(`<style>${LOOK_CSS}</style>`).window;
  const rules = [];
  const visit = (list, media) => {
    for (const rule of Array.from(list)) {
      if (rule.selectorText) rules.push({selector: rule.selectorText, style: rule.style, media});
      else if (rule.cssRules) visit(rule.cssRules, rule.media ? rule.media.mediaText : '?');
      else throw new Error(`unexpected rule: ${rule.cssText.slice(0, 80)}`);
    }
  };
  visit(document.styleSheets[0].cssRules, '');
  return rules;
}

/** {look id: {token: value}} from the token blocks (rules whose only declarations are custom properties). */
function tokens() {
  const result = {};
  for (const rule of lookRules()) {
    const names = Array.from(rule.style);
    if (!names.length || !names.every((name) => name.startsWith('--'))) continue;
    const id = rule.selector.match(/^html\[data-zd-display="([a-z-]+)"\]$/);
    assert.ok(id, `token block with a plain look scope: ${rule.selector}`);
    result[id[1]] = Object.fromEntries(names.map((name) => [name.slice(2), rule.style.getPropertyValue(name).trim()]));
  }
  return result;
}

const hex = (value) => {
  const rgb = parseColor(value);
  assert.ok(rgb, `a colour: ${value}`);
  return rgb;
};
const ratio = (fg, bg) => contrastRatio(hex(fg), hex(bg));

test('every registered look has a token set and rules, and every look in the stylesheet is registered', () => {
  const sets = tokens();
  assert.deepEqual(Object.keys(sets).sort(), [...LOOKS].sort());
  for (const id of LOOKS) {
    for (const name of ['bg', 'surface', 'surface2', 'text', 'muted', 'accent', 'on-accent', 'tint', 'line', 'control-line', 'focus']) {
      assert.ok(sets[id][name], `${id} --${name}`);
    }
    assert.ok(lookRules().filter((rule) => rule.selector.includes(`[data-zd-display="${id}"]`)).length > 40, `${id} arranges pages`);
  }
  for (const [, id] of LOOK_CSS.matchAll(/data-zd-display="([^"]*)"/g)) assert.ok(LOOKS.includes(id), id);
});

test('every rule is scoped under a look, so Classic (no attribute) is untouched', () => {
  for (const rule of lookRules()) {
    for (const selector of splitSelectors(rule.selector)) {
      assert.match(selector, /^html\[data-zd-display(?:="[a-z-]+")?\]/, selector);
    }
  }
  const selectors = lookRules().flatMap((rule) => splitSelectors(rule.selector))
    .map((selector) => selector.replace(/::?(?:before|after)\b/g, ''));
  for (const page of PAGES) {
    const {document} = builtPage(page);
    assert.equal(document.documentElement.hasAttribute('data-zd-display'), false, page);
    for (const selector of selectors) assert.equal(document.querySelectorAll(selector).length, 0, `${page}: ${selector} applies in Classic`);
  }
  // ... and the same selectors do reach the pages under their look.
  const {document} = builtPage('pronunciation.html');
  zdLook.apply(document.documentElement, 'ledger');
  assert.ok(selectors.filter((selector) => selector.includes('"ledger"') && document.querySelector(selector)).length > 10);
});

test('the token pairs every look draws meet WCAG: text 4.5:1, UI borders and focus 3:1', () => {
  let checked = 0;
  for (const [id, t] of Object.entries(tokens())) {
    const surfaces = [['page', t.bg], ['card', t.surface], ['inset', t.surface2], ['tint', t.tint]];
    if (t.zebra) surfaces.push(['zebra row', t.zebra]);
    const pairs = [];
    for (const [name, bg] of surfaces) {
      pairs.push([`text on ${name}`, t.text, bg, 4.5], [`muted on ${name}`, t.muted, bg, 4.5],
        [`accent on ${name}`, t.accent, bg, 4.5], [`focus ring on ${name}`, t.focus, bg, 3]);
    }
    pairs.push(['on-accent on accent', t['on-accent'], t.accent, 4.5],
      ['control border on card', t['control-line'], t.surface, 3],
      ['control border on page', t['control-line'], t.bg, 3],
      ['control border on inset', t['control-line'], t.surface2, 3],
      ['accent border on card', t.accent, t.surface, 3]);
    for (const [label, fg, bg, min] of pairs) {
      const value = ratio(fg, bg);
      assert.ok(value >= min, `${id}: ${label} ${fg} on ${bg} = ${value.toFixed(2)} < ${min}`);
      checked += 1;
    }
  }
  assert.ok(checked >= 4 * 21, `${checked} pairs`);
});

test('colours come only from the tested tokens; light only (no dark variant, no prefers-color-scheme)', () => {
  assert.doesNotMatch(LOOK_CSS, /prefers-color-scheme|color-scheme\s*:\s*dark/);
  const literal = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\b(?:white|black|red|green|blue|gray|grey|silver|navy|purple|orange|yellow)\b/i;
  for (const rule of lookRules()) {
    for (const name of Array.from(rule.style)) {
      if (name.startsWith('--')) continue;
      const value = rule.style.getPropertyValue(name).replace(/url\([^)]*\)/g, '');
      assert.doesNotMatch(value, literal, `${rule.selector} { ${name}: ${value} }`);
    }
  }
});

test('no look hides, collapses, relabels, reorders or clips an element, or depends on hover', () => {
  const forbidden = [
    ['display', /^none$/], ['visibility', /hidden|collapse/], ['opacity', /^0*\.?0*$/], ['font-size', /^0(?:px|em|rem)?$/],
    ['clip', /./], ['clip-path', /./], ['text-indent', /^-/], ['order', /./], ['flex-direction', /reverse/],
    ['flex-flow', /reverse/], ['grid-auto-flow', /dense/], ['overflow', /hidden|clip/], ['overflow-x', /hidden|clip/],
    ['overflow-y', /hidden|clip/], ['text-overflow', /./], ['max-height', /^\d/], ['width', /^0(?:px)?$/],
    ['height', /^0(?:px)?$/], ['transform', /scale\(0|translate/], ['left', /^-\d{3,}/], ['top', /^-\d{3,}/],
    ['pointer-events', /none/], ['user-select', /none/], ['tab-size', /./]
  ];
  for (const rule of lookRules()) {
    assert.doesNotMatch(rule.selector, /:hover|:focus-within/, rule.selector);
    for (const [name, pattern] of forbidden) {
      const value = rule.style.getPropertyValue(name).trim();
      if (value) assert.doesNotMatch(value, pattern, `${rule.selector} { ${name}: ${value} }`);
    }
    // Generated content is decoration or a row number from the page's own order, never new text.
    const content = rule.style.getPropertyValue('content').trim();
    if (content) assert.match(content, /^(?:""|''|counter\([a-z-]+\))$/, `${rule.selector} { content: ${content} }`);
  }
});

test('under every look each page keeps exactly its Classic elements, in the same DOM order', () => {
  for (const page of PAGES) {
    const classic = builtPage(page).document;
    const expected = inventory(classic);
    const body = classic.body.innerHTML;
    for (const id of LOOKS) {
      const window = builtPage(page);
      zdLook.apply(window.document.documentElement, id);
      assert.equal(window.document.documentElement.getAttribute('data-zd-display'), id);
      assert.deepEqual(inventory(window.document), expected, `${page} ${id}`);
      assert.equal(window.document.body.innerHTML, body, `${page} ${id}`);
    }
  }
});

/** A cascaded colour value with the look's var(--token) references resolved. */
function resolved(window, element, property, t, options) {
  const value = cascaded(window, element, property, options) || '';
  return value.replace(/var\(--([a-z0-9-]+)\)/g, (_match, name) => t[name] || '');
}

test('the Look picker is readable on the nav in Classic and in every look, desktop and phone', () => {
  const sets = tokens();
  for (const page of ['index.html', 'pronguide.html']) {
    // Classic: light label on the plum nav, a white menu with dark text.
    const classic = builtPage(page);
    const label = classic.document.querySelector('.zd-look-picker');
    const nav = classic.document.querySelector('nav');
    const select = label.querySelector('select');
    const navBg = cascaded(classic, nav, 'background-color');
    assert.ok(ratio(cascaded(classic, label, 'color'), navBg) >= 4.5, `${page} classic label`);
    assert.ok(ratio(cascaded(classic, select, 'color'), cascaded(classic, select, 'background-color')) >= 4.5, `${page} classic menu`);
    assert.ok(ratio(cascaded(classic, select, 'border-color') || cascaded(classic, select, 'border').split(' ').pop(), navBg) >= 3, `${page} classic menu edge`);
    for (const id of LOOKS) {
      for (const options of [{}, PHONE]) {
        const window = builtPage(page);
        zdLook.apply(window.document.documentElement, id);
        const pick = window.document.querySelector('.zd-look-picker');
        const menu = pick.querySelector('select');
        const bar = resolved(window, window.document.querySelector('nav'), 'background-color', sets[id], options);
        const where = `${page} ${id}${options.media ? ' phone' : ''}`;
        assert.ok(ratio(resolved(window, pick, 'color', sets[id], options), bar) >= 4.5, `${where}: label`);
        assert.ok(ratio(resolved(window, menu, 'color', sets[id], options), resolved(window, menu, 'background-color', sets[id], options)) >= 4.5, `${where}: menu`);
        assert.ok(ratio(resolved(window, menu, 'border-color', sets[id], options), bar) >= 3, `${where}: menu edge`);
      }
    }
  }
});

test('phones: every look rearranges for a narrow screen at the site\'s own 700 px breakpoint', () => {
  const media = new Set(lookRules().map((rule) => rule.media).filter(Boolean));
  assert.deepEqual([...media], ['(max-width: 700px)']);
  for (const id of LOOKS) {
    assert.ok(lookRules().some((rule) => rule.media && rule.selector.includes(`"${id}"`)), `${id} has phone rules`);
  }
  // Wide fixed columns are only used above the breakpoint: the phone rules undo Split's rail and panes.
  const phone = lookRules().filter((rule) => rule.media && rule.selector.includes('"split"'));
  assert.ok(phone.some((rule) => /body/.test(rule.selector) && /^0(?:px)?$/.test(rule.style.getPropertyValue('padding-left').trim())));
  assert.ok(phone.some((rule) => /#input-wrapper/.test(rule.selector) && rule.style.getPropertyValue('float').trim() === 'none'));
});
