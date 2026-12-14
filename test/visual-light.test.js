'use strict';

// Visual fixes of docs/2026-12-14-visual-review.md (light mode only, owner 2026-12-14): the
// `[hidden]` blocks of the -local modals, the WCAG contrast of the brand colour pairs, and the
// phone layout rules. The cascade is resolved by test/support/css-cascade.js (jsdom alone ignores
// specificity), against the generated CSS the pages really load.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const {cascaded, elementContrast, documentWithCss, builtPage} = require('./support/css-cascade');

const root = path.join(__dirname, '..');
const userscriptDir = path.join(root, 'scripts', 'userscript');

// The three -local modals' markup, as zooBuildModals writes it (the fragments run in a vm, as in
// test/popup-local-runtime.test.js; only the markup builders are called).
function localModalsHtml() {
  const names = ['popup-report.js', 'local-transport.js', 'local-selection.js', 'local-modal-geometry.js',
    'local-entry-diff.js', 'local-modal-guard.js', 'local-explored-tools.js', 'local-ai-search.js',
    'local-server.js', 'local-explored-engines.js', 'local-explored-highlight.js', 'local-requests.js',
    'local-form-helpers.js', 'local-modal.js', 'local-selection-bar.js', 'local-nom-form.js',
    'local-nom-order-form.js', 'local-modal-build.js', 'popupdict-local.runtime.js'];
  const source = names.map((name) => fs.readFileSync(path.join(userscriptDir, name), 'utf8')).join('\n');
  const context = vm.createContext({
    Promise, JSON, Error, Object, String, Array, Math, Date, isFinite, clearTimeout, setTimeout, URL, atob,
    setInterval() { return 0; },
    document: {getElementById() { return null; }, addEventListener() {}, querySelectorAll() { return []; }},
    GM_xmlhttpRequest() {},
    escapeHtml(value) { return String(value); }
  });
  vm.runInContext(source, context);
  return context.zooNomModalHtml() + context.zooOrderModalHtml() + context.zooBlacklistModalHtml() +
    '<div id="zoopdog-toast" class="zd-toast" hidden></div>';
}

test('-local modals: every block the markup or the forms hide with `hidden` is really hidden', () => {
  const window = documentWithCss(`<div id="zoopdog-userscript-modals">${localModalsHtml()}</div>`,
    ['scripts/userscript/popupdict.css', 'scripts/userscript/popupdict-local.css']);
  const document = window.document;
  // The forms also set `.hidden = true` on rows the markup leaves shown (the "Replace the stored
  // spelling" row for a new entry): hide every candidate the review named, to check them too.
  for (const selector of ['.zd-entry-diff-list', '.zd-nom-order-words', 'label.zd-modal-checkbox-row']) {
    for (const node of Array.from(document.querySelectorAll(`#zoopdog-userscript-modals ${selector}`))) node.hidden = true;
  }
  const shown = [];
  for (const node of Array.from(document.querySelectorAll('#zoopdog-userscript-modals [hidden]'))) {
    const display = cascaded(window, node, 'display');
    if (display !== null && !/^none\b/.test(display)) shown.push(`${node.tagName.toLowerCase()}.${node.className}: ${display}`);
  }
  assert.deepEqual(shown, []);
  assert.ok(document.querySelectorAll('#zoopdog-userscript-modals [hidden]').length >= 15);
});
