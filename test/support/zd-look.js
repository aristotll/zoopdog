'use strict';

// The shared look registry (zd-extension/js/zd-looks.js, a browser script without exports) in the shape the
// per-look tests read: the registry's entries, the default id and `apply(root, id)`, which paints
// `data-app-look` exactly as the site, the frame and the userscripts do.

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', '..', 'zd-extension/js/zd-looks.js'), 'utf8');
const zdLooks = vm.runInNewContext(`${source}\nzdLooks;`, {});

module.exports = {
  // Plain arrays and objects of this realm, so assert.deepStrictEqual compares them like literals.
  LOOKS: Object.freeze(Array.from(zdLooks.options, ({ id, label }) => Object.freeze({ id, label }))),
  DEFAULT: zdLooks.options[0].id,
  /** @param {HTMLElement} root @param {unknown} id */
  apply: (root, id) => zdLooks.paint(root, id),
  normalize: (id) => (zdLooks.isKnown(id) ? id : zdLooks.options[0].id),
  registry: zdLooks,
};
