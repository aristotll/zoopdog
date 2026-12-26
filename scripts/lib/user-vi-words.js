'use strict';

// The owner's own Vietnamese words and what they mean: zd-extension/db_src/user_vi_words.csv (`vi,meaning`, several
// meanings joined with `|`). `vnedict2.json` is gitignored and imports never touch an entry it has, so a word written there
// by hand is lost on another machine and a meaning can never be added to a word that exists. This file is committed and is
// folded in at build time, in front of the dictionary's own rows, by the popup userscripts and the website's dictionary.
// `scripts/add-word.js` writes it. Chu Nom belongs in `user_nom_entries/`: a line of Han characters alone is read as Nom.
const fs = require('node:fs');
const repoPaths = require('./paths');
const { parseCsv } = require('./csv');
const { atomicWrite } = require('./fsutil');
const { cleanText, normalizeTerm, stableUnique } = require('./text');

const COLUMNS = 'vi,meaning';
const SEPARATOR = '|';

/** @typedef {{vi: string, meanings: string[]}} ViWord */

/** @param {string} [filePath] @returns {ViWord[]} */
function readUserViWords(filePath = repoPaths.absolute.userViWords) {
  if (!fs.existsSync(filePath)) return []; // an optional layer, like the others: none in a bare data folder
  return parseCsv(fs.readFileSync(filePath, 'utf8'), { columns: 2 })
    .slice(1)
    .filter((row) => row[0])
    .map(([vi, meaning]) => ({
      vi: cleanText(vi),
      meanings: stableUnique(meaning.split(SEPARATOR).map((value) => cleanText(value))),
    }));
}

/** @param {string} field */
function quoted(field) {
  return /[",\r\n]/.test(field) ? `"${field.replace(/"/g, '""')}"` : field;
}

/** @param {ViWord[]} words @param {string} [filePath] */
function writeUserViWords(words, filePath = repoPaths.absolute.userViWords) {
  const keyed = words.map((word) => ({ key: normalizeTerm(word.vi), word }));
  // Code points, not a locale's order: one more word is one more line in the diff on every machine.
  keyed.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const lines = keyed.map(({ word }) => `${quoted(word.vi)},${quoted(word.meanings.join(SEPARATOR))}`);
  atomicWrite(filePath, `${[COLUMNS, ...lines].join('\n')}\n`);
}

/** The words as rows of the dictionary. @param {ViWord[]} words */
function toSourceEntries(words) {
  return words.map(({ vi, meanings }) => ({ vn: vi, en: meanings.map((def) => ({ def, pos: '' })) }));
}

module.exports = { SEPARATOR, readUserViWords, writeUserViWords, toSourceEntries };
