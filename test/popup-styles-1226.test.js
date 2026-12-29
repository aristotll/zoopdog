'use strict';

// The popup card styles of the 2026-12-26 round, from GitHub (docs/2026-12-20-style-ideas-research.md, "2026-12-26
// round", G4-G6): E-ink (Mansive/yomitan-eink-css), Handout (edwardtufte/tufte-css) and Pixel frame
// (nostalgic-css/NES.css), all MIT and taken as ideas. Each is a choice of the Popup style menu (the demo page and
// both popup userscripts), drawn by plain rules in css/look-popup.css for the frame and the userscript popup alike;
// data, order and actions are unchanged. Checked in WebKit at 390 and 1280 px (nothing past the frame, the pin
// over no text).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const { registry } = require('./support/zd-look.js');

const CSS = fs.readFileSync(path.join(__dirname, '..', 'css/look-popup.css'), 'utf8');
const SECTION = CSS.slice(
  CSS.indexOf('/* -- Popup styles of the 2026-12-26 round'),
  CSS.indexOf('/* -- Popup styles of the 2026-12-29 round')
);
const ROUND = ['eink', 'handout', 'pixel'];

/** A card as frame.html's template and popup-render.js build it, under `style`, in the frame or the userscript. */
function card(style, { userscript = false } = {}) {
  const definition = `<div class="zd-definition"><h1 lang="vi">hạnh phúc</h1><div class="zd-pronunciation">hạnh phúc</div>
    <ul><li><span class="zoopdog-pos">n</span>happiness</li><li>blessing</li><li class="zoopdog-cjk-def" lang="vi-Hani">幸福</li></ul></div>
    <div class="zd-definition"><h1 lang="vi">hạnh</h1><ul><li>luck</li></ul></div>`;
  const html = userscript
    ? `<html><body><div id="zoopdog-userscript-popup" data-zd-popup-style="${style}"><div id="zoopdog-userscript-popup-body">${definition}</div></div></body></html>`
    : `<html class="zd-look-frame" data-zd-page="frame" data-zd-popup-style="${style}"><body><div id="zoopdog-popup-body">${definition}</div></body></html>`;
  const { window } = new JSDOM(html);
  const sheet = window.document.createElement('style');
  sheet.textContent = SECTION;
  window.document.head.appendChild(sheet);
  const $ = (selector) => window.document.querySelector(selector);
  /** The value the section's last matching rule declares (jsdom computes no shorthand that holds var()). */
  const declared = (element, property) => {
    let value = '';
    for (const rule of Array.from(sheet.sheet.cssRules)) {
      if (element.matches(rule.selectorText) && rule.style.getPropertyValue(property))
        value = rule.style.getPropertyValue(property);
    }
    return value;
  };
  return {
    window,
    $,
    declared,
    css: (element, property) => window.getComputedStyle(element).getPropertyValue(property),
  };
}

const ids = () => Array.from(registry.popupStyles, ({ id }) => id);

test('the round adds E-ink, Handout and Pixel frame to the menu after Receipt; Standard stays first and default', () => {
  assert.equal(ids()[0], 'standard');
  const at = ids().indexOf('receipt');
  assert.deepEqual(ids().slice(at + 1, at + 1 + ROUND.length), ROUND);
  assert.equal(
    Array.from(registry.popupStyles.slice(at + 1, at + 1 + ROUND.length), ({ label }) => label).join(' | '),
    'E-ink | Handout | Pixel frame'
  );
  const { window } = new JSDOM('');
  const root = window.document.documentElement;
  registry.paintPopupStyle(root, 'pixel');
  assert.equal(root.dataset.zdPopupStyle, 'pixel');
  registry.paintPopupStyle(root, 'nes');
  assert.equal(root.dataset.zdPopupStyle, 'standard');
});

test('the section is plain CSS: no nesting, every rule scoped to one of the round styles, no motion, no fetch', () => {
  const { window } = new JSDOM(`<style>${SECTION}</style>`);
  const rules = Array.from(window.document.styleSheets[0].cssRules);
  assert.ok(rules.length >= 10);
  for (const rule of rules) {
    assert.ok(rule.selectorText, rule.cssText.slice(0, 60));
    for (const part of rule.selectorText.split(/,(?![^(]*\))/))
      assert.match(part, /\[data-zd-popup-style="(?:eink|handout|pixel)"\]/, part);
    assert.doesNotMatch(rule.cssText, /\{[^}]*\{/, 'nested rule');
    assert.doesNotMatch(rule.cssText, /transition|animation|url\(|:hover|transform/, rule.selectorText);
  }
});

test('e-ink: a hollow square part-of-speech badge, square bullets, an ink rule between entries, no card shadow', () => {
  for (const userscript of [false, true]) {
    const { $, css, declared } = card('eink', { userscript });
    const pos = $('.zoopdog-pos');
    assert.match(css(pos, 'border-radius'), /^0(px)?$/);
    assert.equal(declared(pos, 'background'), 'var(--zd-look-card, #fff)');
    assert.equal(declared(pos, 'color'), 'var(--zd-look-ink, #291e17)');
    assert.equal(declared(pos, 'outline'), '1px solid var(--zd-look-ink, #291e17)');
    assert.equal(css($('.zd-definition > ul'), 'list-style'), 'square');
    assert.equal(declared($('.zd-definition > ul'), 'border-bottom'), '2px solid var(--zd-look-ink, #291e17)');
    // The last entry needs no rule under it.
    assert.equal(declared($('.zd-definition:last-child > ul'), 'border-bottom'), '');
  }
  const { $, css } = card('eink', { userscript: true });
  assert.equal(css($('#zoopdog-userscript-popup'), 'box-shadow'), 'none');
  assert.match(css($('#zoopdog-userscript-popup'), 'border-radius'), /^0(px)?$/);
});

test('handout: a book serif for the senses, an italic headword at normal weight, no bullets, an italic part of speech', () => {
  for (const userscript of [false, true]) {
    const { $, css, declared } = card('handout', { userscript });
    const h1 = $('.zd-definition > h1');
    assert.equal(css(h1, 'font-style'), 'italic');
    assert.equal(css(h1, 'font-weight'), '400');
    assert.match(css(h1, 'font-family'), /^"Noto Serif", "Palatino Linotype"/);
    const list = $('.zd-definition > ul');
    assert.equal(css(list, 'list-style'), 'none');
    assert.match(css(list, 'font-family'), /serif$/);
    assert.equal(css(list, 'font-variant-numeric'), 'oldstyle-nums');
    const pos = $('.zoopdog-pos');
    assert.equal(declared(pos, 'background'), 'none');
    assert.equal(css(pos, 'font-style'), 'italic');
    assert.equal(declared(pos, 'color'), 'var(--zd-look-muted, #5f4e40)');
    // The Hán–Nôm line keeps lining figures and is not given the serif here (its own face stays).
    assert.equal(css($('li.zoopdog-cjk-def'), 'font-variant-numeric'), 'normal');
  }
});

test('pixel frame: an ink frame with open (notched) corners from four one-sided shadows, the headword on its top edge', () => {
  for (const userscript of [false, true]) {
    const { $, css, declared } = card('pixel', { userscript });
    const entry = $('.zd-definition');
    const shadow = declared(entry, 'box-shadow').replace(/\s+/g, ' ');
    const ink = 'var(--zd-look-ink, #291e17)';
    assert.equal(
      shadow,
      `0 -4px 0 0 ${ink}, 0 4px 0 0 ${ink}, -4px 0 0 0 ${ink}, 4px 0 0 0 ${ink}`,
      'one-sided shadows with no spread leave each 4 px corner square empty'
    );
    // flow-root keeps the headword's negative margin from collapsing through the entry's top.
    assert.equal(css(entry, 'display'), 'flow-root');
    const h1 = $('.zd-definition > h1');
    assert.equal(css(h1, 'display'), 'table');
    assert.match(css(h1, 'margin-top'), /^-/);
    assert.equal(declared(h1, 'background'), declared(entry, 'background'));
    // The frame is the card's 200 px minimum, the senses fit inside it (WebKit: no sense past the frame).
    assert.equal(css(entry, 'min-width'), '200px');
    assert.match(css($('.zd-definition > ul'), 'min-width'), /^0(px)?$/);
    // Equal side margins of 4 px: room for the side shadows, and nothing kept for the pin on the right, which
    // the frame's width-0 measurement would not count (the senses then ran past the frame).
    assert.equal(css(entry, 'margin-left'), '4px');
    assert.equal(css(entry, 'margin-right'), '4px');
  }
});
