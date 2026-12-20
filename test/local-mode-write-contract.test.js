'use strict';
// Contract with book-translator's write guard (scripts/tts/write_guard.py, 2026-12-02 plan P0-1): the server refuses writes
// from other web pages (foreign Origin) and, for routes that delete data or change settings, from other machines without
// X-Control-Token. The local userscript must therefore (1) never call a protected route and (2) send its writes through
// the userscript manager's transport, never a page `fetch`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const PROTECTED = [
  '/v1/settings',
  '/v1/eudic/delete',
  '/v1/jav/library/delete-files',
  '/shops/api/books-delete',
  '/v1/bookmarks',
];
const userscriptDir = path.join(__dirname, '../scripts/userscript');
const names = fs
  .readdirSync(userscriptDir)
  .filter((name) => /^local-.*\.js$/.test(name))
  .concat('popupdict-local.runtime.js');
const source = names.map((name) => fs.readFileSync(path.join(userscriptDir, name), 'utf8')).join('\n');

test('the local userscript never calls a route the server protects', () => {
  for (const route of PROTECTED)
    assert.ok(!source.includes(route), `${route} is protected by the server's write guard`);
});

test('the local userscript sends its writes through the userscript manager, not a page fetch', () => {
  const pageFetchToServer = source.match(/\bfetch\(\s*[^)]*:8770[^)]*\{[^)]*method:\s*['"](POST|PUT|PATCH|DELETE)/);
  assert.equal(pageFetchToServer, null);
});
