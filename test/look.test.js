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
  for (const id of [
    'conversation',
    'ledger',
    'ledger-sheet',
    'split',
    'deck',
    'glass',
    'paper',
    'lacquer',
    'press',
    'specimen',
    'exhibit',
    'dongho',
    'northsouth',
    'calm',
    'chunky',
    'bento',
    'airmail',
    'gachbong',
    'highlighter',
  ]) {
    assert.equal(looks.isKnown(id), true);
    select.value = id;
    select.dispatchEvent(new window.Event('change'));
    assert.equal(window.document.documentElement.dataset.appLook, id);
  }
  looks.paint(window.document.documentElement, 'unknown');
  assert.equal(window.document.documentElement.dataset.appLook, 'classic');
  window.close();
});

// docs/2026-12-20-style-ideas-research.md, M1: a picked look cross-fades where View Transitions exist and motion is allowed.
test('a look picked on a site page cross-fades once; reduced motion, no API, a throwing API or a host page switch at once', () => {
  const run = ({ site = true, motion = true, api = 'ok' } = {}) => {
    const { window } = new JSDOM(`<html${site ? ' data-zd-site' : ''}><select></select></html>`, {
      runScripts: 'outside-only',
    });
    const looks = window.eval(read('zd-extension/js/zd-looks.js') + '\nzdLooks;');
    const doc = window.document;
    let transitions = 0;
    window.matchMedia = (query) => ({ matches: query === '(prefers-reduced-motion: no-preference)' && motion });
    if (api !== 'none') {
      doc.startViewTransition = (update) => {
        transitions += 1;
        if (api === 'throw') throw new Error('no transition');
        update();
        return { ready: Promise.reject(new Error('skipped')) };
      };
    }
    const stored = [];
    let painted = 0;
    const controller = looks.create({ read: () => 'classic', write: (id) => stored.push(id) }, (id) => {
      painted += 1;
      looks.paint(doc.documentElement, id);
    });
    const select = doc.querySelector('select');
    controller.bind(select);
    painted = 0;
    select.value = 'calm';
    select.dispatchEvent(new window.Event('change'));
    const result = { transitions, painted, look: doc.documentElement.dataset.appLook, stored };
    window.close();
    return result;
  };
  assert.deepEqual(run(), { transitions: 1, painted: 1, look: 'calm', stored: ['calm'] });
  assert.deepEqual(run({ motion: false }), { transitions: 0, painted: 1, look: 'calm', stored: ['calm'] });
  assert.deepEqual(run({ api: 'none' }), { transitions: 0, painted: 1, look: 'calm', stored: ['calm'] });
  assert.deepEqual(run({ api: 'throw' }), { transitions: 1, painted: 1, look: 'calm', stored: ['calm'] });
  assert.deepEqual(run({ site: false }), { transitions: 0, painted: 1, look: 'calm', stored: ['calm'] });
});

test('every Look the registry offers has the shared --zd-look-* palette, so look-site.css never paints an undefined colour', () => {
  // look-site.css sets html/body to var(--zd-look-paper) for every look except Classic; a look with no block in
  // look-tokens.css left the page transparent (dark text on the browser's own canvas, found by the look sweep
  // after the 2026-12-20 quality-pass merge brought six looks that only had look.styl tokens).
  const { window } = new JSDOM('', { runScripts: 'outside-only' });
  const looks = window.eval(read('zd-extension/js/zd-looks.js') + '\nzdLooks;');
  const tokens = read('css/look-tokens.css');
  for (const { id } of looks.options) {
    if (id === 'classic') continue;
    const block = tokens.match(new RegExp(`\\[data-app-look="${id}"\\] \\{([^}]*)\\}`));
    assert.ok(block, `${id} has a block in look-tokens.css`);
    for (const name of ['paper', 'card', 'edge', 'ink', 'accent', 'muted', 'panel', 'nav', 'nav-ink']) {
      assert.match(block[1], new RegExp(`--zd-look-${name}:`), `${id} --zd-look-${name}`);
    }
  }
});
