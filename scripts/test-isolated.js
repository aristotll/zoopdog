#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

// The smallest book-translator checkout the builds read: one katakana loanword. Used when
// BOOK_TRANSLATOR_DIR is unset, so a run never depends on a sibling checkout. Returns `root`.
/** @param {string} root */
function writeBookTranslatorFixture(root) {
  const memory = path.join(root, 'memory');
  fs.mkdirSync(memory, { recursive: true });
  fs.writeFileSync(path.join(memory, 'japanese_loanword_learned.csv'), 'katakana,english\nテスト,test\n');
  return root;
}

// A verification run owns its snapshot and all generated output. Always prepare from sources;
// never seed ignored artifacts from the caller's checkout, so cold and warm runs are equivalent.
/**
 * @param {{root?: string, tempRoot?: string,
 *   run?: (file: string, args: string[], options: import('node:child_process').ExecFileSyncOptions) => unknown}} [options]
 */
function runIsolatedTests({ root = path.resolve(__dirname, '..'), tempRoot = os.tmpdir(), run = execFileSync } = {}) {
  const dir = fs.mkdtempSync(path.join(tempRoot, 'zoopdog-test-run-'));
  const excludedRoot = new Set([
    '.git',
    '.claude',
    '.codemoss',
    '.idea',
    '.zd-chu-nom-workflow',
    '.DS_Store',
    'node_modules',
    'dist',
  ]);
  try {
    const filter = (/** @type {string} */ source) => {
      const relative = path.relative(root, source).split(path.sep).join('/');
      const top = relative.split('/')[0];
      if (excludedRoot.has(top)) return false;
      if (/^zoopdog-.*\.user\.js$/.test(relative)) return false;
      if (/^zd-extension\/js\/vnedict(?:\.[^.]+)?\.json$/.test(relative)) return false;
      return true;
    };
    for (const name of fs.readdirSync(root)) {
      const source = path.join(root, name);
      if (filter(source)) fs.cpSync(source, path.join(dir, name), { recursive: true, filter });
    }
    const modules = path.join(root, 'node_modules');
    if (fs.existsSync(modules)) fs.symlinkSync(modules, path.join(dir, 'node_modules'), 'dir');
    const fixtureRoot = writeBookTranslatorFixture(path.join(dir, '.verification-book-translator'));
    /** @type {import('node:child_process').ExecFileSyncOptions} */
    const options = {
      cwd: dir,
      stdio: 'inherit',
      env: {
        ...process.env,
        BOOK_TRANSLATOR_DIR: process.env.BOOK_TRANSLATOR_DIR || fixtureRoot,
      },
    };
    for (const script of [
      'scripts/build-nom-userscript.js',
      'scripts/build-popupdict-userscript.js',
      'scripts/build-cjk-ruby-userscript.js',
      'scripts/build-extension-vnedict-json.js',
    ]) {
      run(process.execPath, [script], options);
    }
    const tests = fs
      .readdirSync(path.join(dir, 'test'))
      .filter((name) => name.endsWith('.test.js'))
      .sort()
      .map((name) => path.join('test', name));
    run(process.execPath, ['--test', ...tests], options);
    run(process.execPath, ['scripts/minify-userscripts.js'], options);
    run(process.execPath, ['scripts/build-site.js', '--check'], options);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = { runIsolatedTests, writeBookTranslatorFixture };
if (require.main === module) {
  try {
    runIsolatedTests();
  } catch (error) {
    const failure = /** @type {{message?: string, status?: number}} */ (error);
    console.error(failure.message);
    process.exitCode = failure.status || 1;
  }
}
