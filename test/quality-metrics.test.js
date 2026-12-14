'use strict';

// The scans behind scripts/quality-metrics.js (docs/2026-12-12-quality-pass-plan.md), on small
// inputs: a pass compares these counts over time, so their rules should not drift by accident.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

const {blankLiterals, functionSpans, emptyCatchCount, topLevelHelperNames, unusedLibExports} = require('../scripts/quality-metrics');

test('braces and keywords inside comments, strings, templates and regexes are not code', () => {
  const code = blankLiterals([
    'const a = "{ function x() {"; // }',
    "const b = '}' + /[{}]/.source;",
    'const c = `${d ? `{` : "}"} }`; /* { */'
  ].join('\n'));
  assert.equal((code.match(/[{}]/g) || []).join(''), '{}', 'only the ${...} braces stay');
  assert.equal(code.split('\n').length, 3, 'line numbers are kept');
});

test('function spans cover declarations, expressions, arrows and methods, not control blocks', () => {
  const code = blankLiterals([
    'function one() {',
    '  if (x) {',
    '  }',
    '}',
    'const two = function () {',
    '};',
    'const three = (a) => {',
    '  for (;;) { break; }',
    '};',
    'class K {',
    '  four(b) {',
    '  }',
    '}'
  ].join('\n'));
  assert.deepEqual(functionSpans(code).map((span) => [span.line, span.lines]), [[1, 4], [5, 2], [7, 3], [11, 2]]);
});

test('an empty catch is one with no code in it, comments aside', () => {
  const code = blankLiterals([
    'try { a(); } catch (error) {}',
    'try { a(); } catch { /* ignore */ }',
    'try { a(); } catch (error) { log(error); }',
    'p.catch(() => {}); q.catch(function () { /* reported */ }); r.catch((e) => report(e));'
  ].join('\n'));
  assert.equal(emptyCatchCount(code), 4);
});

test('helper names are top-level functions, function-valued consts and UPPER_CASE consts', () => {
  const names = topLevelHelperNames(blankLiterals([
    'function main() {}',
    'function helper() {}',
    'const arrow = (x) => x;',
    'const GM_SHIM = "x";',
    'const value = 3;',
    '      function deeplyNested() {}'
  ].join('\n')));
  assert.deepEqual([...names].sort(), ['GM_SHIM', 'arrow', 'helper']);
});

test('an export named only in docs/ counts as unused; one a test or spec names does not', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zd-quality-'));
  try {
    const write = (/** @type {string} */ file, /** @type {string} */ text) => {
      fs.mkdirSync(path.dirname(path.join(root, file)), {recursive: true});
      fs.writeFileSync(path.join(root, file), text);
    };
    write('scripts/lib/thing.js', 'module.exports = {kept: 1, noted: 2, specced: 3};\n');
    write('test/thing.test.js', 'require("../scripts/lib/thing").kept;\n');
    write('docs/plan.md', 'Kept on purpose: `noted`.\n');
    write('openspec/specs/thing.md', 'Uses `specced`.\n');
    execFileSync('git', ['init', '-q'], {cwd: root});
    assert.deepEqual(unusedLibExports(root), ['scripts/lib/thing.js:noted']);
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
});

test('archive inventory does not use the enclosing Git checkout', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const {execFileSync} = require('node:child_process');
  const {unusedLibExports} = require('../scripts/quality-metrics');
  const outer = fs.mkdtempSync(path.join(os.tmpdir(), 'zoo-metrics-'));
  try {
    const root = path.join(outer, 'archive');
    fs.mkdirSync(path.join(root, 'scripts/lib'), {recursive: true});
    execFileSync('git', ['init', '-q', outer]);
    fs.writeFileSync(path.join(root, 'scripts/lib/tiny.js'), 'module.exports = {fixture: 42};');
    fs.writeFileSync(path.join(root, 'scripts/caller.js'), 'const {fixture} = require("./lib/tiny");');
    assert.deepEqual(unusedLibExports(root), []);
    fs.unlinkSync(path.join(root, 'scripts/caller.js'));
    assert.deepEqual(unusedLibExports(root), ['scripts/lib/tiny.js:fixture']);
  } finally {
    fs.rmSync(outer, {recursive: true, force: true});
  }
});
