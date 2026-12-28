'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const { registry } = require('./support/zd-look.js');

const CSS = fs.readFileSync(path.join(__dirname, '..', 'css/look-popup.css'), 'utf8');
const SECTION = CSS.slice(CSS.indexOf('/* -- Popup styles of the 2026-12-29 round'));
const ROUND = ['sense-mosaic', 'interlinear', 'anchor-reader'];
const definition = `<div class="zd-definition"><h1 lang="vi">sinh hoạt</h1><div class="zd-pronunciation">sinh hoạt</div>
  <ul><li><span class="zoopdog-headword">Sinh Hoạt</span><span class="zoopdog-pos">noun</span>daily activity</li>
  <li>living</li><li class="zoopdog-cjk-def" lang="vi-Hani">生活 · 𣎃</li><li><span class="zoopdog-pos">verb</span>participate</li></ul>
  <button data-zd-action="nom">Add Nôm</button></div>`;

function card(style, { userscript = false, placement = false, peek = false } = {}) {
  const attr = `data-zd-popup-style="${style}" ${peek ? 'data-zd-view="peek"' : ''}`;
  const html = userscript
    ? `<html><body><div id="zoopdog-userscript-popup" ${attr} ${placement ? 'data-zd-placement="bottom"' : ''}>
      <div id="zoopdog-userscript-popup-body">${definition}</div></div><ul id="host"><li>Host list</li></ul></body></html>`
    : `<html class="zd-look-frame" data-zd-page="frame" ${attr}><body><div id="zoopdog-popup-body">${definition}</div></body></html>`;
  const { window } = new JSDOM(html);
  const sheet = window.document.createElement('style');
  sheet.textContent = SECTION;
  window.document.head.appendChild(sheet);
  const $ = (selector) => window.document.querySelector(selector);
  const declared = (element, property) => {
    let value = '';
    for (const rule of Array.from(sheet.sheet.cssRules)) {
      if (element.matches(rule.selectorText) && rule.style.getPropertyValue(property))
        value = rule.style.getPropertyValue(property);
    }
    return value;
  };
  return { window, $, declared };
}

test('new styles append to Popup style, are persisted independently and fall back to Standard', () => {
  const ids = Array.from(registry.popupStyles, ({ id }) => id);
  assert.deepEqual(ids.slice(ids.indexOf('pixel') + 1, ids.indexOf('pixel') + 1 + ROUND.length), ROUND);
  assert.equal(ids[0], 'standard');
  const { window } = new JSDOM('<select></select>', { url: 'https://example.test/' });
  const root = window.document.documentElement;
  root.dataset.appLook = 'reading-room';
  root.dataset.zdView = 'deep-dive';
  let stored = '';
  const storage = { read: () => stored, write: (id) => (stored = id) };
  const controller = registry.create(storage, (value) => registry.paintPopupStyle(root, value), registry.popupStyles);
  const menu = window.document.querySelector('select');
  controller.bind(menu);
  for (const id of ROUND) {
    menu.value = id;
    menu.dispatchEvent(new window.Event('change'));
    assert.equal(stored, id);
    assert.equal(root.dataset.zdPopupStyle, id);
    assert.equal(root.dataset.appLook, 'reading-room');
    assert.equal(root.dataset.zdView, 'deep-dive');
  }
  registry.create(storage, (value) => registry.paintPopupStyle(root, value), registry.popupStyles);
  assert.equal(root.dataset.zdPopupStyle, 'anchor-reader');
  registry.paintPopupStyle(root, 'not-a-style');
  assert.equal(root.dataset.zdPopupStyle, 'standard');
  window.close();
});

test('new styles use flat owned selectors, no motion or concealment', () => {
  const { window } = new JSDOM(`<style>${SECTION}</style>`);
  const rules = Array.from(window.document.styleSheets[0].cssRules);
  assert.ok(rules.length >= 10);
  for (const rule of rules) {
    assert.match(rule.selectorText, /\[data-zd-popup-style="(?:sense-mosaic|interlinear|anchor-reader)"\]/);
    assert.doesNotMatch(
      rule.cssText,
      /\{[^}]*\{|transition|animation|url\(|:hover|transform|display:\s*none|visibility|grid-auto-flow:\s*dense|\border\s*:/
    );
  }
  window.close();
});

test('Mosaic has intrinsic wrapping grid rows, script spans the full row, Peek and Standard keep original geometry', () => {
  for (const userscript of [false, true]) {
    const mosaic = card('sense-mosaic', { userscript });
    const { $, declared } = mosaic;
    assert.equal(declared($('.zd-definition > ul'), 'display'), 'grid');
    assert.match(
      declared($('.zd-definition > ul'), 'grid-template-columns'),
      /repeat\(auto-fit, minmax\(min\(100%, 10em\), 1fr\)\)/
    );
    assert.equal(declared($('.zoopdog-cjk-def'), 'grid-column'), '1 / -1');
    assert.equal(declared($('.zd-definition > ul > li'), 'overflow-wrap'), 'anywhere');
    assert.deepEqual(
      Array.from(mosaic.window.document.querySelectorAll('.zd-definition > ul > li'), (li) => li.textContent),
      ['Sinh Hoạtnoundaily activity', 'living', '生活 · 𣎃', 'verbparticipate']
    );
    if (userscript) assert.equal(declared($('#host'), 'display'), '');
    mosaic.window.close();
    for (const options of [{ userscript, peek: true }, { userscript }]) {
      const other = card(options.peek ? 'sense-mosaic' : 'standard', options);
      assert.equal(other.declared(other.$('.zd-definition > ul'), 'display'), '');
      other.window.close();
    }
  }
});

test('Interlinear stacks the actual alias and POS without adding placeholders or moving actions', () => {
  for (const userscript of [false, true]) {
    const { window, $, declared } = card('interlinear', { userscript });
    assert.equal(declared($('.zoopdog-headword'), 'display'), 'block');
    assert.equal(declared($('.zoopdog-pos'), 'display'), 'table');
    assert.equal(declared($('.zd-definition > ul > li'), 'overflow-wrap'), 'anywhere');
    assert.equal(window.document.querySelectorAll('.zoopdog-headword').length, 1);
    assert.equal(window.document.querySelectorAll('.zoopdog-pos').length, 2);
    assert.equal($('[data-zd-action]').textContent, 'Add Nôm');
    assert.equal($('[data-zd-action]').previousElementSibling.tagName, 'UL');
    window.close();
  }
});

test('Anchor Reader sticks only the reference headword, not the mobile dock toolbar or arbitrary host headings', () => {
  for (const options of [{ userscript: false }, { userscript: true }, { userscript: true, placement: true }]) {
    const { window, $, declared } = card('anchor-reader', options);
    const h1 = $('.zd-definition > h1');
    assert.equal(declared(h1, 'position'), options.placement ? '' : 'sticky');
    assert.equal(declared(h1, 'top'), options.placement ? '' : '0');
    assert.equal(declared(h1, 'background'), 'var(--zd-look-card, #fbf8f2)');
    assert.equal(declared($('[data-zd-action]'), 'position'), '');
    window.close();
  }
});

test('Interlinear and Anchor Reader replace a former inline width only inside the sandbox', () => {
  for (const style of ['interlinear', 'anchor-reader']) {
    const { window, $, declared } = card(style);
    assert.equal(declared($('#zoopdog-popup-body'), 'width'), 'fit-content');
    assert.match(declared($('#zoopdog-popup-body'), 'max-width'), /100vw - 40px/);
    assert.equal(declared($('.zd-definition > ul'), 'max-width'), '100%');
    window.close();
  }
});
