'use strict';

const fs = require('node:fs');
const path = require('node:path');

/** @param {string} target @param {string | NodeJS.ArrayBufferView} content */
function atomicWrite(target, content) {
  fs.mkdirSync(path.dirname(target), {recursive: true});
  const temporary = `${target}.tmp-${process.pid}`;
  try {
    fs.writeFileSync(temporary, content);
    fs.renameSync(temporary, target);
  } finally {
    if (fs.existsSync(temporary)) {
      fs.unlinkSync(temporary);
    }
  }
}

/** @param {string} target */
function isFile(target) {
  return fs.existsSync(target) && fs.statSync(target).isFile();
}

/** @param {string} target */
function isDirectory(target) {
  return fs.existsSync(target) && fs.statSync(target).isDirectory();
}

// Every entry under `dir`, recursively, with its full path; empty when `dir` is no directory.
/** @param {string} dir */
function walk(dir) {
  if (!isDirectory(dir)) {
    return [];
  }
  return fs.readdirSync(dir, {recursive: true, withFileTypes: true})
    .map((entry) => ({entry, full: path.join(entry.parentPath, entry.name)}));
}

/** @param {string} dir @returns {string[]} the files under `dir`, recursively */
function walkFiles(dir) {
  return walk(dir).filter(({entry}) => entry.isFile()).map(({full}) => full);
}

/** @param {string} dir @returns {string[]} the directories under `dir`, recursively, sorted */
function walkDirectories(dir) {
  return walk(dir).filter(({entry}) => entry.isDirectory()).map(({full}) => full).sort();
}

module.exports = {atomicWrite, isFile, isDirectory, walkFiles, walkDirectories};
