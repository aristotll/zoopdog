#!/usr/bin/env node
'use strict';

// Optional last step of `make release-userscripts PUBLISH_LOCAL_REPOS=1`: publishes the private data of sibling local repositories
// (book-translator's gitignored learned CSVs, bulk-data.toml) with their own `make data-publish`, so one release
// command can sync machine-local datasets if explicitly requested. A missing checkout is skipped; a failure is reported and exits 1
// but never undoes the userscript release, which already happened. Rule and docs: docs/build.md, "Coupled release".
//   ZOOPDOG_LOCAL_REPOS=<dir>[:<dir>]  replaces the default (../book-translator)   SKIP_LOCAL_REPOS=1  skips   --dry-run  previews

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const repoPaths = require('./lib/paths');

function localRepos(env = process.env, root = repoPaths.rootDir) {
  const listed = env.ZOOPDOG_LOCAL_REPOS;
  if (listed !== undefined)
    return listed
      .split(path.delimiter)
      .filter(Boolean)
      .map((dir) => path.resolve(dir));
  return [path.resolve(root, '..', 'book-translator')];
}

function isPublishable(dir, exists = fs.existsSync) {
  return exists(path.join(dir, 'Makefile')) && exists(path.join(dir, 'bulk-data.toml'));
}

/** @returns {{published: string[], skipped: string[], failed: string[]}} */
function releaseLocalRepos({
  env = process.env,
  root = repoPaths.rootDir,
  dryRun = false,
  exists = fs.existsSync,
  run = (dir, args) => spawnSync('make', args, { cwd: dir, stdio: 'inherit' }).status,
  log = console.log,
} = {}) {
  const result = { published: [], skipped: [], failed: [] };
  if (env.SKIP_LOCAL_REPOS === '1') {
    log('Local repositories: skipped (SKIP_LOCAL_REPOS).');
    return result;
  }
  for (const dir of localRepos(env, root)) {
    if (!isPublishable(dir, exists)) {
      log(`Local repository ${dir}: not present or no bulk-data.toml, skipped.`);
      result.skipped.push(dir);
      continue;
    }
    log(`Local repository ${dir}: make data-publish${dryRun ? ' (dry run)' : ''}`);
    const status = run(dir, ['data-publish', ...(dryRun ? ['DRY_RUN=1'] : [])]);
    (status === 0 ? result.published : result.failed).push(dir);
  }
  return result;
}

module.exports = { localRepos, isPublishable, releaseLocalRepos };

if (require.main === module) {
  const { failed } = releaseLocalRepos({ dryRun: process.argv.includes('--dry-run') });
  if (failed.length) {
    console.error(
      `Local repository release failed: ${failed.join(', ')} (retry just this step with make release-local-repos).`
    );
    process.exit(1);
  }
}
