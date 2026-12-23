'use strict';

// The scans behind scripts/quality-metrics.js (docs/2026-12-12-quality-pass-plan.md), on small
// inputs: a pass compares these counts over time, so their rules should not drift by accident.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const {
  blankLiterals,
  functionSpans,
  emptyCatchCount,
  topLevelHelperNames,
  unusedLibExports,
  testFailureCount,
  testFastWithoutSibling,
} = require('../scripts/quality-metrics');

test('braces and keywords inside comments, strings, templates and regexes are not code', () => {
  const code = blankLiterals(
    [
      'const a = "{ function x() {"; // }',
      "const b = '}' + /[{}]/.source;",
      'const c = `${d ? `{` : "}"} }`; /* { */',
    ].join('\n')
  );
  assert.equal((code.match(/[{}]/g) || []).join(''), '{}', 'only the ${...} braces stay');
  assert.equal(code.split('\n').length, 3, 'line numbers are kept');
});

test('function spans cover declarations, expressions, arrows and methods, not control blocks', () => {
  const code = blankLiterals(
    [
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
      '}',
    ].join('\n')
  );
  assert.deepEqual(
    functionSpans(code).map((span) => [span.line, span.lines]),
    [
      [1, 4],
      [5, 2],
      [7, 3],
      [11, 2],
    ]
  );
});

test('an empty catch is one with no code in it, comments aside', () => {
  const code = blankLiterals(
    [
      'try { a(); } catch (error) {}',
      'try { a(); } catch { /* ignore */ }',
      'try { a(); } catch (error) { log(error); }',
      'p.catch(() => {}); q.catch(function () { /* reported */ }); r.catch((e) => report(e));',
    ].join('\n')
  );
  assert.equal(emptyCatchCount(code), 4);
});

test('helper names are top-level functions, function-valued consts and UPPER_CASE consts', () => {
  const names = topLevelHelperNames(
    blankLiterals(
      [
        'function main() {}',
        'function helper() {}',
        'const arrow = (x) => x;',
        'const GM_SHIM = "x";',
        'const value = 3;',
        '      function deeplyNested() {}',
      ].join('\n')
    )
  );
  assert.deepEqual([...names].sort(), ['GM_SHIM', 'arrow', 'helper']);
});

test('an export named only in docs/ counts as unused; one a test or spec names does not', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zd-quality-'));
  try {
    const write = (/** @type {string} */ file, /** @type {string} */ text) => {
      fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      fs.writeFileSync(path.join(root, file), text);
    };
    write('scripts/lib/thing.js', 'module.exports = {kept: 1, noted: 2, specced: 3};\n');
    write('test/thing.test.js', 'require("../scripts/lib/thing").kept;\n');
    write('docs/plan.md', 'Kept on purpose: `noted`.\n');
    write('openspec/specs/thing.md', 'Uses `specced`.\n');
    execFileSync('git', ['init', '-q'], { cwd: root });
    assert.deepEqual(unusedLibExports(root), ['scripts/lib/thing.js:noted']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the failure count is the last TAP or spec summary line of a test run', () => {
  assert.equal(testFailureCount('# pass 5\n# fail 0\n# pass 9\n# fail 2\n'), 2);
  assert.equal(testFailureCount('\u2139 tests 4\n\u2139 fail 1\n'), 1);
  assert.equal(testFailureCount('not ok 1 - fail 3 times\n'), null, 'only a summary line counts');
});

test('Z8 runs test-fast on the committed tree, with no BOOK_TRANSLATOR_DIR and two workers', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zd-quality-z8-'));
  const previous = process.env.BOOK_TRANSLATOR_DIR;
  try {
    fs.mkdirSync(path.join(root, 'scripts'));
    // A stand-in test-fast: one failure per thing that would make Z8 wrong.
    fs.writeFileSync(
      path.join(root, 'scripts/test-fast.js'),
      [
        "const fs = require('node:fs');",
        'let fail = 0;',
        'if (process.env.BOOK_TRANSLATOR_DIR) fail++;',
        "if (fs.existsSync('uncommitted.txt')) fail++;",
        "if (fs.readFileSync('zd-extension/db_src/vnedict2.json', 'utf8') !== '[]') fail++;",
        "if (fs.existsSync('zd-extension/db_src/forgotten.json')) fail++;",
        "if (!process.argv.includes('--test-concurrency=2')) fail++;",
        "console.log('# fail ' + fail);",
        "console.log('test-fast: ran 1 test files');",
        'process.exitCode = fail ? 1 : 0;',
      ].join('\n')
    );
    // The fetched dictionary is ignored by git and copied by name; another ignored file is not.
    fs.mkdirSync(path.join(root, 'zd-extension/db_src'), { recursive: true });
    fs.writeFileSync(path.join(root, 'zd-extension/db_src/.keep'), '');
    fs.writeFileSync(path.join(root, 'zd-extension/db_src/vnedict2.json'), '[]');
    fs.writeFileSync(path.join(root, 'zd-extension/db_src/forgotten.json'), '[]');
    fs.writeFileSync(path.join(root, '.gitignore'), 'zd-extension/db_src/*.json\n');
    const git = (/** @type {string[]} */ ...args) => execFileSync('git', args, { cwd: root });
    git('init', '-q');
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'fixture');
    fs.writeFileSync(path.join(root, 'uncommitted.txt'), 'not in HEAD\n');
    process.env.BOOK_TRANSLATOR_DIR = root;
    assert.deepEqual(testFastWithoutSibling(root), {
      label: 'test-fast failures in a `git archive HEAD` copy without BOOK_TRANSLATOR_DIR',
      value: 0,
      ok: true,
      summary: 'test-fast: ran 1 test files',
    });

    fs.writeFileSync(path.join(root, 'scripts/test-fast.js'), "console.log('# fail 3'); process.exitCode = 1;\n");
    git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-am', 'failing');
    const failing = testFastWithoutSibling(root);
    assert.equal(failing.value, 3);
    assert.equal(failing.ok, false);

    fs.writeFileSync(path.join(root, 'scripts/test-fast.js'), "throw new Error('crashed before any test');\n");
    git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-am', 'crashing');
    const crashed = testFastWithoutSibling(root);
    assert.equal(crashed.value, null);
    assert.equal(crashed.ok, false, 'a run that crashed without a count is not a pass');
  } finally {
    if (previous === undefined) delete process.env.BOOK_TRANSLATOR_DIR;
    else process.env.BOOK_TRANSLATOR_DIR = previous;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('archive inventory does not use the enclosing Git checkout', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { execFileSync } = require('node:child_process');
  const { unusedLibExports } = require('../scripts/quality-metrics');
  const outer = fs.mkdtempSync(path.join(os.tmpdir(), 'zoo-metrics-'));
  try {
    const root = path.join(outer, 'archive');
    fs.mkdirSync(path.join(root, 'scripts/lib'), { recursive: true });
    execFileSync('git', ['init', '-q', outer]);
    fs.writeFileSync(path.join(root, 'scripts/lib/tiny.js'), 'module.exports = {fixture: 42};');
    fs.writeFileSync(path.join(root, 'scripts/caller.js'), 'const {fixture} = require("./lib/tiny");');
    assert.deepEqual(unusedLibExports(root), []);
    fs.unlinkSync(path.join(root, 'scripts/caller.js'));
    assert.deepEqual(unusedLibExports(root), ['scripts/lib/tiny.js:fixture']);
  } finally {
    fs.rmSync(outer, { recursive: true, force: true });
  }
});

test('the ratchet refuses a rise, reports a fall and never records a higher count', () => {
  const { compareWithRatchet } = require('../scripts/quality-metrics');
  const measured = { Z1: { value: 4 }, Z2: { value: 9 }, Z3: { value: 2 } };
  const result = compareWithRatchet(measured, { Z1: 3, Z2: 10, Z3: 2, Z4: 1 });
  assert.deepEqual(result.rose, ['Z1: 4, recorded ceiling 3', 'Z4: not measured (recorded 1)']);
  assert.deepEqual(result.fell, ['Z2: 9, recorded ceiling 10']);
  assert.deepEqual(result.next, { Z1: 3, Z2: 9, Z3: 2, Z4: 1 });
});
