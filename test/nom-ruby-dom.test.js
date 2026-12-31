'use strict';

// The nom-ruby userscript, as its builder makes it, in a real DOM (jsdom): its toggle button, a page translated after the
// words were annotated, and pages of web components.
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildUserscript, VARIANTS } = require('../scripts/build-nom-userscript');

const wait = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));

// jsdom's MutationObserver holds every node it was told to watch, which a browser's does not: here each shadow root gets an
// observer of its own, so that only the script can keep one alive.
function weakObservers(window) {
  const Real = window.MutationObserver;
  window.MutationObserver = class {
    constructor(callback) {
      this.callback = callback;
      this.page = new Real(callback);
    }
    observe(node, options) {
      (node.nodeType === 11 ? new Real(this.callback) : this.page).observe(node, options);
    }
    takeRecords() {
      return this.page.takeRecords();
    }
    disconnect() {
      this.page.disconnect();
    }
  };
}

/** @param {import('node:test').TestContext} t @param {string} body @param {(window: any) => void} [prepare] */
async function nomPage(t, body, prepare = () => {}) {
  const { JSDOM } = require('jsdom');
  const { window } = new JSDOM(`<!doctype html><html><head></head><body>${body}</body></html>`, {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    url: 'https://example.test/',
  });
  t.after(() => window.close());
  const document = window.document;
  Object.defineProperty(document, 'hidden', { get: () => false });
  /** @type {ShadowRoot | undefined} the toggle button's closed root */
  let closed;
  const attach = window.Element.prototype.attachShadow;
  window.Element.prototype.attachShadow = function (init) {
    const root = attach.call(this, init);
    if (init.mode === 'closed') closed = root;
    return root;
  };
  prepare(window);
  window.eval(buildUserscript({ 'kinh tế': '經濟' }, {}, VARIANTS[0]));
  await wait(150);
  const button = closed.querySelector('button');
  return {
    window,
    document,
    async turnOff() {
      button.dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true }));
      await wait(50);
    },
    async renderAgain() {
      button.click();
      await wait(500);
    },
  };
}

/** What Google Translate does to a text node. @param {Document} document @param {Node} text @param {string} translation */
function translate(document, text, translation) {
  const font = document.createElement('font');
  font.innerHTML = `<font>${translation}</font>`;
  text.replaceWith(font);
}

test('a word that a page translator replaced loses its reading, and turning readings off writes no "null"', async (t) => {
  const { document, turnOff, renderAgain } = await nomPage(t, '<p>Nền kinh tế rất tốt.</p>');
  const p = document.querySelector('p');
  translate(document, p.querySelector('ruby').firstChild, 'economy');
  await wait(700);
  assert.equal(p.textContent, 'Nền economy rất tốt.');
  assert.equal(p.querySelectorAll('ruby, rt').length, 0);
  await renderAgain();
  await turnOff();
  assert.equal(p.textContent, 'Nền economy rất tốt.');
});

test('turned off right after a translation, the page keeps the translation', async (t) => {
  const { document, turnOff } = await nomPage(t, '<p>Nền <b>kinh tế</b> rất tốt.</p>');
  const p = document.querySelector('p');
  translate(document, p.querySelector('ruby').firstChild, 'economy');
  await turnOff();
  assert.equal(p.textContent, 'Nền economy rất tốt.');
  assert.equal(p.querySelectorAll('ruby, rt').length, 0);
});

test('a web component that left the page is annotated again when it comes back after a new rendering', async (t) => {
  const { document, turnOff, renderAgain } = await nomPage(t, '<main></main>');
  const main = document.querySelector('main');
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = '<p>Nền kinh tế</p>';
  main.appendChild(host);
  await wait(200);
  assert.equal(root.querySelectorAll('ruby').length, 1);

  host.remove();
  await wait(100);
  await renderAgain();
  assert.equal(root.querySelectorAll('ruby').length, 0, 'taken out with the rest of the readings');
  main.appendChild(host);
  await wait(200);
  assert.equal(root.querySelectorAll('ruby').length, 1);
  assert.equal(root.querySelectorAll('style').length, 1, 'one stylesheet, however often it comes back');

  host.remove();
  await turnOff();
  main.appendChild(host);
  assert.equal(root.querySelector('p').innerHTML, 'Nền kinh tế', 'off is off for it as well');
});

test('dropped web components are not held in memory', async (t) => {
  const { document } = await nomPage(t, '<main></main>', weakObservers);
  const v8 = require('node:v8');
  v8.setFlagsFromString('--expose-gc');
  const gc = require('node:vm').runInNewContext('gc');
  /** @type {WeakRef<Element>[]} */
  const refs = [];
  (function add() {
    for (let i = 0; i < 100; i++) {
      const host = document.createElement('div');
      host.attachShadow({ mode: 'open' }).innerHTML = `<p>Nền kinh tế ${i}</p>`;
      document.querySelector('main').appendChild(host);
      refs.push(new WeakRef(host));
    }
  })();
  for (let i = 0; i < 100 && !refs[99].deref().shadowRoot.querySelector('ruby'); i++) await wait(50);
  assert.equal(refs[99].deref().shadowRoot.querySelectorAll('ruby').length, 1);
  document.querySelector('main').textContent = '';
  await wait(1500);
  for (let i = 0; i < 5; i++) {
    gc();
    await wait(50);
  }
  const held = refs.filter((ref) => ref.deref()).length;
  assert.ok(held <= 5, `${held} of 100 are still held`);
});
