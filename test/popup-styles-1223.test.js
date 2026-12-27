'use strict';

// The popup card styles of the 2026-12-23 round (docs/2026-12-20-style-ideas-research.md, P1-P4; docs/looks.md
// "Popup style"): each is a choice of the Popup style menu (the demo page and both popup userscripts), drawn by
// plain rules in css/look-popup.css for the frame (html.zd-look-frame) and the userscript popup alike. Data, order
// and actions are unchanged: these tests read the computed style of a card built like the frame's template.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const { registry } = require('./support/zd-look.js');

const CSS = fs.readFileSync(path.join(__dirname, '..', 'css/look-popup.css'), 'utf8');
// The round's section ends where the next round's begins (test/popup-styles-1226.test.js).
const SECTION = CSS.slice(
  CSS.indexOf('/* -- Popup styles of the 2026-12-23 round'),
  CSS.indexOf('/* -- Popup styles of the 2026-12-26 round')
);

/** A card as frame.html's template and popup-render.js build it, under `style`, in the frame or the userscript. */
function card(style, { userscript = false } = {}) {
  const definition = `<div class="zd-definition"><h1 lang="vi">hạnh phúc</h1><div class="zd-pronunciation">hạnh phúc</div>
    <ul><li class="zoopdog-cjk-def" lang="vi-Hani">幸福</li><li><span class="zoopdog-pos">n</span>happiness</li><li>blessing</li></ul></div>`;
  const html = userscript
    ? `<html><body><div id="zoopdog-userscript-popup" data-zd-popup-style="${style}"><div id="zoopdog-userscript-popup-body">${definition}</div></div></body></html>`
    : `<html class="zd-look-frame" data-zd-page="frame" data-zd-popup-style="${style}"><body><div id="zoopdog-popup-body">${definition}</div></body></html>`;
  const { window } = new JSDOM(html);
  const sheet = window.document.createElement('style');
  sheet.textContent = SECTION;
  window.document.head.appendChild(sheet);
  const $ = (selector) => window.document.querySelector(selector);
  /** The value the section's last matching rule declares (jsdom computes no shorthand that holds var()). */
  const declared = (element, property, pseudo = '') => {
    let value = '';
    for (const rule of Array.from(sheet.sheet.cssRules)) {
      const [selector, own] = rule.selectorText.split(/(?=::)/);
      if ((own || '') === pseudo && element.matches(selector) && rule.style.getPropertyValue(property))
        value = rule.style.getPropertyValue(property);
    }
    return value;
  };
  return {
    window,
    $,
    declared,
    css: (element, property, pseudo) => window.getComputedStyle(element, pseudo).getPropertyValue(property),
  };
}

/** The ids of the menu, in order. */
const ids = () => Array.from(registry.popupStyles, ({ id }) => id);

test('the round adds its popup styles to the menu after Script & Meaning; Standard stays first', () => {
  assert.equal(ids()[0], 'standard');
  const at = ids().indexOf('script-meaning');
  assert.deepEqual(ids().slice(at + 1, at + 5), ['hanging', 'chips', 'sense-line', 'receipt']);
  const { window } = new JSDOM('');
  const root = window.document.documentElement;
  registry.paintPopupStyle(root, 'hanging');
  assert.equal(root.dataset.zdPopupStyle, 'hanging');
  registry.paintPopupStyle(root, 'not-a-style');
  assert.equal(root.dataset.zdPopupStyle, 'standard');
});

test("the section is plain CSS: no nesting, every rule scoped to one of the round's styles", () => {
  const { window } = new JSDOM(`<style>${SECTION}</style>`);
  const rules = Array.from(window.document.styleSheets[0].cssRules);
  assert.ok(rules.length >= 4);
  for (const rule of rules) {
    assert.ok(rule.selectorText, rule.cssText.slice(0, 60));
    assert.match(rule.selectorText, /\[data-zd-popup-style="(?:hanging|chips|sense-line|receipt)"\]/);
    assert.doesNotMatch(rule.cssText, /\{[^}]*\{/, 'nested rule');
  }
});

test('hanging: the headword floats in a left gutter, everything else hangs beside it behind a rule', () => {
  for (const userscript of [false, true]) {
    const { $, css } = card('hanging', { userscript });
    const h1 = $('.zd-definition > h1');
    assert.equal(css(h1, 'float'), 'left');
    assert.equal(css(h1, 'text-align'), 'right');
    assert.equal(css($('.zd-definition'), 'display'), 'flow-root');
    for (const part of [$('.zd-pronunciation'), $('.zd-definition > ul')])
      assert.match(css(part, 'border-left'), /^2px solid var\(--zd-look-edge, #806d55\)$/);
    // Standard is untouched.
    const standard = card('standard', { userscript });
    assert.equal(standard.css(standard.$('.zd-definition > h1'), 'float'), '');
  }
});

test('hanging: one gutter in px for the headword and every part beside it, so the rule is one straight line', () => {
  // The frame's headword is 18pt, its pronunciation 16px and its senses 10pt (zoopdog-frame.styl); the userscript's
  // 14pt, 14px and 10pt (popupdict.css). A gutter in em would be a different width on each, and the rule (each
  // part's left border) would cross the headword and step in at the senses (the 2026-12-23 render sheet).
  for (const [userscript, gutter] of [
    [false, '120px'],
    [true, '104px'],
  ]) {
    const { $, css, declared } = card('hanging', { userscript });
    const entry = $('.zd-definition');
    const h1 = $('.zd-definition > h1');
    assert.equal(declared(entry, '--zd-hang-gutter'), gutter);
    assert.equal(css(h1, 'width'), 'var(--zd-hang-gutter)');
    for (const part of [$('.zd-pronunciation'), $('.zd-definition > ul')])
      assert.equal(css(part, 'margin-left'), 'var(--zd-hang-gutter)', part.outerHTML.slice(0, 30));
    // Nothing in the section sizes the gutter with a font-relative unit.
    for (const rule of SECTION.match(/hanging"\][^{]*\{[^}]*\}/g))
      assert.doesNotMatch(rule, /(?:width|margin-left|--zd-hang-gutter):[^;]*\d(?:em|rem|ch|ex)\b/, rule.slice(0, 80));
    // A long headword wraps inside the gutter instead of crossing the rule.
    assert.equal(css(h1, 'overflow-wrap'), 'anywhere');
    assert.equal(css(h1, 'box-sizing'), 'border-box');
  }
});

test("hanging: the first entry's pronunciation keeps the pinned popup's 📌 corner clear", () => {
  for (const [userscript, room] of [
    [false, '28px'],
    [true, '22px'],
  ]) {
    const { window, css } = card('hanging', { userscript });
    const [first] = window.document.querySelectorAll('.zd-pronunciation');
    assert.equal(css(first, 'padding-right'), room);
    // A second entry (lower down) needs no room.
    const body = first.closest('.zd-definition').parentElement;
    body.insertAdjacentHTML(
      'beforeend',
      '<div class="zd-definition"><h1>ba</h1><div class="zd-pronunciation">ba</div></div>'
    );
    assert.equal(css(body.lastElementChild.querySelector('.zd-pronunciation'), 'padding-right'), '');
  }
});

test('chips: the senses wrap as rounded pills, the Hán–Nôm forms as square chips, the part of speech a badge', () => {
  for (const userscript of [false, true]) {
    const { $, css, declared } = card('chips', { userscript });
    const list = $('.zd-definition > ul');
    assert.equal(css(list, 'display'), 'flex');
    assert.equal(css(list, 'flex-wrap'), 'wrap');
    assert.equal(css(list, 'list-style'), 'none');
    const sense = $('.zd-definition > ul > li:not(.zoopdog-cjk-def)');
    assert.equal(css(sense, 'border-radius'), '999px');
    assert.equal(declared(sense, 'border'), '1px solid var(--zd-look-edge, #806d55)');
    assert.equal(css($('li.zoopdog-cjk-def'), 'border-radius'), '0.3em');
    assert.equal(css($('.zoopdog-pos'), 'border-radius'), '999px');
    // Every sense is still there, in order.
    assert.deepEqual(
      Array.from(list.children, (li) => li.textContent),
      ['幸福', 'nhappiness', 'blessing']
    );
  }
});

test('sense line: the list is a vertical line and each sense a ringed dot on it (decoration only)', () => {
  for (const userscript of [false, true]) {
    const { $, css, declared } = card('sense-line', { userscript });
    const list = $('.zd-definition > ul');
    assert.equal(declared(list, 'border-left'), '2px solid var(--zd-look-edge, #806d55)');
    assert.equal(css(list, 'list-style'), 'none');
    const sense = $('.zd-definition > ul > li:not(.zoopdog-cjk-def)');
    assert.equal(css(sense, 'position'), 'relative');
    assert.equal(declared(sense, 'content', '::before'), '""');
    assert.equal(declared(sense, 'border-radius', '::before'), '50%');
    assert.equal(declared(sense, 'left', '::before'), 'calc(-1.1em - 6px)');
    // The Hán–Nôm row's dot is a square on the panel colour.
    assert.equal(declared($('li.zoopdog-cjk-def'), 'border-radius', '::before'), '2px');
  }
});

test('receipt: a framed slip with a centred headword over a double rule, dashed rows and a torn zigzag edge', () => {
  for (const userscript of [false, true]) {
    const { $, css, declared } = card('receipt', { userscript });
    const entry = $('.zd-definition');
    assert.equal(css(entry, 'position'), 'relative');
    assert.equal(declared(entry, 'content', '::after'), '""');
    assert.equal(declared(entry, 'bottom', '::after'), '-8px');
    const edge = declared(entry, 'background', '::after');
    assert.match(
      edge,
      /^linear-gradient\(135deg, var\(--zd-look-edge, #806d55\) 50%, transparent 50%\) 0 0 \/ 12px 8px repeat-x,/
    );
    assert.match(edge, /linear-gradient\(225deg, /);
    // Room under each entry for its torn edge.
    assert.equal(declared(entry, 'margin'), '0.3em var(--zd-receipt-pin-room, 0) 1.2em 0');
    assert.equal(css($('.zd-definition > h1'), 'text-align'), 'center');
    assert.equal(declared($('.zd-definition > h1'), 'border-bottom'), '3px double var(--zd-look-edge, #806d55)');
    assert.equal(declared($('.zd-definition > ul > li'), 'border-bottom'), '1px dashed var(--zd-look-edge, #806d55)');
  }
});

test("receipt: the slips stop short of the pinned popup's 📌, and the frame's pin is painted above them", () => {
  // Frame: the pin is fixed 15 px from the right, 16pt wide; the html has 20 px side margins. 28 px keeps the slip's
  // edge 6 px or more left of it. Userscript: the pin is 8 px in, 12pt; the popup has 14 px padding.
  for (const [userscript, room] of [
    [false, '28px'],
    [true, '22px'],
  ]) {
    const { $, declared } = card('receipt', { userscript });
    assert.equal(declared($('.zd-definition'), '--zd-receipt-pin-room'), room);
  }
  // The userscript's docked sheet (data-zd-placement) hides the pin and keeps the full width.
  const docked = card('receipt', { userscript: true });
  docked.$('#zoopdog-userscript-popup').setAttribute('data-zd-placement', 'bottom');
  assert.equal(docked.declared(docked.$('.zd-definition'), '--zd-receipt-pin-room'), '');
  // A slip is positioned (its torn edge is an absolute ::after) and comes after the pin in the frame, so without a
  // z-index on the pin the slip is painted over it (CSS 2 painting order: positioned boxes in tree order).
  const root = path.join(__dirname, '..', 'zd-extension');
  const frame = fs.readFileSync(path.join(root, 'frame.html'), 'utf8');
  assert.ok(frame.indexOf('zoopdog-popup-lock-icon') < frame.indexOf('id="zoopdog-popup-body"'));
  const { window } = new JSDOM(`<style>${fs.readFileSync(path.join(root, 'css/zoopdog-frame.css'), 'utf8')}</style>
    <div id="zoopdog-popup-lock-icon"></div>`);
  const pin = window.getComputedStyle(window.document.getElementById('zoopdog-popup-lock-icon'));
  assert.equal(pin.position, 'fixed');
  assert.ok(Number(pin.zIndex) >= 1, `z-index ${pin.zIndex}`);
});
