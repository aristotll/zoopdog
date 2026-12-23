#!/usr/bin/env node
'use strict';

// `zd-extension/db_src/vnedict2.json` (the base dictionary, ~16 MB) is not committed: every edit would add megabytes to the
// history. It is gitignored and published as an asset of each GitHub Release (scripts/release-userscripts.js). This puts the
// pinned published copy in place when the file is missing (`make fetch-dictionary`; FORCE=1 replaces a local one, which loses
// unpublished edits). A fresh clone and CI run it before building or testing. The repository is public, so the asset is read
// over plain HTTPS (`curl`); the GitHub CLI (`gh`) is only the fallback: `gh release download` asks GraphQL, which a Claude
// cloud session is refused (403). Whatever the way, the bytes must match the pinned SHA-256.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { atomicWrite, writeExclusive } = require('./lib/fsutil');
const { withDictionarySourceLock, reportDictionarySourceError } = require('./lib/dictionary-source-lock');
const repoPaths = require('./lib/paths');

const ASSET = 'vnedict2.json';
// Update both fields together when intentionally changing the source used by clean checkouts and CI.
const DICTIONARY_SOURCE = Object.freeze({
  repository: 'aristotll/zoopdog',
  tag: 'userscripts-20261206-191156',
  sha256: '0e1e21a23ebe0ae1cb69eb3e6c7041571fa16c0b27261d1b8516e0218012873c',
});

/** @param {string[]} args @returns {string} */
function ghRelease(args) {
  try {
    return execFileSync('gh', ['release', ...args], {
      encoding: 'utf8',
      cwd: repoPaths.rootDir,
      stdio: ['ignore', 'pipe', 'inherit'],
    });
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      throw new Error('The GitHub CLI (`gh`) is not installed: brew install gh', { cause: error });
    }
    throw error;
  }
}

/** @param {{repository: string, tag: string}} source @param {string} file where to write the asset */
function httpsRelease({ repository, tag }, file) {
  const url = `https://github.com/${repository}/releases/download/${tag}/${ASSET}`;
  execFileSync('curl', ['-fsSL', '--proto', '=https', '--retry', '2', '--max-time', '300', '-o', file, url], {
    stdio: ['ignore', 'ignore', 'pipe'],
    encoding: 'utf8',
  });
}

/** The reason of a failed command: its own last line, else the error. @param {unknown} caught */
function commandReason(caught) {
  const error = /** @type {{stderr?: unknown, message?: string}} */ (caught);
  return (
    String(error.stderr || '')
      .trim()
      .split('\n')
      .pop() || String(error.message)
  );
}

// Another process or an editor can create the destination during the download.
// Stage on the destination filesystem, then create it atomically without overwriting.
/** @param {string} target @param {Buffer} bytes */
function createDictionary(target, bytes) {
  const parent = path.dirname(target);
  fs.mkdirSync(parent, { recursive: true });
  const staged = fs.mkdtempSync(path.join(parent, '.zoopdog-dictionary-'));
  try {
    const file = path.join(staged, ASSET);
    writeExclusive(file, bytes);
    try {
      fs.linkSync(file, target);
      return true;
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'EEXIST') return false;
      throw error;
    }
  } finally {
    fs.rmSync(staged, { recursive: true, force: true });
  }
}

/**
 * @param {{target?: string, force?: boolean, source?: {repository: string, tag: string, sha256: string}, gh?: (args: string[]) => string, https?: typeof httpsRelease}} [options]
 * @returns {'present' | 'downloaded'}
 */
function fetchDictionary({
  target = repoPaths.absolute.dictionary,
  force = false,
  source = DICTIONARY_SOURCE,
  gh = ghRelease,
  https = httpsRelease,
} = {}) {
  if (fs.existsSync(target) && !force) {
    return 'present';
  }
  if (!/^userscripts-[a-z0-9][a-z0-9.-]*$/iu.test(source.tag)) {
    throw new Error('Invalid pinned dictionary release tag');
  }
  if (!/^[a-f0-9]{64}$/u.test(source.sha256)) {
    throw new Error('Invalid pinned dictionary SHA-256');
  }
  function download() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoopdog-dictionary-'));
    try {
      const file = path.join(dir, ASSET);
      try {
        https(source, file);
      } catch (error) {
        console.warn(`${ASSET}: the HTTPS download failed (${commandReason(error)}); trying gh`);
        fs.rmSync(file, { force: true });
        gh(['download', source.tag, '--repo', source.repository, '--pattern', ASSET, '--dir', dir, '--clobber']);
      }
      if (!fs.existsSync(file)) {
        throw new Error(`Release ${source.tag} has no ${ASSET} asset`);
      }
      const bytes = fs.readFileSync(file);
      if (createHash('sha256').update(bytes).digest('hex') !== source.sha256) {
        throw new Error(`${ASSET} does not match the pinned SHA-256 for ${source.tag}`);
      }
      const rows = JSON.parse(bytes.toString('utf8'));
      if (!Array.isArray(rows) || !rows.length || !rows.every((row) => row && typeof row.vn === 'string')) {
        throw new Error(`${ASSET} from the release is not a dictionary`);
      }
      return bytes;
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  if (!force) return createDictionary(target, download()) ? 'downloaded' : 'present';
  return withDictionarySourceLock(target, (_bytes, replace) => {
    replace(download(), atomicWrite);
    return 'downloaded';
  });
}

module.exports = { fetchDictionary, ASSET, DICTIONARY_SOURCE };

if (require.main === module) {
  try {
    const result = fetchDictionary({ force: process.argv.includes('--force') });
    console.log(
      result === 'present' ? `${ASSET} is already in place` : `Downloaded ${ASSET} from ${DICTIONARY_SOURCE.tag}`
    );
  } catch (error) {
    process.exitCode = reportDictionarySourceError(error);
  }
}
