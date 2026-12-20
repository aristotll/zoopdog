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
      else if (rule.type === 7) continue; // @keyframes: keyframeRules() below
      else if (rule.cssRules && rule.media) visit(rule.cssRules, rule.media.mediaText);
      else if (rule.cssRules && rule.conditionText) visit(rule.cssRules, `@supports ${rule.conditionText}`);
      else throw new Error(`unexpected rule: ${rule.cssText.slice(0, 80)}`);
    }
  };
  visit(document.styleSheets[0].cssRules, '');
  return rules;
}

/** {name: [{key, style}]} of every @keyframes in look.css. */
function keyframeRules() {
  const {document} = new JSDOM(`<style>${LOOK_CSS}</style>`).window;
  const result = {};
  for (const rule of Array.from(document.styleSheets[0].cssRules)) {
    if (rule.type !== 7) continue;
    result[rule.name] = Array.from(rule.cssRules).map((frame) => ({key: frame.keyText, style: frame.style}));
  }
  return result;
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
    .map((selector) => selector.replace(/::?(?:before|after|first-letter)\b/g, ''));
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
    ['height', /^0(?:px)?$/], ['transform', /scale\(0/], ['left', /^-\d{3,}/], ['top', /^-\d{3,}/],
    ['pointer-events', /none/], ['user-select', /none/], ['tab-size', /./]
  ];
  for (const rule of lookRules()) {
    assert.doesNotMatch(rule.selector, /:hover|:focus-within/, rule.selector);
    for (const [name, pattern] of forbidden) {
      const value = rule.style.getPropertyValue(name).trim();
      if (value) assert.doesNotMatch(value, pattern, `${rule.selector} { ${name}: ${value} }`);
    }
    // A translate moves at most 4 px (press depth); anything more could move an element off its place.
    for (const [, args] of rule.style.getPropertyValue('transform').matchAll(/translate[XYZ3d]*\(([^)]*)\)/g)) {
      for (const arg of args.split(',')) {
        assert.match(arg.trim(), /^-?(?:[0-4](?:\.\d+)?px|0)$/, `${rule.selector} { transform: ${rule.style.getPropertyValue('transform')} }`);
      }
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
  // The only other conditions are the effects looks' reduced-motion block and their @supports guards.
  const media = new Set(lookRules().map((rule) => rule.media).filter((text) => text && !text.startsWith('@supports')));
  assert.deepEqual([...media].sort(), ['(max-width: 700px)', '(min-width: 701px) and (max-width: 1023px)', '(prefers-reduced-motion: reduce)']);
  // The tablet block (docs/2026-12-18-responsive-polish.md R1) only takes away the room left for a fixed
  // nav, which Classic puts in the page flow up to 1023 px; Split keeps its fixed rail there.
  const tablet = lookRules().filter((rule) => rule.media === '(min-width: 701px) and (max-width: 1023px)');
  assert.ok(tablet.length >= 2);
  for (const rule of tablet) {
    const names = Array.from(rule.style);
    if (rule.selector.startsWith('html[data-zd-display="split"]')) {
      // Split keeps its fixed rail there; its footer, in the flow, spans the content column.
      assert.ok(names.every((name) => ['position', 'width'].includes(name)), `${rule.selector}: ${names}`);
    } else {
      assert.deepEqual(names, ['margin-top'], rule.selector);
      assert.equal(rule.style.getPropertyValue('margin-top').trim(), '24px');
    }
  }
  assert.ok(tablet.some((rule) => rule.selector.startsWith('html[data-zd-display="split"]') && rule.style.getPropertyValue('position').trim() === 'fixed'));
  for (const id of LOOKS) {
    assert.ok(lookRules().some((rule) => rule.media && rule.selector.includes(`"${id}"`)), `${id} has phone rules`);
  }
  // Wide fixed columns are only used above the breakpoint: the phone rules undo Split's rail and panes.
  const phone = lookRules().filter((rule) => rule.media && rule.selector.includes('"split"'));
  assert.ok(phone.some((rule) => /body/.test(rule.selector) && /^0(?:px)?$/.test(rule.style.getPropertyValue('padding-left').trim())));
  assert.ok(phone.some((rule) => /#input-wrapper/.test(rule.selector) && rule.style.getPropertyValue('float').trim() === 'none'));
});

// -- the effects looks (docs/2026-12-17-visual-effects.md): materials, textures and motion

const EFFECTS = ['glass', 'paper', 'lacquer', 'press'];
// The looks that move: the effects looks, and Chunky (P1, docs/2026-12-20-style-ideas-research.md), whose
// pressable things drop onto their ledge.
const MOVING = [...EFFECTS, 'chunky'];

/** A token colour with alpha: [r, g, b, a]; a hex colour is opaque. */
function rgba(value) {
  const hexMatch = value.match(/^#([0-9a-f]{6})$/i);
  if (hexMatch) return [...hex(value), 1];
  const match = value.match(/^rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)$/);
  assert.ok(match, `an rgba() token: ${value}`);
  return [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4])];
}
/** `top` (with alpha) painted over the opaque `under`. */
const over = (top, under) => top.slice(0, 3).map((value, i) => top[3] * value + (1 - top[3]) * under[i]);
const ratioRgb = (fg, bg) => contrastRatio(hex(fg), bg);

test('the effects looks are registered, and each draws its own effects', () => {
  for (const id of EFFECTS) assert.ok(LOOKS.includes(id), id);
  const css = (id) => lookRules().filter((rule) => rule.selector.includes(`"${id}"`));
  const uses = (id, property) => css(id).some((rule) => rule.style.getPropertyValue(property));
  assert.ok(uses('glass', 'backdrop-filter') && uses('glass', 'animation'), 'glass: frosted panes and motion');
  assert.ok(css('glass').some((rule) => /radial-gradient/.test(rule.style.getPropertyValue('background'))), 'glass: aurora');
  assert.ok(css('paper').some((rule) => /repeating-linear-gradient/.test(rule.style.getPropertyValue('background-image'))), 'paper: ruled lines');
  assert.ok(css('paper').some((rule) => /data:image\/svg\+xml/.test(rule.style.getPropertyValue('background'))), 'paper: grain');
  assert.ok(css('lacquer').some((rule) => /zd-fx-leaf/.test(rule.style.getPropertyValue('animation'))), 'lacquer: gold-leaf sweep');
  assert.ok(css('press').some((rule) => /::first-letter/.test(rule.selector)), 'press: drop caps');
});

test('glass: text on every frosted pane is readable over every aurora stop, the page colour and (nav) black', () => {
  const t = tokens().glass;
  const stops = ['aurora1', 'aurora2', 'aurora3', 'aurora4', 'bg'].map((name) => [name, hex(t[name])]);
  const panes = [['pane', rgba(t.glass), stops], ['nav', rgba(t['glass-strong']), [...stops, ['black', [0, 0, 0]]]]];
  for (const [pane, tint, under] of panes) {
    assert.ok(tint[3] >= 0.75, `${pane}: the glass tint is at least 75 % opaque`);
    for (const [name, rgb] of under) {
      const bg = over(tint, rgb);
      for (const fg of ['text', 'muted', 'accent']) {
        assert.ok(ratioRgb(t[fg], bg) >= 4.5, `${fg} on ${pane} glass over ${name} = ${ratioRgb(t[fg], bg).toFixed(2)}`);
      }
      assert.ok(ratioRgb(t['control-line'], bg) >= 3, `control border on ${pane} glass over ${name}`);
    }
  }
  // Text that sits on the page itself (the credit line, the footer's edge) meets every stop directly.
  for (const [name, rgb] of stops) for (const fg of ['text', 'muted', 'accent']) assert.ok(ratioRgb(t[fg], rgb) >= 4.5, `${fg} on ${name}`);
});

test('glass: backdrop-filter only behind @supports, on a few large panes with a solid fallback, never on rows', () => {
  const rules = lookRules();
  const frosted = rules.filter((rule) => rule.style.getPropertyValue('backdrop-filter'));
  assert.ok(frosted.length > 0);
  const selectors = new Set();
  for (const rule of frosted) {
    assert.match(rule.media, /^@supports .*backdrop-filter/, rule.selector);
    for (const selector of splitSelectors(rule.selector)) {
      assert.doesNotMatch(selector, /homophone|\bli\b|dt|dd|\.button|cta-card/, `no blur on rows or small controls: ${selector}`);
      selectors.add(selector);
      // The same selector outside @supports paints the solid --surface.
      const fallback = rules.find((other) => !other.media && splitSelectors(other.selector).includes(selector) &&
        /var\(--surface\)/.test(other.style.getPropertyValue('background') || other.style.getPropertyValue('background-color')));
      assert.ok(fallback, `solid fallback for ${selector}`);
    }
  }
  assert.ok(selectors.size <= 9, `blur stays on a few surfaces (${selectors.size})`);
  // Per page: the nav and at most four panes.
  for (const page of ['index.html', 'popupdict.html', 'pronunciation.html', 'homophones.html', 'pronguide.html']) {
    const {document} = builtPage(page);
    zdLook.apply(document.documentElement, 'glass');
    for (const block of Array.from(document.querySelectorAll('#output-row .block'))) block.classList.add('on');
    const count = new Set([...selectors].flatMap((selector) => Array.from(document.querySelectorAll(selector)))).size;
    assert.ok(count <= 5, `${page}: ${count} frosted surfaces`);
  }
});

test('paper, lacquer, press: their material colours keep text readable; textures darken the page by at most 7 %', () => {
  const sets = tokens();
  const p = sets.paper;
  for (const note of ['note1', 'note2', 'note3', 'washi']) {
    for (const fg of ['text', 'muted', 'accent']) assert.ok(ratio(p[fg], p[note]) >= 4.5, `paper: ${fg} on ${note}`);
  }
  const l = sets.lacquer;
  assert.ok(ratio(l['on-lacquer'], l.lacquer) >= 4.5, 'lacquer: gold-leaf text on a plaque');
  assert.ok(ratio(l.surface, l['on-lacquer']) >= 1, 'defined');
  for (const bg of ['surface', 'bg']) assert.ok(ratio(l.gold, l[bg]) >= 3, `lacquer: gold inlay border on ${bg}`);
  for (const bg of ['surface', 'bg', 'surface2']) assert.ok(ratio(sets.press.rule, sets.press[bg]) >= 3, `press: rules on ${bg}`);
  // Every texture is an inline SVG whose ink is at most 7 % opaque; muted text and control borders still meet
  // WCAG on the page darkened by that much (black ink: the worst case for a warm-tinted texture too).
  const textures = lookRules().flatMap((rule) => [...(rule.style.getPropertyValue('background') || '').matchAll(/url\("?(data:[^"]*)"?\)/g)]
    .map((match) => ({selector: rule.selector, uri: match[1]})));
  assert.ok(textures.length >= 2);
  for (const {selector, uri} of textures) {
    const svg = decodeURIComponent(uri.replace(/^data:image\/svg\+xml,/, ''));
    const ink = Number((svg.match(/<rect[^>]*opacity='([\d.]+)'/) || [])[1]);
    assert.ok(ink > 0 && ink <= 0.07, `${selector}: texture ink ${ink}`);
    const id = selector.match(/data-zd-display="([a-z-]+)"/)[1];
    const t = sets[id];
    const page = over([0, 0, 0, ink], hex(t.bg));
    for (const fg of ['text', 'muted', 'accent']) assert.ok(ratioRgb(t[fg], page) >= 4.5, `${id}: ${fg} on the textured page`);
    assert.ok(ratioRgb(t['control-line'], page) >= 3, `${id}: control border on the textured page`);
  }
});

test('no url() reaches the network: textures are inline SVG, pictures are the site\'s own', () => {
  const urls = [...LOOK_CSS.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)(?=[\s,;}])/g)].map((match) => match[2]);
  assert.ok(urls.length > 0);
  for (const url of urls) {
    if (url.startsWith('data:')) {
      assert.match(url, /^data:image\/svg\+xml,/, url.slice(0, 40));
      const svg = decodeURIComponent(url.slice('data:image/svg+xml,'.length));
      assert.doesNotMatch(svg.replace(/xmlns='http:\/\/www\.w3\.org\/2000\/svg'/, ''), /https?:|\/\/|href|@import|<image|<script/i, svg.slice(0, 80));
    } else {
      assert.match(url, /^\.\.\/img\/[\w.-]+$/, url);
      assert.ok(fs.existsSync(path.join(root, 'css', url)), url);
    }
  }
  assert.doesNotMatch(LOOK_CSS, /@import|@font-face/);
});

test('motion: named keyframes that end fully visible, short durations, and all of it off under reduced motion', () => {
  const frames = keyframeRules();
  assert.ok(Object.keys(frames).length >= 4);
  for (const [name, list] of Object.entries(frames)) {
    assert.match(name, /^zd-fx-[a-z-]+$/, name);
    const last = list.find((frame) => frame.key === '100%' || frame.key === 'to');
    assert.ok(last, `${name} has an end frame`);
    for (const frame of list) {
      for (const property of Array.from(frame.style)) {
        assert.ok(['opacity', 'transform', 'background-position'].includes(property), `${name}: animates ${property}`);
      }
      const opacity = frame.style.getPropertyValue('opacity');
      if (opacity && frame !== last) assert.ok(Number(opacity) >= 0, name);
      const move = frame.style.getPropertyValue('transform');
      if (move && move !== 'none') assert.match(move, /^translateY\(-?(?:[0-9]|1[0-2])px\)$/, `${name}: moves at most 12 px`);
    }
    if (list.some((frame) => frame.style.getPropertyValue('opacity'))) assert.equal(last.style.getPropertyValue('opacity'), '1', `${name} ends opaque`);
    if (list.some((frame) => frame.style.getPropertyValue('transform'))) assert.equal(last.style.getPropertyValue('transform'), 'none', `${name} ends in place`);
  }
  const seconds = (value) => value.split(',').map((part) => Math.max(0, ...[...part.matchAll(/([\d.]+)(m?s)\b/g)]
    .map((match) => Number(match[1]) / (match[2] === 'ms' ? 1000 : 1))));
  const moving = new Set();
  for (const rule of lookRules()) {
    if (rule.media === '(prefers-reduced-motion: reduce)') continue;
    const animation = rule.style.getPropertyValue('animation');
    const transition = rule.style.getPropertyValue('transition');
    if (!animation && !transition) continue;
    const id = rule.selector.match(/data-zd-display="([a-z-]+)"/)[1];
    assert.ok(MOVING.includes(id), `${rule.selector}: only the effects looks and Chunky move`);
    moving.add(id);
    if (animation) {
      const name = animation.split(/\s+/).find((word) => word.startsWith('zd-'));
      assert.ok(frames[name], `${rule.selector}: ${animation} names a defined keyframes`);
      if (/infinite/.test(animation)) {
        // Only the loading shimmer loops, and only while the dictionary has no state yet.
        assert.match(rule.selector, /#dictionary-status:not\(\[data-state\]\)$/, rule.selector);
        assert.ok(Math.max(...seconds(animation)) <= 1.5, rule.selector);
      } else {
        assert.ok(Math.max(...seconds(animation)) <= 0.6, `${rule.selector}: ${animation}`);
      }
    }
    if (transition) assert.ok(Math.max(...seconds(transition)) <= 0.2, `${rule.selector}: ${transition}`);
    const delay = rule.style.getPropertyValue('animation-delay');
    if (delay) assert.ok(seconds(delay)[0] <= 0.3, `${rule.selector}: ${delay}`);
  }
  assert.deepEqual([...moving].sort(), [...MOVING].sort());
  // Under reduced motion every element and pseudo-element of each moving look gets neither.
  const reduce = lookRules().filter((rule) => rule.media === '(prefers-reduced-motion: reduce)');
  for (const id of moving) {
    const covered = reduce.find((rule) => ['*', '*::before', '*::after'].every((part) =>
      splitSelectors(rule.selector).includes(`html[data-zd-display="${id}"] ${part}`)));
    assert.ok(covered, `${id}: reduced-motion rule`);
    for (const property of ['animation', 'transition']) {
      assert.equal(covered.style.getPropertyValue(property), 'none', `${id}: ${property}`);
      assert.equal(covered.style.getPropertyPriority(property), 'important', `${id}: ${property} !important`);
    }
  }
  // Nothing that re-renders on input animates: the generators rebuild #output-row on every keystroke.
  for (const rule of lookRules()) {
    if (rule.style.getPropertyValue('animation') && rule.media !== '(prefers-reduced-motion: reduce)') {
      assert.doesNotMatch(rule.selector, /#output-row/, rule.selector);
    }
  }
});

test('no scale or rotate on anything that holds a tone canvas (they measure the word with getBoundingClientRect)', () => {
  const pages = ['pronunciation.html', 'homophones.html', 'pronguide.html', 'zd-extension/frame.html'];
  for (const rule of lookRules()) {
    const move = rule.style.getPropertyValue('transform');
    if (!/rotate|scale|skew|matrix/.test(move)) continue;
    for (const selector of splitSelectors(rule.selector).map((text) => text.replace(/::?(?:before|after)\b/g, ''))) {
      if (/::?before|::?after/.test(rule.selector) && splitSelectors(rule.selector).every((text) => /::?(?:before|after)/.test(text))) continue;
      for (const page of pages) {
        const {document} = builtPage(page);
        const id = selector.match(/data-zd-display="([a-z-]+)"/)[1];
        zdLook.apply(document.documentElement, id);
        for (const element of Array.from(document.querySelectorAll(selector))) {
          const words = '#output-row, #legend dl, #zoopdog-popup-body, #textfield';
          assert.ok(!element.closest(words) && !element.querySelector(words), `${page}: ${selector} turns a word container`);
        }
      }
    }
  }
});
