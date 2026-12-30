#!/usr/bin/env node

// Watches the hand-maintained Chu Nom inputs and rebuilds only the (Local) userscript variants
// (`make rebuild-local-userscripts`, i.e. `--local-only`) when they change -- so a Violentmonkey
// "track local file" install stays current without a manual rebuild after every edit.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const repoPaths = require('./lib/paths');

const CHECK_INTERVAL_MS = 60 * 1000;

const shardRoot = repoPaths.absolute.userNomEntries;
const orderPath = repoPaths.absolute.userNomOrder;
const chunomPath = repoPaths.absolute.chunomStandard;
const misspellingsPath = repoPaths.absolute.viMisspellings;
const viWordsPath = repoPaths.absolute.userViWords;

// Sorted so the hash never depends on directory-listing order, which varies by filesystem.
/** @param {string} dir @returns {string[]} */
function collectFiles(dir) {
  if (!fs.existsSync(dir)) {
    return [];
  }

  return fs
    .readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .map((entry) => path.join(dir, entry))
    .filter((entryPath) => fs.statSync(entryPath).isFile())
    .sort();
}

// One hash over every watched input's path and content, so any edit -- a shard row added,
// removed, or reordered, or the display-order file touched -- changes the result. chunom.org's
// generated `chunom_standard.json` is an input too (content, or an absent marker, so deleting the
// file -- the documented way back to the old order -- also rebuilds). The paths default to the
// repository's; tests pass their own.
/** @param {{shardRoot?: string, orderPath?: string, chunomPath?: string, misspellingsPath?: string, viWordsPath?: string}} [paths] */
function computeInputsHash({
  shardRoot: shards = shardRoot,
  orderPath: order = orderPath,
  chunomPath: chunom = chunomPath,
  misspellingsPath: misspellings = misspellingsPath,
  viWordsPath: viWords = viWordsPath,
} = {}) {
  const hash = crypto.createHash('sha256');

  for (const filePath of collectFiles(shards)) {
    hash.update(path.relative(shards, filePath));
    hash.update('\0');
    hash.update(fs.readFileSync(filePath));
    hash.update('\0');
  }

  if (fs.existsSync(order)) {
    hash.update('user_nom_order.jsonc\0');
    hash.update(fs.readFileSync(order));
  }

  if (fs.existsSync(viWords)) {
    hash.update('\0user_vi_words.csv\0');
    hash.update(fs.readFileSync(viWords));
  }

  if (fs.existsSync(misspellings)) {
    hash.update('\0vi_misspellings.csv\0');
    hash.update(fs.readFileSync(misspellings));
  }

  // Borrowed words' readings, written by book-translator (scripts/reader/reading_aids.py).
  if (fs.existsSync(repoPaths.absolute.hanVietReadings)) {
    hash.update('\0han_viet_readings.json\0');
    hash.update(fs.readFileSync(repoPaths.absolute.hanVietReadings));
  }

  if (fs.existsSync(chunom)) {
    hash.update('\0chunom_standard.json\0');
    hash.update(fs.readFileSync(chunom));
  } else {
    hash.update('\0chunom_standard.json\0absent');
  }

  return hash.digest('hex');
}

// Each builder is isolated: a failure in one (e.g. a malformed shard) must not stop the other
// from rebuilding, and must not be swallowed -- it's logged so the next cycle's retry is visible.
function rebuildLocalUserscripts() {
  /** @type {Array<[string, {main: (argv: string[]) => void}]>} */
  const builders = [
    ['build-nom-userscript', require('./build-nom-userscript')],
    ['build-popupdict-userscript', require('./build-popupdict-userscript')],
  ];

  let allSucceeded = true;

  for (const [name, builder] of builders) {
    try {
      builder.main(['--local-only']);
    } catch (error) {
      allSucceeded = false;
      console.error(`[watch-local-userscripts] ${name} failed: ${/** @type {Error} */ (error).message}`);
    }
  }

  return allSucceeded;
}

// Compares `previousHash` against the current input state and rebuilds on a difference.
// Returns the hash to remember for the next cycle: the new hash once every builder has
// succeeded, or `previousHash` unchanged so a failed rebuild is retried next cycle instead of
// silently going stale. An error while hashing (an input removed or renamed mid-scan by a
// concurrent edit) or rebuilding skips the cycle the same way instead of ending the watcher.
// `hashInputs` and `rebuild` default to the real ones; tests pass their own.
/**
 * @param {string} previousHash
 * @param {{hashInputs?: () => string, rebuild?: () => boolean}} [options]
 * @returns {string}
 */
function checkAndRebuild(previousHash, { hashInputs = computeInputsHash, rebuild = rebuildLocalUserscripts } = {}) {
  let currentHash;
  try {
    currentHash = hashInputs();
  } catch (error) {
    console.error(
      `[watch-local-userscripts] could not read the inputs, retrying next cycle: ${/** @type {Error} */ (error).message}`
    );
    return previousHash;
  }

  if (currentHash === previousHash) {
    return previousHash;
  }

  console.log('[watch-local-userscripts] change detected, rebuilding local userscripts');
  let succeeded;
  try {
    succeeded = rebuild();
  } catch (error) {
    console.error(
      `[watch-local-userscripts] rebuild failed, retrying next cycle: ${/** @type {Error} */ (error).message}`
    );
    succeeded = false;
  }

  if (!succeeded) {
    return previousHash;
  }

  console.log('[watch-local-userscripts] rebuild complete');
  return currentHash;
}

// Resolves after `ms`, or as soon as `wakeUp` is called, so a stop signal ends the wait at once.
/** @param {number} ms @returns {{promise: Promise<void>, wakeUp: () => void}} */
function interruptibleSleep(ms) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  /** @type {() => void} */
  let wakeUp = () => {};
  /** @type {Promise<void>} */
  const promise = new Promise((resolve) => {
    wakeUp = resolve;
    timer = setTimeout(resolve, ms);
  });
  return {
    promise,
    wakeUp: () => {
      clearTimeout(timer);
      wakeUp();
    },
  };
}

// Runs until the process is signaled to stop. The first cycle only records a baseline -- it
// never rebuilds on startup -- since a running watcher assumes the local userscripts already
// match the current entries.
async function main() {
  let running = true;
  /** @type {{promise: Promise<void>, wakeUp: () => void} | null} */
  let currentSleep = null;
  const stop = () => {
    running = false;
    if (currentSleep) {
      currentSleep.wakeUp();
    }
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);

  let lastHash = computeInputsHash();
  console.log('[watch-local-userscripts] watching for changes, checking every 60s');

  while (running) {
    currentSleep = interruptibleSleep(CHECK_INTERVAL_MS);
    await currentSleep.promise;
    currentSleep = null;
    if (!running) {
      break;
    }
    lastHash = checkAndRebuild(lastHash);
  }

  console.log('[watch-local-userscripts] stopped');
}

module.exports = {
  computeInputsHash,
  checkAndRebuild,
  main,
};

if (require.main === module) {
  main().catch((error) => {
    console.error(`[watch-local-userscripts] stopped on an error: ${error.stack || error.message}`);
    process.exitCode = 1;
  });
}
