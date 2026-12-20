'use strict';

// Responsive, consistency and polish round (docs/2026-12-18-responsive-polish.md; owner 2026-12-18: "fix
// button size in mobile", "ui buttons groups consistency"). The website's one size scale lives in
// css/metrics.styl; these tests check it in the resolved cascade (test/support/css-cascade.js) at phone,
// tablet and desktop widths, in Classic and in every look.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const zdLook = require('node:vm').runInNewContext(
  fs.readFileSync(path.join(__dirname, '../zd-extension/js/zd-looks.js'), 'utf8') + '\nzdLooks;'
);
const { viewport, cascaded, builtPage } = require('./support/css-cascade');

const root = path.join(__dirname, '..');
const SITE_PAGES = ['index.html', 'popupdict.html', 'pronunciation.html', 'homophones.html', 'pronguide.html'];
const LOOKS = zdLook.options.map((look) => look.id);
const PHONE = viewport(390, { touch: true });
const SMALL_PHONE = viewport(320, { touch: true });
const TABLET = viewport(768, { touch: true });
const DESKTOP = viewport(1280);

function page(name, look = 'classic') {
  const window = builtPage(name);
  if (look !== 'classic') zdLook.paint(window.document.documentElement, look);
  return window;
}

test('nav: the links and the Look picker are one control height (28 px with a mouse, 44 px on touch), in every look', () => {
  for (const name of SITE_PAGES) {
    for (const look of LOOKS) {
      const window = page(name, look);
      const select = window.document.querySelector('nav .zd-site-look select');
      const links = Array.from(window.document.querySelectorAll('nav > a'));
      assert.ok(links.length >= 4, name);
      for (const [at, height] of [
        [DESKTOP, '28px'],
        [TABLET, '44px'],
        [PHONE, '44px'],
        [SMALL_PHONE, '44px'],
      ]) {
        const where = `${name} ${look} ${height}`;
        // An explicit height: iOS Safari ignores min-height on a native <select>.
        assert.equal(cascaded(window, select, 'height', at), height, where);
        assert.equal(cascaded(window, select, 'box-sizing', at), 'border-box', where);
        for (const link of links) {
          assert.equal(cascaded(window, link, 'min-height', at), height, where);
          assert.equal(cascaded(window, link, 'display', at), 'inline-flex', where);
          assert.equal(cascaded(window, link, 'align-items', at), 'center', where);
        }
      }
    }
  }
});

test('touch screens: every <select> of the site takes 16 px type (no iOS zoom) and a drawn chevron', () => {
  for (const name of SITE_PAGES) {
    for (const look of LOOKS) {
      const window = page(name, look);
      for (const select of Array.from(window.document.querySelectorAll('select'))) {
        const where = `${name} ${look} ${select.id || 'look picker'}`;
        assert.equal(cascaded(window, select, 'font-size', PHONE), '16px', where);
        assert.equal(cascaded(window, select, 'appearance', PHONE), 'none', where);
        // With a mouse the native select stays.
        assert.equal(cascaded(window, select, 'appearance', DESKTOP), null, where);
      }
    }
  }
  // The chevrons: the picker's on its label (a look's background on the select would drop a background
  // image), the dialect menu's as an inline SVG data URI (nothing fetched).
  const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
  const coarse = css.slice(css.indexOf('@media (pointer: coarse)'));
  assert.match(
    coarse,
    /nav \.zd-site-look::after\s*\{[^}]*content: "";[^}]*border-right: 2px solid #4a4440;[^}]*transform: rotate\(45deg\)/
  );
  assert.match(coarse, /#container #dialect-menu\s*\{[^}]*background-image: url\("data:image\/svg\+xml,/);
  assert.doesNotMatch(css, /url\(["']?https?:\/\/(?!fonts\.googleapis)/);
  const look = fs.readFileSync(path.join(root, 'css/look.css'), 'utf8');
  assert.match(
    look,
    /html\[data-app-look\]:is\([^)]+\)\[data-zd-site\] \.zd-site-look::after\s*\{\s*border-right-color: var\(--text\);\s*border-bottom-color: var\(--text\);/
  );
});

test('demo page: the dialect menu is the height of the Retry button beside it, on its own row on a phone', () => {
  for (const look of LOOKS) {
    const window = page('popupdict.html', look);
    const menu = window.document.getElementById('dialect-menu');
    const retry = window.document.getElementById('dictionary-retry');
    for (const [at, height] of [
      [DESKTOP, '32px'],
      [TABLET, '44px'],
      [PHONE, '44px'],
    ]) {
      assert.equal(cascaded(window, menu, 'height', at), height, `${look} menu ${height}`);
      assert.equal(cascaded(window, retry, 'min-height', at), height, `${look} retry ${height}`);
      assert.equal(cascaded(window, menu, 'max-width', at), '100%', look);
    }
    const row = menu.parentElement;
    assert.equal(cascaded(window, row, 'display'), look === 'split' ? 'block' : 'flex', look);
    if (look !== 'split') {
      assert.equal(cascaded(window, row, 'flex-wrap'), 'wrap', look);
      assert.equal(cascaded(window, row, 'gap'), '4px 6px', look);
    }
  }
});

test('one control radius (6 px) across the Classic controls', () => {
  const pron = page('pronunciation.html');
  pron.document.querySelector('.pron').innerHTML = '<button type="button" class="show-all">Show all 179</button>';
  const demo = page('popupdict.html');
  const controls = [
    [pron, pron.document.querySelector('nav > a')],
    [pron, pron.document.querySelector('nav .zd-site-look select')],
    [pron, pron.document.querySelector('#toggle-row .button')],
    [pron, pron.document.querySelector('.show-all')],
    [demo, demo.document.getElementById('dictionary-retry')],
    [demo, demo.document.getElementById('dialect-menu')],
  ];
  for (const [window, element] of controls) {
    assert.equal(cascaded(window, element, 'border-radius'), '6px', element.outerHTML.slice(0, 60));
  }
});

test('tablets: the nav is in the page flow and no look keeps the room left for a fixed nav (R1)', () => {
  for (const look of LOOKS) {
    for (const name of ['pronunciation.html', 'homophones.html', 'index.html', 'popupdict.html']) {
      const window = page(name, look);
      const nav = window.document.querySelector('nav');
      const content = window.document.querySelector('#main, #container');
      for (const width of [701, 768, 834, 932, 1023]) {
        const at = viewport(width, { touch: true });
        const where = `${look} ${name} ${width}`;
        if (look === 'split') {
          // Split's rail sits at the left, not above the page.
          assert.equal(cascaded(window, nav, 'position', at), 'fixed', where);
          continue;
        }
        assert.equal(cascaded(window, nav, 'position', at), 'sticky', where);
        const top =
          cascaded(window, content, 'margin-top', at) || cascaded(window, content, 'margin', at).split(' ')[0];
        assert.ok(parseFloat(top) <= 24, `${where}: ${top}`);
      }
      // A wide screen keeps the fixed nav and the room under it.
      if (look !== 'split') assert.equal(cascaded(window, nav, 'position', viewport(1024)), 'fixed', `${look} ${name}`);
    }
  }
  const guide = page('pronguide.html');
  assert.equal(cascaded(guide, guide.document.getElementById('legend'), 'margin-top', TABLET), '24px');
});

test('phones: the Classic nav uses 13 px links like the looks, so it takes fewer rows on top of the page', () => {
  const window = page('pronunciation.html');
  const link = window.document.querySelector('nav > a');
  assert.equal(cascaded(window, link, 'font-size', PHONE), '13px');
  assert.equal(cascaded(window, link, 'font-size', TABLET), null);
  assert.equal(cascaded(window, window.document.querySelector('nav'), 'row-gap', PHONE), '4px');
});

test("popup userscripts on touch: the github build's Nôm button is 44 px like its -local siblings; modal fields take 16 px (R9, R10)", () => {
  const { documentWithCss } = require('./support/css-cascade');
  const { localModalsHtml } = require('./support/local-modals-html');
  const html =
    '<div id="zoopdog-userscript-popup"><div id="zoopdog-userscript-popup-body">' +
    '<button class="zd-action-btn">+ Đánh dấu Nôm</button>' +
    '<div class="zd-local-actions"><button class="zd-local-btn">Set order</button></div></div></div>' +
    `<div id="zoopdog-userscript-modals">${localModalsHtml()}</div>`;
  const window = documentWithCss(html, ['scripts/userscript/popupdict.css', 'scripts/userscript/popupdict-local.css']);
  const $ = (selector) => window.document.querySelector(selector);
  const touch = viewport(390, { touch: true });
  assert.equal(cascaded(window, $('.zd-action-btn'), 'min-height', touch), '44px');
  assert.equal(cascaded(window, $('.zd-local-btn'), 'min-height', touch), '44px');
  // A mouse keeps the compact 28 px buttons.
  assert.equal(cascaded(window, $('.zd-action-btn'), 'min-height', DESKTOP), '28px');
  const fields = Array.from(window.document.querySelectorAll('.zd-modal label input:not([type="checkbox"])'));
  assert.ok(fields.length >= 5);
  for (const field of fields) {
    assert.equal(
      cascaded(window, field, 'font-size', touch),
      field.classList.contains('zd-nom-order-pick') ? '20px' : '16px',
      field.id
    );
    assert.equal(
      cascaded(window, field, 'font-size', DESKTOP),
      field.classList.contains('zd-nom-order-pick') ? '20px' : '15px',
      field.id
    );
  }
});
