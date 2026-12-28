'use strict';

// One writer at a time on the `user_nom_entries/` shards, across programs: this repository's
// `add-word`, and book-translator's reader server ("Add Chữ Nôm entry"), which writes the same files
// from Python. Each reads a shard, adds its row and replaces the file, so without a common lock the
// later one drops the row the earlier one had just saved.
//
// The lock is a directory, because creating one is atomic in both languages. The Python half is
// `directory_lock` in book-translator's `scripts/path_lock.py`: the name and the two times below must
// stay the same there.
const fs = require('node:fs');
const path = require('node:path');

const NOM_ENTRIES_LOCK = '.write-lock';
/** How long to wait for the other writer; it needs milliseconds. */
const WAIT_MS = 5000;
/** A lock this old was left by a program that was killed: no write takes a minute. */
const STALE_MS = 60000;
const PAUSE_MS = 20;

/** @param {string} lock @returns {fs.Stats | null} */
function statIfPresent(lock) {
  try {
    return fs.statSync(lock);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return null;
    throw error;
  }
}

/** @param {string} lock */
function isAbandoned(lock) {
  const found = statIfPresent(lock);
  return found !== null && Date.now() - found.mtimeMs >= STALE_MS;
}

/**
 * Removes a lock its program left behind. Two waiting writers can both see it, and the second would then remove the
 * first one's new lock: whoever takes it away holds a lock of its own for that moment and looks again.
 * @param {string} lock
 */
function takeAwayAbandonedLock(lock) {
  if (!isAbandoned(lock)) return;
  const guard = `${lock}.stale`;
  try {
    fs.mkdirSync(guard);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'EEXIST') return;
    throw error;
  }
  try {
    if (isAbandoned(lock)) fs.rmdirSync(lock);
  } finally {
    fs.rmdirSync(guard);
  }
}

/** @param {string} lock @returns {fs.Stats} */
function acquire(lock) {
  const deadline = Date.now() + WAIT_MS;
  for (;;) {
    try {
      fs.mkdirSync(lock);
      return fs.statSync(lock);
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'EEXIST') throw error;
    }
    takeAwayAbandonedLock(lock);
    if (Date.now() >= deadline) {
      throw new Error(`The Chữ Nôm entries are being saved by another program (${lock}). Try again in a moment.`);
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, PAUSE_MS);
  }
}

/**
 * Runs `write` while no other program writes the shards under `rootDir`.
 * @template T
 * @param {string} rootDir
 * @param {() => T} write
 * @returns {T}
 */
function withNomEntriesLock(rootDir, write) {
  const lock = path.join(rootDir, NOM_ENTRIES_LOCK);
  const mine = acquire(lock);
  try {
    return write();
  } finally {
    // Not the lock of a writer that took over while this one was asleep for more than a minute.
    if (statIfPresent(lock)?.ino === mine.ino) fs.rmdirSync(lock);
  }
}

module.exports = { NOM_ENTRIES_LOCK, STALE_MS, withNomEntriesLock };
