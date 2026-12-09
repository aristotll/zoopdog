'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');

/** Resolve existing symlinks (or the existing parent of a new file). @param {string} target */
function sourcePath(target) {
  const resolved = path.resolve(target);
  try { return fs.realpathSync(resolved); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const parent = path.dirname(resolved);
    fs.mkdirSync(parent, {recursive: true});
    return path.join(fs.realpathSync(parent), path.basename(resolved));
  }
}

/** @param {string} location */
function readIfPresent(location) {
  try { return fs.readFileSync(location); } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

/**
 * Serialize project writers, and detect visible edits by other programs before replacing.
 * Never auto-remove another process's lock; a killed holder needs explicit recovery.
 * @template T
 * @param {string} target
 * @param {(current: Buffer|null, replace: (bytes: string|Buffer, write: Function) => void) => T} operation
 * @returns {T}
 */
function withDictionarySourceLock(target, operation) {
  const location = sourcePath(target);
  const lock = location + '.write-lock';
  try { fs.mkdirSync(lock); } catch (error) {
    if (error.code === 'EEXIST') throw new Error(`Dictionary is busy: ${lock}. Retry after the writer exits; see docs/dictionary-data.md.`);
    throw error;
  }
  const owner = path.join(lock, 'owner');
  const marker = Buffer.from(`${process.pid} ${randomUUID()}\n`);
  try {
    fs.writeFileSync(owner, marker, {flag: 'wx'});
    const current = readIfPresent(location);
    return operation(current, (bytes, write) => {
      const observed = readIfPresent(location);
      if (Boolean(observed) !== Boolean(current) || (current && !current.equals(observed))) {
        throw new Error('Dictionary was edited during this operation; no changes were written. Retry with the current file.');
      }
      write(location, bytes);
    });
  } finally {
    if (readIfPresent(owner)?.equals(marker)) {
      fs.unlinkSync(owner);
      fs.rmdirSync(lock);
    }
  }
}

module.exports = {withDictionarySourceLock};
