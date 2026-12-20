'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('each website page exposes exactly one Look picker and loads the shared registry early', () => {
  for (const page of ['index', 'popupdict', 'pronunciation', 'homophones', 'pronguide']) {
    const html = read(`${page}.html`);
    const { document } = new JSDOM(html).window;
    const controls = document.querySelectorAll('[data-zd-look-control]');
    assert.equal(controls.length, 1, page);
    assert.equal(controls[0].querySelectorAll('select').length, 1, page);
    assert.match(controls[0].textContent, /Look/, page);
    assert.equal(document.documentElement.dataset.zdPage, page);
    assert.match(html.slice(0, html.indexOf('</head>')), /<script src="zd-extension\/js\/zd-looks\.js"><\/script>/);
  }
});

test('each added Look is available to the shared controller and paints its registered id', () => {
  const { window } = new JSDOM('<select></select>', { runScripts: 'outside-only' });
  const looks = window.eval(read('zd-extension/js/zd-looks.js') + '\nzdLooks;');
  const select = window.document.querySelector('select');
  const controller = looks.create({ read: () => 'classic', write() {} }, (id) =>
    looks.paint(window.document.documentElement, id)
  );
  controller.bind(select);
  for (const id of ['conversation', 'ledger', 'ledger-sheet', 'split', 'deck', 'glass', 'paper', 'lacquer', 'press']) {
    assert.equal(looks.isKnown(id), true);
    select.value = id;
    select.dispatchEvent(new window.Event('change'));
    assert.equal(window.document.documentElement.dataset.appLook, id);
  }
  looks.paint(window.document.documentElement, 'unknown');
  assert.equal(window.document.documentElement.dataset.appLook, 'classic');
  window.close();
});
