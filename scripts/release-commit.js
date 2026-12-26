#!/usr/bin/env node
'use strict';

// First step of `make release-userscripts`: commits whatever is in the working tree (untracked files too, ignored ones never) as
// "newrelease", because a release is tagged on a commit and refuses a dirty checkout. It has to run before release-inputs.js, whose
// snapshot records HEAD. scripts/release-userscripts.js pushes the commit. `make ... DRY_RUN=1` does not run it.

const { execFileSync } = require('node:child_process');
const { rootDir } = require('./lib/paths');

const MESSAGE = 'newrelease';

/** @param {string} [root] @returns {boolean} whether a commit was made */
function commitForRelease(root = rootDir) {
  /** @param {string[]} args */
  const git = (args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  if (!git(['status', '--porcelain', '--untracked-files=normal']).trim()) return false;
  git(['add', '--all']);
  console.log(git(['commit', '--message', MESSAGE]).trim());
  return true;
}

module.exports = { commitForRelease };

if (require.main === module) {
  try {
    commitForRelease();
  } catch (error) {
    console.error(/** @type {Error} */ (error).message);
    process.exitCode = 1;
  }
}
