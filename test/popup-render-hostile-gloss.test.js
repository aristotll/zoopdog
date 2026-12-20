'use strict';

// A gloss comes from a dictionary the page does not control -- in local mode from the :8770 server
// (docs/local-mode.md) -- and `zooSetHTML` hands the rendered markup to a pass-through Trusted Types
// policy, so safety rests entirely on `escapeHtml` having been applied to every field. This test
// renders hostile glosses and headwords through the real `popup-render.js`, then proves that both
// sinks (a real parser, and the Trusted Types fallback's own markup parser) show them as plain text.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const HOSTILE = [
  '<img src=x onerror=alert(1)>',
  '"><script>alert(1)</script>',
  "' onmouseover='alert(1)",
  '<svg/onload=alert(1)>',
  '&lt;b&gt; already escaped &amp; text',
];

function loadRenderer() {
  const source = fs.readFileSync(path.join(__dirname, '../scripts/userscript/popup-render.js'), 'utf8');
  const safe = fs.readFileSync(path.join(__dirname, '../scripts/userscript/safe-html.js'), 'utf8');
  const context = vm.createContext({
    ZOO_SETTINGS: { cjkDefinitionLineLength: 40 },
    zooLocal: null,
    zooRenderNomReviewAction: () => '',
    window: {},
  });
  vm.runInContext(safe + '\n' + source, context);
  return context;
}

test('a hostile gloss or headword is rendered as text, never as an element', () => {
  const renderer = loadRenderer();
  for (const hostile of HOSTILE) {
    const html = renderer.renderDefinition([[hostile], [[hostile, hostile, hostile]]]);
    const dom = new JSDOM('<!doctype html><body><div id="box"></div></body>');
    const box = dom.window.document.getElementById('box');
    box.innerHTML = html;
    assert.equal(box.querySelectorAll('img, script, svg, [onerror], [onload], [onmouseover]').length, 0, hostile);
    assert.equal(box.querySelector('h1').textContent, hostile);
    assert.equal(box.querySelector('li').textContent.endsWith(hostile), true, hostile);
  }
});

test('the Trusted Types fallback parser shows the same hostile text, or refuses it', () => {
  const renderer = loadRenderer();
  const dom = new JSDOM('<!doctype html><body></body>');
  const doc = dom.window.document;
  for (const hostile of HOSTILE) {
    const html = renderer.renderDefinition([[hostile], [[hostile, 'n']]]);
    const fragment = renderer.zooBuildSafeFragment(doc, html);
    const holder = doc.createElement('div');
    holder.appendChild(fragment);
    assert.equal(holder.querySelectorAll('img, script, svg, [onerror], [onload]').length, 0, hostile);
    assert.equal(holder.querySelector('h1').textContent, hostile);
  }
});

test('the built-userscript lint refuses an innerHTML assignment outside zooSetHTML', async () => {
  const { lintUserscripts } = require('../scripts/lint-userscripts');
  const problems = await lintUserscripts([{ name: 'probe', text: 'document.body.innerHTML = "x";', globals: {} }]);
  assert.deepEqual(
    problems.map((p) => p.ruleId),
    ['no-restricted-properties']
  );
});

test('the built-userscript lint refuses the other HTML sinks too: outerHTML and insertAdjacentHTML', async () => {
  const { lintUserscripts } = require('../scripts/lint-userscripts');
  for (const text of ['document.body.outerHTML = "x";', 'document.body.insertAdjacentHTML("beforeend", "x");']) {
    const problems = await lintUserscripts([{ name: 'probe', text, globals: {} }]);
    assert.deepEqual(
      problems.map((p) => p.ruleId),
      ['no-restricted-properties'],
      text
    );
  }
});
