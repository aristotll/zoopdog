#!/usr/bin/env node
'use strict';

// Appends Vietnamese headwords that `vnedict2.json` has no entry for yet. Input is a JSON array of `{vn, en: [{def, pos}]}`
// rows, e.g. the offline Eudic MDict dictionaries (Lac Viet, 4-in-1, mtMdict, Prodic ...) extracted by
// `book-translator/scripts/glossary/build_eudic_mdx_words.py vi-en --out FILE` (see docs/dictionary-data.md).
//
// Only absent headwords are added: a candidate whose normalized key already has an entry is skipped whole, and no existing row
// changes. A candidate's glosses are kept one by one while the grouped result is still lossless (the grouping in
// `lib/dictionary-identity.js` folds near-duplicate glosses, and `verifyLossless` refuses some folds, which would fail the
// userscript and website builds); a candidate left with no gloss is dropped. Existing rows keep their order and new rows go
// last, so a rerun with the same input adds nothing.

const { atomicWrite } = require('./lib/fsutil');
const { withDictionarySourceLock, reportDictionarySourceError } = require('./lib/dictionary-source-lock');
const { readJson } = require('./lib/sources');
const { groupEntries, verifyLossless } = require('./lib/dictionary-identity');
const { normalizeTerm } = require('./lib/text');
const repoPaths = require('./lib/paths');

/** @param {{vn: string, en: {def: string, pos: string}[]}} entry */
function isLossless(entry) {
  try {
    verifyLossless([entry], groupEntries([entry]));
    return true;
  } catch {
    return false;
  }
}

/**
 * Keeps the leading glosses that survive the grouping check; returns null when no gloss does.
 * @param {{vn: string, en: {def: string, pos: string}[]}} candidate
 */
function vetCandidate(candidate) {
  const kept = [];
  for (const sense of candidate.en || []) {
    if (!sense || typeof sense.def !== 'string' || !sense.def.trim()) {
      continue;
    }
    const trial = { vn: candidate.vn, en: [...kept, { def: sense.def, pos: sense.pos || '' }] };
    if (isLossless(trial)) {
      kept.push(trial.en[trial.en.length - 1]);
    }
  }
  return kept.length ? { vn: candidate.vn, en: kept } : null;
}

/**
 * @param {{vn: string, en: {def: string, pos: string}[]}[]} dictionary Rows of `vnedict2.json`, appended to in place.
 * @param {{vn: string, en: {def: string, pos: string}[]}[]} candidates
 */
function mergeViEntries(dictionary, candidates) {
  const known = new Set(dictionary.map((entry) => normalizeTerm(entry.vn)));
  const result = { added: 0, skippedExisting: 0, droppedEntries: 0, droppedSenses: 0 };
  for (const candidate of candidates) {
    const key = normalizeTerm(candidate.vn || '');
    if (!key || known.has(key)) {
      result.skippedExisting += 1;
      continue;
    }
    const vetted = vetCandidate(candidate);
    if (!vetted) {
      result.droppedEntries += 1;
      continue;
    }
    result.droppedSenses += (candidate.en || []).length - vetted.en.length;
    known.add(key);
    dictionary.push(vetted);
    result.added += 1;
  }
  return result;
}

function readCandidates(input) {
  const candidates = readJson(input);
  if (!Array.isArray(candidates)) throw new Error(`Invalid import ${input}: expected a JSON array`);
  for (const [index, candidate] of candidates.entries()) {
    if (
      !candidate ||
      typeof candidate !== 'object' ||
      Array.isArray(candidate) ||
      typeof candidate.vn !== 'string' ||
      !candidate.vn.trim() ||
      !Array.isArray(candidate.en)
    ) {
      throw new Error(`Invalid import ${input}: row ${index + 1} must contain nonempty vn and an en array`);
    }
  }
  return candidates;
}

function main(argv = process.argv.slice(2)) {
  const flag = (name) => {
    const index = argv.indexOf(name);
    return index === -1 ? undefined : argv[index + 1];
  };
  const input = flag('--input');
  if (!input) {
    throw new Error('usage: merge-vi-entries-into-vnedict2.js --input FILE [--dictionary FILE] [--dry-run]');
  }
  const dictionaryPath = flag('--dictionary') || repoPaths.absolute.dictionary;
  const candidates = readCandidates(input);
  function apply(dictionary, publish) {
    const result = mergeViEntries(dictionary, candidates);
    if (result.added) publish(JSON.stringify(dictionary));
    console.log(
      `Added ${result.added} entries (skipped existing: ${result.skippedExisting}, dropped entries: ` +
        `${result.droppedEntries}, dropped glosses: ${result.droppedSenses}); total ${dictionary.length}`
    );
    return result;
  }
  if (argv.includes('--dry-run')) return apply(readJson(dictionaryPath), () => {});
  return withDictionarySourceLock(dictionaryPath, (bytes, replace) => {
    if (!bytes) throw new Error(`Missing dictionary: ${dictionaryPath}`);
    return apply(JSON.parse(bytes.toString('utf8')), (body) => replace(body, atomicWrite));
  });
}

module.exports = { mergeViEntries, vetCandidate, main };

if (require.main === module) {
  try {
    main();
  } catch (error) {
    process.exitCode = reportDictionarySourceError(error);
  }
}
