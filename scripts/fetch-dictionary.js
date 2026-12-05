#!/usr/bin/env node
'use strict';

// `zd-extension/db_src/vnedict2.json` (the base dictionary, ~16 MB) is not committed: every edit would add megabytes to the
// history. It is gitignored and published as an asset of each GitHub Release (scripts/release-userscripts.js). This puts the
// latest published copy in place when the file is missing (`make fetch-dictionary`; FORCE=1 replaces a local one, which loses
// unpublished edits). A fresh clone and CI run it before building or testing. Needs the GitHub CLI (`gh`).

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {atomicWrite} = require('./lib/fsutil');
const repoPaths = require('./lib/paths');

const ASSET = 'vnedict2.json';

/** @param {string[]} args @returns {string} */
function ghRelease(args) {
  return execFileSync('gh', ['release', ...args], {encoding: 'utf8', cwd: repoPaths.rootDir, stdio: ['ignore', 'pipe', 'inherit']});
}

/**
 * @param {{target?: string, force?: boolean, gh?: (args: string[]) => string}} [options]
 * @returns {'present' | 'downloaded'}
 */
function fetchDictionary({target = repoPaths.absolute.dictionary, force = false, gh = ghRelease} = {}) {
  if (fs.existsSync(target) && !force) {
    return 'present';
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoopdog-dictionary-'));
  try {
    gh(['download', '--pattern', ASSET, '--dir', dir, '--clobber']);
    const file = path.join(dir, ASSET);
    if (!fs.existsSync(file)) {
      throw new Error(`The latest release has no ${ASSET} asset`);
    }
    const rows = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(rows) || !rows.length || typeof rows[0].vn !== 'string') {
      throw new Error(`${ASSET} from the release is not a dictionary`);
    }
    atomicWrite(target, fs.readFileSync(file));
    return 'downloaded';
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}

module.exports = {fetchDictionary, ASSET};

if (require.main === module) {
  try {
    const result = fetchDictionary({force: process.argv.includes('--force')});
    console.log(result === 'present' ? `${ASSET} is already in place` : `Downloaded ${ASSET} from the latest release`);
  } catch (error) {
    console.error(error.code === 'ENOENT' ? 'The GitHub CLI (`gh`) is not installed: brew install gh' : error.message);
    process.exit(1);
  }
}
