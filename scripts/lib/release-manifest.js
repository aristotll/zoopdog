'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { readUserscriptVersion } = require('./userscript');
const { relative: repoPaths } = require('./paths');

// Files that are not release inputs although they lie in an input folder: what the build writes there itself (a
// copy left by an earlier build differs from the new one without any source having changed) and Finder's files.
const GENERATED_INPUTS = new Set([repoPaths.popupLocalDictionary]);
/** @param {string} relative */
const isReleaseInput = (relative) => !GENERATED_INPUTS.has(relative) && path.posix.basename(relative) !== '.DS_Store';

/**
 * One inventoried file: content hash and size; `version` is only set on built `*.user.js` assets.
 * @typedef {{sha256: string, bytes: number, version?: string | null}} ManifestFileInfo
 */

/**
 * The release manifest: inputs and assets by repo-relative path, optional sources as `null` when
 * absent, and the toolchain that produced them.
 * @typedef {object} ReleaseManifest
 * @property {number} schemaVersion
 * @property {string} commit
 * @property {string} nodeVersion
 * @property {Record<string, string>} toolVersions
 * @property {string[]} inputRoots
 * @property {Record<string, ManifestFileInfo>} inputs
 * @property {Record<string, ManifestFileInfo | null>} optional
 * @property {Record<string, ManifestFileInfo>} assets
 * @property {Record<string, ManifestFileInfo>} [external]
 */

/**
 * @typedef {object} ReleaseManifestOptions
 * @property {string} root
 * @property {string[]} inputs
 * @property {string[]} optional
 * @property {string[]} assets
 * @property {string} commit
 * @property {string} nodeVersion
 * @property {Record<string, string>} toolVersions
 * @property {Record<string, string>} [external]
 */

/** @param {string} file @returns {ManifestFileInfo} */
function fileInfo(file) {
  const bytes = fs.readFileSync(file);
  return { sha256: crypto.createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length };
}

// Deterministic inventory of actual input and output bytes. Missing optional sources are explicit.
/** @param {ReleaseManifestOptions} options @returns {ReleaseManifest} */
function createReleaseManifest({ root, inputs, optional, assets, commit, nodeVersion, toolVersions, external }) {
  /** @type {Record<string, ManifestFileInfo>} */
  const inputFiles = {};
  /** @param {string} relative */
  function collect(relative) {
    if (!isReleaseInput(relative)) return;
    const full = path.join(root, relative);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      for (const name of fs.readdirSync(full).sort()) collect(path.posix.join(relative, name));
    } else if (stat.isFile()) inputFiles[relative] = fileInfo(full);
  }
  inputs.forEach(collect);
  /** @type {Record<string, ManifestFileInfo | null>} */
  const optionalFiles = {};
  for (const relative of optional) {
    const full = path.join(root, relative);
    optionalFiles[relative] = fs.existsSync(full) ? fileInfo(full) : null;
  }
  /** @type {Record<string, ManifestFileInfo>} */
  const outputFiles = {};
  for (const relative of assets) {
    const full = path.join(root, relative);
    const info = fileInfo(full);
    if (relative.endsWith('.user.js')) {
      info.version = readUserscriptVersion(fs.readFileSync(full, 'utf8'));
      if (!info.version) throw new Error(`Missing userscript version in ${relative}`);
    }
    outputFiles[relative] = info;
  }
  const manifest = {
    schemaVersion: 1,
    commit,
    nodeVersion,
    toolVersions,
    inputRoots: inputs,
    inputs: inputFiles,
    optional: optionalFiles,
    assets: outputFiles,
  };
  if (!external) return manifest;
  return {
    ...manifest,
    external: Object.fromEntries(Object.entries(external).map(([name, file]) => [name, fileInfo(file)])),
  };
}

/** @param {string} root @param {ReleaseManifest} manifest */
function verifyReleaseManifest(root, manifest) {
  try {
    const external = manifest.external
      ? { japanese_loanwords: require('../build-cjk-ruby-userscript').jaLoanwordsPath() }
      : undefined;
    const actual = createReleaseManifest({
      root,
      inputs: manifest.inputRoots,
      optional: Object.keys(manifest.optional),
      assets: Object.keys(manifest.assets),
      commit: manifest.commit,
      nodeVersion: manifest.nodeVersion,
      toolVersions: manifest.toolVersions,
      external,
    });
    if (JSON.stringify(actual) !== JSON.stringify(manifest)) throw new Error('contents differ');
  } catch (error) {
    throw new Error(`Release manifest validation failed: ${/** @type {Error} */ (error).message}`);
  }
}

/** @param {string} root @param {string[]} [assets] @param {string} [commit] @returns {ReleaseManifestOptions} */
function releaseManifestOptions(root, assets = [], commit) {
  const { jaLoanwordsPath } = require('../build-cjk-ruby-userscript');
  return {
    root,
    inputs: [
      'scripts',
      'zd-extension/db_src',
      'zd-extension/js/zd-words.js',
      'zd-extension/js/zd-nom-match.js',
      'zd-extension/js/zd-borrowed.js',
      'package-lock.json',
    ],
    external: { japanese_loanwords: jaLoanwordsPath() },
    optional: ['zd-extension/db_src/chunom_standard.json', 'zd-extension/db_src/fonts/NomNaTong-Regular.otf'],
    assets,
    commit: commit || execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
    nodeVersion: process.version,
    toolVersions: {
      esbuild: require('esbuild/package.json').version,
      pug: require('pug/package.json').version,
      stylus: require('stylus/package.json').version,
      typescript: require('typescript/package.json').version,
    },
  };
}

// The entries that differ between two inventories, so that a refusal says which file to look at.
/** @param {unknown} before @param {unknown} after */
function changedEntries(before, after) {
  if (!before || !after || typeof before !== 'object' || typeof after !== 'object') return '';
  const [old, now] = [new Map(Object.entries(before)), new Map(Object.entries(after))];
  const names = [...new Set([...old.keys(), ...now.keys()])].filter(
    (name) => JSON.stringify(old.get(name)) !== JSON.stringify(now.get(name))
  );
  return `: ${names.slice(0, 5).join(', ')}${names.length > 5 ? `, and ${names.length - 5} more` : ''}`;
}

/** @param {ReleaseManifest} before @param {ReleaseManifest} after */
function assertReleaseInputsUnchanged(before, after) {
  for (const field of /** @type {const} */ ([
    'schemaVersion',
    'commit',
    'nodeVersion',
    'toolVersions',
    'inputRoots',
    'inputs',
    'optional',
    'external',
  ])) {
    if (JSON.stringify(before[field]) !== JSON.stringify(after[field])) {
      throw new Error(
        `Release inputs changed during build (${field}${changedEntries(before[field], after[field])}); rebuild before publishing`
      );
    }
  }
}

module.exports = { createReleaseManifest, verifyReleaseManifest, releaseManifestOptions, assertReleaseInputsUnchanged };
