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

/** Removes a lock its program left behind. Renamed first, so only one of two waiting writers does it. @param {string} lock */
function takeAwayAbandonedLock(lock) {
  const found = statIfPresent(lock);
  if (!found || Date.now() - found.mtimeMs < STALE_MS) return;
  const aside = `${lock}.stale-${process.pid}`;
  try {
    fs.renameSync(lock, aside);
    fs.rmdirSync(aside);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') throw error;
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
