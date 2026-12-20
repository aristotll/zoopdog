'use strict';

// The -local modals' markup, as zooBuildModals writes it, for the visual and layout tests. The
// fragments run in a vm, as in test/popup-local-runtime.test.js; only the markup builders are called.

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const userscriptDir = path.join(__dirname, '..', '..', 'scripts', 'userscript');

/** The Chữ Nôm entry, Chữ Nôm order and blacklist modals, then the toast. */
function localModalsHtml() {
  const names = [
    'popup-report.js',
    'local-transport.js',
    'local-selection.js',
    'local-modal-geometry.js',
    'local-entry-diff.js',
    'local-modal-guard.js',
    'local-explored-tools.js',
    'local-ai-search.js',
    'local-server.js',
    'local-explored-engines.js',
    'local-explored-highlight.js',
    'local-requests.js',
    'local-form-helpers.js',
    'local-modal.js',
    'local-selection-bar.js',
    'local-nom-form.js',
    'local-nom-order-form.js',
    'local-modal-build.js',
    'popupdict-local.runtime.js',
  ];
  const source = names.map((name) => fs.readFileSync(path.join(userscriptDir, name), 'utf8')).join('\n');
  const context = vm.createContext({
    Promise,
    JSON,
    Error,
    Object,
    String,
    Array,
    Math,
    Date,
    isFinite,
    clearTimeout,
    setTimeout,
    URL,
    atob,
    setInterval() {
      return 0;
    },
    document: {
      getElementById() {
        return null;
      },
      addEventListener() {},
      querySelectorAll() {
        return [];
      },
    },
    GM_xmlhttpRequest() {},
    escapeHtml(value) {
      return String(value);
    },
  });
  vm.runInContext(source, context);
  // The toast's markup is a literal inside zooBuildModals, which needs a real page to run.
  const toastHtml = source.match(/var toastHtml = '([^']*)';/)[1];
  return context.zooNomModalHtml() + context.zooOrderModalHtml() + context.zooBlacklistModalHtml() + toastHtml;
}

module.exports = { localModalsHtml };
