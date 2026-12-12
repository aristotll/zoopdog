'use strict';

// The scans behind scripts/quality-metrics.js (docs/2026-12-12-quality-pass-plan.md), on small
// inputs: a pass compares these counts over time, so their rules should not drift by accident.

const test = require('node:test');
const assert = require('node:assert/strict');

const {blankLiterals, functionSpans, emptyCatchCount, topLevelHelperNames} = require('../scripts/quality-metrics');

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
