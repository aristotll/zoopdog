'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { bootWorkspace, memoryStorage, settle, tileOrder } = require('./support/workspace-dom');

const railKey = 'zoopdogWorkspaceReadingRail';

test('Reading Rail switches geometry without remounting and jumps to a real collapsed tile', async () => {
  const storage = memoryStorage();
  const w = bootWorkspace({ storage });
  await settle(20);
  const { document, window } = w;
  const id = (str) => document.getElementById('zd-ws-' + str);
  const index = id('reading-rail-index');
  const toggle = id('reading-rail-toggle');
  const input = document.querySelector('.zd-ws-text');
  input.value = 'Bên kia cầu';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  const original = document.querySelector('[data-tile-id="reading-3"]');
  const pane = original.querySelector('.zd-ws-tile-body');
  const requested = w.requested.slice();
  assert.equal(index.hidden, true);
  id('layout').click();
  toggle.click();
  assert.equal(index.hidden, false);
  assert.equal(toggle.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(
    Array.from(index.querySelectorAll('button'), (button) => button.dataset.tile),
    tileOrder(document)
  );
  assert.equal(document.querySelector('.zd-ws-text'), input);
  assert.equal(input.value, 'Bên kia cầu');
  assert.equal(original.querySelector('.zd-ws-tile-body'), pane);
  assert.equal(document.activeElement, id('layout'));
  original.querySelector('[data-zd-ws-action="collapse"]').click();
  let scrolled = false;
  original.scrollIntoView = () => {
    scrolled = true;
  };
  index.querySelector('button[data-tile="reading-3"]').click();
  assert.equal(document.activeElement, original);
  assert.equal(scrolled, true);
  assert.equal(original.classList.contains('is-collapsed'), true, 'jump does not change a collapsed tile');
  id('arrange').click();
  assert.equal(index.hidden, true);
  assert.equal(toggle.getAttribute('aria-pressed'), 'true');
  id('arrange').click();
  assert.equal(index.hidden, false);
  id('layout').click();
  toggle.click();
  assert.equal(index.hidden, true);
  assert.equal(storage.getItem(railKey), null);
  assert.equal(input.value, 'Bên kia cầu');
  assert.deepEqual(w.requested, requested);
  assert.deepEqual(w.network, []);
});

test('Reading Rail loads the local preference and reset returns to the grid', () => {
  const storage = memoryStorage({ [railKey]: 'on' });
  const w = bootWorkspace({ storage });
  assert.equal(w.document.getElementById('zd-ws-reading-rail-index').hidden, false);
  const reset = bootWorkspace({ storage, url: 'https://zoopdog.test/workspace.html?reset' });
  assert.equal(reset.document.getElementById('zd-ws-reading-rail-index').hidden, true);
  assert.equal(storage.getItem(railKey), null);
});

test('Source Dock preserves native text, falls back for collapsed or reordered Text, and excludes Reading Rail', async () => {
  const storage = memoryStorage({ [railKey]: 'on' });
  const w = bootWorkspace({ storage });
  await settle(20);
  const { document } = w;
  const id = (str) => document.getElementById('zd-ws-' + str);
  const board = id('board');
  const editor = document.querySelector('.zd-ws-text');
  editor.value = 'Đây là nguồn.';
  const source = board.firstElementChild;
  const dock = id('source-dock-toggle');
  const key = 'zoopdogWorkspaceSourceDock';
  const seen = () => board.classList.contains('has-source-dock');
  id('layout').click();
  dock.click();
  assert.equal(seen(), true);
  assert.equal(id('reading-rail-index').hidden, true);
  assert.equal(storage.getItem(railKey), null);
  assert.equal(storage.getItem(key), 'on');
  assert.equal(document.activeElement, id('layout'));
  assert.equal(editor, document.querySelector('.zd-ws-text'));
  assert.equal(editor.value, 'Đây là nguồn.');
  const collapse = source.querySelector('[data-zd-ws-action="collapse"]');
  collapse.click();
  assert.equal(seen(), false);
  collapse.click();
  assert.equal(seen(), true);
  id('arrange').click();
  assert.equal(seen(), false);
  source.querySelector('[data-zd-ws-action="later"]').click();
  id('arrange').click();
  assert.equal(seen(), false, 'do not reorder native content to dock a later Text tile');
  id('arrange').click();
  source.querySelector('[data-zd-ws-action="earlier"]').click();
  id('arrange').click();
  assert.equal(seen(), true);
  const reopened = bootWorkspace({ storage });
  assert.equal(reopened.document.getElementById('zd-ws-board').classList.contains('has-source-dock'), true);
  id('layout').click();
  id('reading-rail-toggle').click();
  assert.equal(storage.getItem(key), null);
  assert.equal(id('reading-rail-index').hidden, false);
  assert.equal(seen(), false);
  const reset = bootWorkspace({
    storage: memoryStorage({ [key]: 'on' }),
    url: 'https://zoopdog.test/workspace.html?reset',
  });
  assert.equal(reset.document.getElementById('zd-ws-board').classList.contains('has-source-dock'), false);
  assert.deepEqual(w.network, []);
});
