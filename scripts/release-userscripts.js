#!/usr/bin/env node

// Publishes the minified userscripts in dist/ as assets of a new GitHub Release
// (`make release-userscripts`). The @updateURL/@downloadURL in each script point at
// releases/latest/download/<name>, so a new release is what makes installed copies update.
// Needs the GitHub CLI (`gh`) authenticated for the repository. `--dry-run` prints the plan only.
//
// Every publish leaves a release behind (~10 MB of dictionary each); installed copies only ever read
// the latest, so older `userscripts-*` releases are storage. `--prune [--keep N]` lists the ones beyond
// the newest N (default 5) and, only with `--apply`, deletes them with their tags. The release that holds the
// pinned dictionary is always kept, whatever its age.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const repoPaths = require('./lib/paths');
const { METADATA_SCHEMA_VERSION } = require('./build-extension-vnedict-json');
const { DICTIONARY_SOURCE } = require('./fetch-dictionary');
const {
  createReleaseManifest,
  verifyReleaseManifest,
  releaseManifestOptions,
  assertReleaseInputsUnchanged,
} = require('./lib/release-manifest');
const { atomicWrite, writeExclusive } = require('./lib/fsutil');
const { withPublishLock } = require('./lib/release-lock');
const {
  readUserscriptVersion,
  setUserscriptVersion,
  compareVersions,
  nextUserscriptVersion,
  versionDatestamp,
} = require('./lib/userscript');

const KEYS = ['nomUserscript', 'popupUserscript', 'cjkRubyUserscript'];
// Generated, gitignored runtime dictionary: shipped as-is (not minified) so the extension and
// website can be built from a release instead of from committed 7MB blobs.
const DICTIONARY_KEYS = ['runtimeDictionary', 'runtimeDictionaryMetadata'];
// chunom.org's standard characters (generated, gitignored): shipped when this checkout has imported it, so a release carries the data the
// builds folded in. Optional: a checkout that never ran import-chunom-standard.js simply has none.
const OPTIONAL_DATA_KEYS = ['chunomStandard'];
// The base dictionary is gitignored (it is ~16 MB per edit) and lives only here: `make fetch-dictionary` and CI download it from the
// latest release, so every release must carry the current file.
const REQUIRED_DATA_KEYS = ['dictionary'];

// Both formats this script has published: `userscripts-YYYYMMDD-HHMMSS` until 2026-12-06, `userscripts-v<version>` since.
const RELEASE_TAG = /^userscripts-(?:\d{8}-\d{6}|v\d+(?:\.\d+)*)$/;
const DEFAULT_KEEP = 5;

// The `userscripts-*` releases beyond the newest `keep`, newest first. They are ordered by the date GitHub
// published them, never by tag text (as text, v2026.12.9 sorts after v2026.12.20); one without a readable
// date stops the run, because its place in the order is unknown. Never chosen: the release GitHub marks
// latest, the release that holds the pinned dictionary (every fresh clone and CI run downloads it,
// scripts/fetch-dictionary.js), a draft, and any other tag (a hand-made release is not this script's to delete).
/** @typedef {{tagName: string, publishedAt?: string | null, isLatest?: boolean, isDraft?: boolean}} ListedRelease */
/** @param {ListedRelease[]} releases @param {number} keep @returns {string[]} tags */
function selectReleasesToPrune(releases, keep) {
  if (!Number.isInteger(keep) || keep < 1) throw new Error(`--keep must be a whole number of at least 1, not ${keep}`);
  return releases
    .filter((release) => RELEASE_TAG.test(release.tagName) && !release.isDraft)
    .map((release) => {
      const at = Date.parse(String(release.publishedAt));
      if (Number.isNaN(at)) throw new Error(`Release ${release.tagName} has no publication date; nothing was selected`);
      return { ...release, at };
    })
    .sort((a, b) => b.at - a.at)
    .slice(keep)
    .filter((release) => !release.isLatest && release.tagName !== DICTIONARY_SOURCE.tag)
    .map((release) => release.tagName);
}

/** @param {string[]} argv @returns {number} */
function parseKeep(argv) {
  const index = argv.findIndex((arg) => arg === '--keep' || arg.startsWith('--keep='));
  if (index === -1) return DEFAULT_KEEP;
  const value = argv[index].includes('=') ? argv[index].slice('--keep='.length) : argv[index + 1];
  if (!/^\d+$/.test(String(value))) throw new Error(`--keep needs a number, not ${value}`);
  return Number(value);
}

/**
 * Lists the releases beyond the newest `keep` and deletes them (with their tags) only when `apply` is set.
 * @param {{keep: number, apply: boolean, gh: (args: string[]) => string, log?: (line: string) => void}} options
 * @returns {string[]} the tags chosen
 */
function pruneOldReleases({ keep, apply, gh, log = console.log }) {
  const releases = JSON.parse(gh(['list', '--limit', '1000', '--json', 'tagName,isLatest,isDraft,publishedAt']));
  if (!Array.isArray(releases)) throw new Error('Unexpected answer from gh release list');
  const tags = selectReleasesToPrune(releases, keep);
  if (!tags.length) {
    log(`Releases: nothing beyond the newest ${keep} to delete.`);
    return tags;
  }
  log(`Releases beyond the newest ${keep}${apply ? ', deleting' : ' (dry run; --apply deletes them)'}:`);
  for (const tag of tags) {
    if (apply) gh(['delete', tag, '--yes', '--cleanup-tag']);
    log(`  ${apply ? 'deleted' : 'would delete'} ${tag}`);
  }
  return tags;
}

/** @param {unknown} version */
function assertVersion(version) {
  if (
    typeof version !== 'string' ||
    !/^\d+(?:\.\d+)*$/.test(version) ||
    version.length > 128 ||
    version.split('.').some((segment) => !Number.isSafeInteger(Number(segment)))
  ) {
    throw new Error(`Invalid numeric userscript version: ${version}`);
  }
}

/** @typedef {import('./lib/release-lock').GitHubApi} GitHubApi */
/** @typedef {import('./lib/release-lock').PublishLock} PublishLock */
/** @typedef {import('./lib/release-manifest').ReleaseManifest} ReleaseManifest */
/** @typedef {(args: string[]) => string} ReleaseCli */

/** @param {string} version */
function releaseTag(version) {
  assertVersion(version);
  // Canonicalize as compareVersions does: leading and trailing zeros cannot reserve
  // different tags for userscript versions that compare equal.
  const segments = version.split('.').map((segment) => Number(segment));
  while (segments.length > 1 && segments.at(-1) === 0) segments.pop();
  return `userscripts-v${segments.join('.')}`;
}

/** @param {string} source @returns {string} the header's one @version */
function validateUserscriptHeader(source) {
  const header = /^\/\/ ==UserScript==\r?\n([\s\S]*?)^\/\/ ==\/UserScript==\r?$/m.exec(source);
  if (!header || header.index !== 0) throw new Error('Missing or invalid userscript metadata header');
  const versions = [...header[1].matchAll(/^\/\/ @version[ \t]+(\S+)[ \t]*\r?$/gm)];
  if (versions.length !== 1) throw new Error('Userscript header must contain exactly one version');
  assertVersion(versions[0][1]);
  return versions[0][1];
}

/** @param {string[]} publishedVersions @param {string} date @param {string} [requested] */
function chooseReleaseVersion(publishedVersions, date, requested) {
  if (!publishedVersions.length) throw new Error('Published userscript versions are required');
  publishedVersions.forEach(assertVersion);
  assertVersion(date);
  const latest = publishedVersions.reduce((a, b) => (compareVersions(a, b) >= 0 ? a : b));
  const version = requested || nextUserscriptVersion(latest, date);
  assertVersion(version);
  if (publishedVersions.some((previous) => compareVersions(version, previous) <= 0)) {
    throw new Error(`Release version ${version} must be newer than all published versions`);
  }
  return version;
}

/**
 * @template {{source: string}} A
 * @param {A[]} assets @param {string} version @returns {A[]}
 */
function stampReleaseAssets(assets, version) {
  assertVersion(version);
  return assets.map((asset) => {
    validateUserscriptHeader(asset.source);
    const source = setUserscriptVersion(asset.source, version);
    validateUserscriptHeader(source);
    return { ...asset, source };
  });
}

/** @param {string[]} names @param {(args: string[]) => string} gh */
function readPublishedRelease(names, gh) {
  const { tagName: tag, assets } = JSON.parse(gh(['view', '--json', 'tagName,assets']));
  if (!tag || typeof tag !== 'string') throw new Error('Cannot determine the latest published release');
  // A script added since the last release has no published asset yet: it is new, not an error.
  const published = Array.isArray(assets)
    ? new Set(assets.map((/** @type {{name: string}} */ asset) => asset.name))
    : null;
  const versions = names
    .filter((name) => !published || published.has(name))
    .map((name) => {
      const contents = gh(['download', tag, '--pattern', name, '--output', '-']);
      const version = validateUserscriptHeader(contents);
      assertVersion(version);
      return version;
    });
  if (!versions.length) throw new Error(`Release ${tag} contains none of the userscripts`);
  return { tag, versions };
}

/** @param {string | Buffer} bytes @param {string | Buffer} metadataBytes */
function validateDictionaryPair(bytes, metadataBytes) {
  const metadata = JSON.parse(String(metadataBytes));
  if (metadata.schemaVersion !== METADATA_SCHEMA_VERSION) throw new Error('Invalid dictionary metadata schema');
  const revision = crypto.createHash('sha256').update(bytes).digest('hex');
  if (metadata.revision !== revision) throw new Error('Dictionary revision does not match metadata');
  if (metadata.payload !== undefined && metadata.payload !== `vnedict.${revision}.json`) {
    throw new Error('Invalid revision-specific dictionary payload');
  }
  const entries = JSON.parse(String(bytes));
  if (!Array.isArray(entries) || metadata.entryCount !== entries.length) {
    throw new Error('Dictionary entry count does not match metadata');
  }
  return metadata;
}

// Keep the exact verified bytes private to this publisher. Another process in the same
// checkout may rebuild dist/ while gh is uploading the draft.
/**
 * @template T
 * @param {string} root @param {ReleaseManifest} manifest @param {string} version
 * @param {(files: string[]) => T} publish
 */
function withStagedAssets(root, manifest, version, publish) {
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'zoopdog-release-'));
  try {
    const files = [];
    for (const [relative, expected] of Object.entries(manifest.assets)) {
      const source = fs.readFileSync(path.join(root, relative));
      if (
        source.length !== expected.bytes ||
        crypto.createHash('sha256').update(source).digest('hex') !== expected.sha256
      ) {
        throw new Error(`Release asset changed while preparing upload: ${relative}`);
      }
      if (relative.endsWith('.user.js') && validateUserscriptHeader(source.toString('utf8')) !== version) {
        throw new Error(`Release asset has a different version: ${relative}`);
      }
      const file = path.join(stage, path.basename(relative));
      writeExclusive(file, source);
      files.push(file);
    }
    const manifestFile = path.join(stage, 'zoopdog-release-manifest.json');
    writeExclusive(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
    return publish([...files, manifestFile]);
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

// A read-then-push of the ref is not an exclusive reservation: a second push of
// the same tag/SHA can succeed as "up-to-date". The Create Ref API refuses any
// existing ref, even when it points at exactly the same commit.
/**
 * @param {{repo: string, version: string, commit: string, files: string[], notes: string,
 * previousTag: string, api: GitHubApi, gh: ReleaseCli, checkAssets: () => void, lock: PublishLock}} options
 */
function publishRelease({ repo, version, commit, files, notes, previousTag, api, gh, checkAssets, lock }) {
  if (!/^[a-f0-9]{40}$/u.test(commit)) throw new Error('Release manifest lacks a full commit SHA');
  const tag = releaseTag(version);
  const ref = `refs/tags/${tag}`;
  const gitApi = `repos/${repo}/git`;
  const latestTag = () => JSON.parse(gh(['view', '--json', 'tagName'])).tagName;
  const checkLatest = () => {
    if (latestTag() !== previousTag) {
      throw new Error('Latest release changed; review any draft and rebuild before trying another version');
    }
  };
  const checkTag = () => {
    const claim = JSON.parse(api(['--method', 'GET', `${gitApi}/ref/tags/${tag}`]));
    if (claim.ref !== ref || claim.object?.type !== 'commit' || claim.object.sha !== commit) {
      throw new Error(`Release tag ${tag} does not point to the manifest commit`);
    }
  };
  lock.assertOwned();
  checkLatest();
  checkAssets();
  lock.beginPublication();
  try {
    api(['--method', 'POST', `${gitApi}/refs`, '--raw-field', `ref=${ref}`, '--raw-field', `sha=${commit}`]);
  } catch (error) {
    // Even an ambiguous network failure might have created the ref. Never assume
    // it belongs to us based on its SHA or delete/overwrite the remote claim.
    throw new Error(`Could not reserve ${tag}; inspect the remote tag and use a newer version if it is reserved`, {
      cause: error,
    });
  }
  checkTag();
  checkLatest();
  checkAssets();
  lock.assertOwned();
  gh(['create', tag, ...files, '--title', tag, '--notes', notes, '--verify-tag', '--draft']);
  // Do not enable auto-update until all assets were uploaded to the draft and
  // the tag's provenance and latest base have been checked again.
  checkTag();
  checkLatest();
  lock.assertOwned();
  gh(['edit', tag, '--draft=false', '--latest']);
  if (latestTag() !== tag) throw new Error(`Could not confirm ${tag} is the latest release after promotion`);
  return tag;
}

/** @param {string} remoteUrl */
function githubOriginRepository(remoteUrl) {
  let match = /^(?:https:\/\/|ssh:\/\/git@)github\.com\/([^/]+)\/([^/]+)\/?$/iu.exec(remoteUrl);
  if (!match) match = /^git@github\.com:([^/]+)\/([^/]+)$/iu.exec(remoteUrl);
  if (!match) throw new Error('Release origin must be a GitHub repository URL');
  const repo = match[2].replace(/\.git$/u, '');
  if (!/^[a-z0-9-]+$/iu.test(match[1]) || !/^[a-z0-9_.-]+$/iu.test(repo) || /^\.{1,2}$/u.test(repo)) {
    throw new Error('Invalid GitHub origin repository');
  }
  return match[1] + '/' + repo;
}

/** @param {string} root */
function assertCleanReleaseCheckout(root) {
  const changes = execFileSync('git', ['status', '--porcelain', '--untracked-files=normal'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (changes.trim()) throw new Error('Commit or remove working-tree changes before publishing a release');
}

// The release tag is created through the GitHub API, which answers "Could not verify object (HTTP 422)" for a commit that exists
// only locally. So a publish first makes sure the commit it tags is on the remote, and pushes the current branch when it is not.
/** @param {string} root @param {(args: string[]) => string} [git] */
function ensureCommitPushed(root, git = (args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' })) {
  git(['fetch', '--quiet', 'origin']);
  if (git(['branch', '-r', '--contains', 'HEAD']).trim()) return false;
  if (!git(['branch', '--show-current']).trim()) {
    throw new Error('HEAD is not on the remote and is detached: push it to a branch before publishing a release');
  }
  console.log('Release commit is not on origin yet: pushing it.');
  git(['push', 'origin', 'HEAD']);
  return true;
}

// The built userscripts in dist/, each with the @version it was built with.
function collectUserscriptAssets() {
  return KEYS.map((key) => {
    const file = repoPaths.distPath(key);
    if (!fs.existsSync(file)) {
      throw new Error(`Missing ${file}: run \`make rebuild-userscripts\` first`);
    }
    const version = readUserscriptVersion(fs.readFileSync(file, 'utf8'));
    return { file, version, bytes: fs.statSync(file).size };
  });
}

// The runtime dictionary pair, its revision-addressed payload when the metadata names one, and
// the optional data files present in this checkout. The pair must agree before anything ships.
/** @returns {{file: string, bytes: number}[]} */
function collectDictionaryAssets() {
  const dictionaryAssets = DICTIONARY_KEYS.map((key) => {
    const file = repoPaths.absolute[key];
    if (!fs.existsSync(file)) {
      throw new Error(`Missing ${file}: run \`make rebuild-extension-vnedict-json\` first`);
    }
    return { file, bytes: fs.statSync(file).size };
  });
  const metadata = validateDictionaryPair(
    fs.readFileSync(repoPaths.absolute.runtimeDictionary),
    fs.readFileSync(repoPaths.absolute.runtimeDictionaryMetadata, 'utf8')
  );
  if (metadata.payload) {
    const immutable = path.join(path.dirname(repoPaths.absolute.runtimeDictionaryMetadata), metadata.payload);
    if (!fs.existsSync(immutable)) throw new Error(`Missing immutable dictionary payload ${immutable}`);
    if (!fs.readFileSync(immutable).equals(fs.readFileSync(repoPaths.absolute.runtimeDictionary))) {
      throw new Error('Immutable dictionary payload does not match the current generation');
    }
    dictionaryAssets.push({ file: immutable, bytes: fs.statSync(immutable).size });
  }

  REQUIRED_DATA_KEYS.forEach((key) => {
    const file = repoPaths.absolute[key];
    if (!fs.existsSync(file)) {
      throw new Error(`Missing ${file}: run \`make fetch-dictionary\` first`);
    }
    dictionaryAssets.push({ file, bytes: fs.statSync(file).size });
  });

  OPTIONAL_DATA_KEYS.forEach((key) => {
    const file = repoPaths.absolute[key];
    if (fs.existsSync(file)) {
      dictionaryAssets.push({ file, bytes: fs.statSync(file).size });
    } else {
      console.warn(
        `Warning: ${file} is missing: this release ships no chunom.org data (run import-chunom-standard.js first if the userscripts should carry it)`
      );
    }
  });
  return dictionaryAssets;
}

function main(argv = process.argv.slice(2)) {
  const dryRun = argv.includes('--dry-run');
  if (!dryRun && !argv.includes('--prune')) assertCleanReleaseCheckout(repoPaths.rootDir);
  // Keep the tag lookup and release creation in the same repository.
  const repo = dryRun
    ? ''
    : githubOriginRepository(
        execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: repoPaths.rootDir, encoding: 'utf8' }).trim()
      );
  if (repo && !argv.includes('--prune')) ensureCommitPushed(repoPaths.rootDir);
  const target = repo ? ['--repo', 'github.com/' + repo] : [];
  /** @type {ReleaseCli} */
  const gh = (args) =>
    execFileSync('gh', ['release', ...args, ...target], {
      encoding: 'utf8',
      cwd: repoPaths.rootDir,
      maxBuffer: 50 * 1024 * 1024,
    });
  if (argv.includes('--prune')) {
    pruneOldReleases({ keep: parseKeep(argv), apply: argv.includes('--apply'), gh });
    return;
  }
  const assets = collectUserscriptAssets();
  const dictionaryAssets = collectDictionaryAssets();

  const snapshotFile = path.join(repoPaths.rootDir, 'dist', 'zoopdog-release-inputs.json');
  if (!fs.existsSync(snapshotFile)) throw new Error('Missing release input snapshot; run make release-userscripts');
  const inputSnapshot = JSON.parse(fs.readFileSync(snapshotFile, 'utf8'));
  const inputPlan = createReleaseManifest(releaseManifestOptions(repoPaths.rootDir));
  assertReleaseInputsUnchanged(inputSnapshot, inputPlan);

  /** @type {GitHubApi} */
  const api = (args, input) =>
    execFileSync('gh', ['api', '--hostname', 'github.com', ...args], {
      cwd: repoPaths.rootDir,
      encoding: 'utf8',
      input,
    });
  /** @param {PublishLock} [lock] */
  const prepare = (lock) => finishRelease({ repo, assets, dictionaryAssets, gh, api, lock, inputSnapshot });
  if (dryRun) return prepare();
  const tag = withPublishLock({ repo, commit: inputPlan.commit, api }, prepare);
  console.log(`Published release ${tag}`);
}

/**
 * @param {{repo: string, assets: ReturnType<typeof collectUserscriptAssets>,
 * dictionaryAssets: ReturnType<typeof collectDictionaryAssets>, gh: ReleaseCli,
 * api: GitHubApi, lock?: PublishLock, inputSnapshot: ReleaseManifest}} options
 */
function finishRelease({ repo, assets, dictionaryAssets, gh, api, lock, inputSnapshot }) {
  // Real publication holds the repo lock from this first read through promotion.
  // The latest published assets, not existing local builds, are the version authority.
  const published = readPublishedRelease(
    assets.map((asset) => path.basename(asset.file)),
    gh
  );
  const version = chooseReleaseVersion(published.versions, versionDatestamp(), process.env.RELEASE_VERSION);
  const stamped = stampReleaseAssets(
    assets.map((asset) => ({ ...asset, source: fs.readFileSync(asset.file, 'utf8') })),
    version
  );
  stamped.forEach((asset) => {
    atomicWrite(asset.file, asset.source);
    asset.version = version;
    asset.bytes = Buffer.byteLength(asset.source);
  });

  const releaseAssets = /** @type {{file: string}[]} */ (stamped).concat(dictionaryAssets);
  const assetNames = releaseAssets.map((asset) =>
    path.relative(repoPaths.rootDir, asset.file).split(path.sep).join('/')
  );
  const manifest = createReleaseManifest(releaseManifestOptions(repoPaths.rootDir, assetNames));
  assertReleaseInputsUnchanged(inputSnapshot, manifest);
  const manifestFile = path.join(repoPaths.rootDir, 'dist', 'zoopdog-release-manifest.json');
  atomicWrite(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
  verifyReleaseManifest(repoPaths.rootDir, JSON.parse(fs.readFileSync(manifestFile, 'utf8')));

  const tag = releaseTag(version);
  const notes = stamped.map(({ file, version }) => `- ${path.basename(file)} @version ${version}`).join('\n');
  for (const asset of stamped) {
    console.log(`${asset.file}  @version ${asset.version}  ${asset.bytes} bytes`);
  }
  for (const asset of dictionaryAssets) {
    console.log(`${asset.file}  ${asset.bytes} bytes`);
  }
  console.log(`Release manifest: ${manifestFile}`);
  console.log(`Release tag: ${tag}`);
  if (!lock) {
    console.log('Dry run: nothing published.');
    return;
  }

  return withStagedAssets(repoPaths.rootDir, manifest, version, (files) =>
    publishRelease({
      repo,
      version,
      commit: manifest.commit,
      previousTag: published.tag,
      notes,
      gh,
      files,
      api,
      lock,
      checkAssets() {
        verifyReleaseManifest(repoPaths.rootDir, manifest);
        assertCleanReleaseCheckout(repoPaths.rootDir);
      },
    })
  );
}

module.exports = {
  selectReleasesToPrune,
  parseKeep,
  pruneOldReleases,
  releaseTag,
  publishRelease,
  withStagedAssets,
  githubOriginRepository,
  ensureCommitPushed,
  chooseReleaseVersion,
  stampReleaseAssets,
  readPublishedRelease,
  validateDictionaryPair,
  validateUserscriptHeader,
  main,
};

if (require.main === module) {
  try {
    main();
  } catch (caught) {
    const error = /** @type {NodeJS.ErrnoException} */ (caught);
    console.error(error.code === 'ENOENT' ? 'The GitHub CLI (`gh`) is not installed: brew install gh' : error.message);
    process.exit(1);
  }
}
