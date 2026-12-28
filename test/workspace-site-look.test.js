'use strict';

// Tile style "Site look" (js/workspace/ws-skin.js, 2026-12-28): the Workspace takes the look chosen on the other pages.
// Until then it was the one page of the site that no look reached. The look is only read here, never written, and its
// palette is fetched only while this style is on.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { bootWorkspace, memoryStorage, root } = require('./support/workspace-dom');

const TOKENS = fs.readFileSync(path.join(root, 'css/look-tokens.css'), 'utf8');
const CSS = fs.readFileSync(path.join(root, 'css/workspace.css'), 'utf8');

function open(look) {
  const storage = memoryStorage();
  if (look) storage.setItem('app.look', look);
  const { document } = bootWorkspace({ storage });
  const pick = (id) => {
    const select = document.getElementById('zd-ws-tile-style');
    select.value = id;
    select.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
  };
  return {
    storage,
    html: document.documentElement,
    pick,
    sheets: () => document.querySelectorAll('link[data-zd-ws-look]'),
  };
}

test('the saved look is put on <html> with its palette, once, and taken off again by any other style', () => {
  const { html, pick, sheets, storage } = open('ink');
  assert.equal(html.dataset.appLook, undefined, 'Board is the default and knows no look');
  assert.equal(sheets().length, 0, 'and fetches no palette');
  pick('site-look');
  assert.equal(html.dataset.appLook, 'ink');
  assert.ok(html.classList.contains('zd-look-site'));
  assert.equal(sheets()[0].getAttribute('href'), 'css/look-tokens.css');
  pick('cork');
  assert.equal(html.dataset.appLook, undefined);
  assert.ok(!html.classList.contains('zd-look-site'));
  pick('site-look');
  assert.equal(sheets().length, 1);
  assert.equal(storage.getItem('app.look'), 'ink', 'the choice of the other pages is left alone');
});

test('Classic, no choice or a broken one leaves the Workspace in its own colours', () => {
  for (const look of ['', 'classic', '"><script>']) {
    const { html, pick, sheets } = open(look);
    pick('site-look');
    assert.equal(html.dataset.appLook, undefined, look);
    assert.equal(sheets().length, 0, look);
  }
});

test('every colour of the style comes from a token the palette has, with the Workspace’s own behind it', () => {
  const used = [...CSS.matchAll(/\[data-zd-ws-skin="site-look"\][^{]*\{([^}]*)\}/g)].flatMap(([, body]) => [
    ...body.matchAll(/var\((--zd-look-[\w-]+)(,?)/g),
  ]);
  assert.ok(used.length >= 12);
  for (const [, token, fallback] of used) {
    assert.ok(TOKENS.includes(`${token}:`), token);
    assert.equal(fallback, ',', `${token} needs a colour for Classic, which has no palette`);
  }
});
