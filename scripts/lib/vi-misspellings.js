'use strict';
// Common Vietnamese misspellings ("trung thủy" for "chung thủy"): zd-extension/db_src/vi_misspellings.csv.
//
// A misspelling is an *alias* of the correct phrase, added to a finished dictionary or Nom map, so every
// matcher (popup, nom-ruby, the reader server reads the same file) handles it with no matching rule of its
// own. Letters are never swapped automatically: "con châu" would become "con trâu". A row belongs in the
// file only when the wrong form is never correct running text, and it has two words or more.
const fs = require('node:fs');
const repoPaths = require('./paths');

/** @typedef {{wrong: string, right: string}} Misspelling */

// Old and new tone placement of oa / oe / uy ("thủy" / "thuỷ"): dictionaries key both.
const TONE_PAIRS = ['oa', 'oe', 'uy'].flatMap(([first, second]) =>
  ['\u0300', '\u0301', '\u0303', '\u0309', '\u0323'].map((tone) => [
    (first + tone + second).normalize('NFC'),
    (first + second + tone).normalize('NFC'),
  ])
);

/** @param {string} phrase @returns {string[]} the phrase in both tone placements */
function toneSpellings(phrase) {
  const swapped = (/** @type {number} */ from) =>
    TONE_PAIRS.reduce((text, pair) => text.split(pair[from]).join(pair[1 - from]), phrase);
  return Array.from(new Set([phrase, swapped(0), swapped(1)]));
}

/** @param {string} [filePath] @returns {Misspelling[]} */
function readMisspellings(filePath = repoPaths.absolute.viMisspellings) {
  if (!fs.existsSync(filePath)) return []; // an optional layer, like the others: none in a bare data folder
  return fs
    .readFileSync(filePath, 'utf8')
    .split(/\r?\n/)
    .slice(1)
    .filter(Boolean)
    .map((line) => {
      const [wrong, right] = line.split(',').map((cell) => cell.trim().normalize('NFC').toLocaleLowerCase('vi-VN'));
      return { wrong, right };
    });
}

/**
 * Calls `alias(wrongSpelling, rightKey, right)` for every spelling of every row whose correct form `has` a value
 * and whose wrong form has none of its own.
 * @param {Misspelling[]} rows @param {(key: string) => boolean} has
 * @param {(wrong: string, rightKey: string, right: string) => void} alias
 */
function forEachAlias(rows, has, alias) {
  for (const { wrong, right } of rows) {
    const rightKey = toneSpellings(right).find(has);
    if (!rightKey) continue;
    for (const spelling of toneSpellings(wrong)) alias(spelling, rightKey, right);
  }
}

module.exports = { readMisspellings, forEachAlias, toneSpellings };
