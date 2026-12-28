#!/usr/bin/env node
'use strict';

// Read-only inventory of exact source headwords in an editorial candidate list. Never imports,
// fetches, folds accents, invents meanings, or claims that a word can be typed on a device.
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { DICTIONARY_SOURCE } = require('./fetch-dictionary');
const { parseCsv } = require('./lib/csv');
const { normalizeTerm, cleanText } = require('./lib/text');
const { readUserViWords } = require('./lib/user-vi-words');
const { readAllEntries } = require('./lib/nom-entries-store');
const { readMisspellings } = require('./lib/vi-misspellings');
const { absolute } = require('./lib/paths');

const CANDIDATE = /^[\p{Script=Latin}\p{M}\d' -]+$/u;
/** @typedef {{term: string, key: string, occurrences: number, rows: number}} Candidate */
/** @typedef {{paths?: Record<string,string>, pin?: typeof DICTIONARY_SOURCE, log?: (text: string) => void}} Seams */

/** @param {Buffer} bytes */
function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Input is headerless: WORD [COUNT]. Counts are positive occurrence weights and sum across
 * normalized duplicates. Blank lines and # comments are ignored; a definition belongs in
 * the separate add-word importer, not this file.
 * @param {Buffer} bytes @param {boolean} csv
 */
function candidateRows(bytes, csv) {
  const text = bytes.toString('utf8').replace(/^\uFEFF/, '');
  const rows = csv ? parseCsv(text) : text.split(/\r\n|\n|\r/).map((line) => line.split('\t'));
  /** @type {Map<string, Candidate>} */
  const candidates = new Map();
  for (const [index, row] of rows.entries()) {
    if (row.every((cell) => !cell.trim()) || row[0].trimStart().startsWith('#')) continue;
    if (row.some((cell) => /[\r\n]/.test(cell)) || row.length > 2 || !CANDIDATE.test(cleanText(row[0]))) {
      throw new Error(`row ${index + 1}: expected a single-line Vietnamese/Latin headword and optional count`);
    }
    const term = cleanText(row[0]);
    const key = normalizeTerm(term);
    const raw = row[1]?.trim() || '1';
    const count = Number(raw);
    if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(count)) {
      throw new Error(`row ${index + 1}: count must be a positive safe integer`);
    }
    const before = candidates.get(key);
    const occurrences = (before?.occurrences || 0) + count;
    if (!Number.isSafeInteger(occurrences)) throw new Error(`row ${index + 1}: duplicate count overflow`);
    candidates.set(key, { term: before?.term || term, key, occurrences, rows: (before?.rows || 0) + 1 });
  }
  if (!candidates.size) throw new Error('No candidates in the input');
  return [...candidates.values()].sort(
    (a, b) => b.occurrences - a.occurrences || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
  );
}

/** @param {string} file @param {Set<string>} keys @param {typeof DICTIONARY_SOURCE} pin */
function readBaseCoverage(file, keys, pin) {
  const matches = new Set();
  const expected = { tag: pin.tag, sha256: pin.sha256 };
  if (!fs.existsSync(file)) return { source: { state: 'missing', sha256: null, expected }, matches };
  const bytes = fs.readFileSync(file);
  const sha256 = digest(bytes);
  const rows = JSON.parse(bytes.toString('utf8'));
  if (!Array.isArray(rows)) throw new Error('Base dictionary is not an array');
  for (const [index, row] of rows.entries()) {
    if (!row || typeof row.vn !== 'string' || !Array.isArray(row.en)) {
      throw new Error(`Invalid base dictionary row ${index + 1}`);
    }
    const key = normalizeTerm(row.vn);
    if (keys.has(key)) matches.add(key);
  }
  return { source: { state: sha256 === pin.sha256 ? 'pinned' : 'local-unpinned', sha256, expected }, matches };
}

/**
 * Exact headword inventory in the three named source layers. Misspellings and sound-list
 * syllables are independent evidence, not dictionary coverage. Other builders' generated
 * aliases, accent-folding and optional Nôm layers are deliberately outside this report.
 * @param {Buffer} bytes @param {boolean} csv @param {Record<string,string>} paths
 * @param {typeof DICTIONARY_SOURCE} pin @param {boolean} requirePin
 */
function auditCoverage(bytes, csv, paths, pin, requirePin) {
  const candidates = candidateRows(bytes, csv);
  const base = readBaseCoverage(paths.dictionary, new Set(candidates.map(({ key }) => key)), pin);
  if (requirePin && base.source.state !== 'pinned') {
    throw new Error(
      `Base asset is ${base.source.state}, not the pinned bytes; use a disposable checkout with make fetch-dictionary`
    );
  }
  // These are tracked lists; a missing file or shard is an incomplete checkout, not an empty vocabulary.
  for (const file of [paths.userViWords, paths.viMisspellings, paths.realwordsSource]) {
    if (!fs.existsSync(file)) throw new Error(`Missing tracked source: ${file}`);
  }
  const vi = new Set(readUserViWords(paths.userViWords).map((entry) => normalizeTerm(entry.vi)));
  const nom = new Set(readAllEntries(paths.userNomEntries).map((entry) => entry.key));
  const aliases = new Map(
    readMisspellings(paths.viMisspellings).map(({ wrong, right }) => [normalizeTerm(wrong), right])
  );
  const sounds = new Set(
    fs
      .readFileSync(paths.realwordsSource, 'utf8')
      .split(/\r\n|\n|\r/)
      .map((line) => normalizeTerm(line))
      .filter((line) => line && !line.startsWith('#'))
  );
  const counts = { exact: 0, aliasReview: 0, sourceGap: 0, unknownBase: 0, soundListed: 0 };
  const words = candidates.map((candidate) => {
    const { key } = candidate;
    const sources = {
      base: base.source.state === 'missing' ? null : base.matches.has(key),
      personalVi: vi.has(key),
      personalNom: nom.has(key),
      configuredAliasTarget: aliases.get(key) || null,
      soundListed: sounds.has(key),
    };
    const state =
      sources.base || sources.personalVi || sources.personalNom
        ? 'exact'
        : sources.configuredAliasTarget
          ? 'aliasReview'
          : base.source.state === 'missing'
            ? 'unknownBase'
            : 'sourceGap';
    counts[state]++;
    if (sources.soundListed) counts.soundListed++;
    return { ...candidate, state, sources };
  });
  const inputRows = candidates.reduce((total, word) => total + word.rows, 0);
  return {
    schemaVersion: 1,
    input: { sha256: digest(bytes), rows: inputRows, unique: words.length, duplicateRows: inputRows - words.length },
    base: base.source,
    counts,
    words,
  };
}

/** @param {string[]} argv @param {Seams} [seams] */
function main(argv = process.argv.slice(2), seams = {}) {
  const { paths = absolute, pin = DICTIONARY_SOURCE, log = console.log } = seams;
  let file = '';
  let requirePin = false;
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--from' && !file && argv[index + 1] && !argv[index + 1].startsWith('--')) file = argv[++index];
    else if (arg === '--require-pinned-base' && !requirePin) requirePin = true;
    else throw new Error(`Unexpected option ${arg}; usage: --from FILE [--require-pinned-base]`);
  }
  if (!file) throw new Error('Usage: node scripts/audit-word-coverage.js --from FILE [--require-pinned-base]');
  const report = auditCoverage(fs.readFileSync(file), /\.csv$/i.test(file), paths, pin, requirePin);
  log(JSON.stringify(report, null, 2));
  return report;
}

module.exports = { main };

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`audit-word-coverage: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  }
}
