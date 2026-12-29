#!/usr/bin/env node
'use strict';

// Adds words to the hand-maintained lists, one or a file of them (docs/add-words.md):
//
//   node scripts/add-word.js                                   # the lists, what each is for and how many words it has
//   node scripts/add-word.js vi "trạm sạc" "charging station"  # a Vietnamese word and what it means
//   node scripts/add-word.js nom "trạm sạc" 站𤑟 "charging station"
//   node scripts/add-word.js misspelling "sáng lạn" "xán lạn"
//   node scripts/add-word.js sound "xoạc"                      # a syllable the homophone search may offer
//   node scripts/add-word.js vi --from words.tsv               # many: one a line, the same cells behind tabs (or a .csv)
//
// --dry-run only says what would change, --remove takes words out again, --build rebuilds what shows them.
// Every row of a call is checked before anything is written: one bad row and the lists stay as they are.

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { groupEntries } = require('./lib/dictionary-identity');
const { CJK_ONLY_PATTERN } = require('./lib/cjk');
const { parseCsv } = require('./lib/csv');
const { atomicWrite } = require('./lib/fsutil');
const { readJson } = require('./lib/sources');
const { cleanText, normalizeTerm, stableUnique } = require('./lib/text');
const { SEPARATOR, readUserViWords, writeUserViWords, toSourceEntries } = require('./lib/user-vi-words');
const { readAllEntries, removeEntries, upsertEntries } = require('./lib/nom-entries-store');
const { readMisspellings } = require('./lib/vi-misspellings');
const repoPaths = require('./lib/paths');

/** @typedef {import('./lib/user-vi-words').ViWord} ViWord */
/** @typedef {Record<string, string>} Paths repository paths by name (scripts/lib/paths.js); tests pass their own */
/** @typedef {{paths: Paths, dryRun: boolean, remove: boolean}} Options */
/** @typedef {{changed: string[], same: string[]}} Outcome what was added or removed, and what was there (or absent) already */
/**
 * @typedef {{use: string, cells: string, build: string[], count: (paths: Paths) => number,
 *   run: (rows: string[][], options: Options) => Outcome}} List
 */

// Not rebuild-userscripts: the third one (cjk-ruby) holds no Vietnamese word and needs book-translator's lists.
const BUILD_DICTIONARIES = ['rebuild-nom-userscript', 'rebuild-popupdict-userscript', 'rebuild-extension-vnedict-json'];
const LATIN_WORD = /^[\p{Script=Latin}\p{M}\d' -]+$/u;

/** @param {string} word @param {string} [example] */
function assertVietnamese(word, example = 'trạm sạc') {
  if (!word || !LATIN_WORD.test(word))
    throw new Error(`"${word}" is not a word in Vietnamese letters (like ${example})`);
}

/** @param {string[]} values @param {string} word */
function assertStorable(values, word) {
  const bad = values.find((value) => value.includes(SEPARATOR) || /[\r\n]/.test(value));
  if (bad) throw new Error(`"${word}": a "${SEPARATOR}" or a line break cannot stand in ${JSON.stringify(bad)}`);
}

// The build refuses to lose a meaning when it folds near-duplicates, and would stop at the word. Better said here.
/** @param {ViWord[]} rows the owner's rows of one word @param {import('./lib/dictionary-identity').SourceEntry[]} known */
function assertBuilds(rows, known) {
  try {
    groupEntries([...toSourceEntries(rows), ...known]);
  } catch (error) {
    throw new Error(
      `"${rows[0].vi}": the dictionary has nearly this meaning and cannot keep both; word it differently`,
      {
        cause: error,
      }
    );
  }
}

/** The base dictionary's rows of these words; none when the file was not fetched yet. @param {Paths} paths @param {Set<string>} keys */
function dictionaryRows(paths, keys) {
  /** @type {Map<string, import('./lib/dictionary-identity').SourceEntry[]>} */
  const rows = new Map();
  if (!fs.existsSync(paths.dictionary)) {
    console.error('vnedict2.json is not here (make fetch-dictionary): not compared with the meanings it has.');
    return rows;
  }
  for (const entry of readJson(paths.dictionary)) {
    const key = normalizeTerm(entry.vn);
    if (keys.has(key)) rows.set(key, [...(rows.get(key) || []), entry]);
  }
  return rows;
}

/**
 * The owner's rows by word. The list is edited by hand too, so a word may have several rows: rows of one spelling become one,
 * with the meanings of all; rows that differ in capitals stay apart.
 * @param {ViWord[]} rows @returns {Map<string, ViWord[]>}
 */
function rowsByWord(rows) {
  /** @type {Map<string, ViWord[]>} */
  const words = new Map();
  for (const row of rows) {
    const key = normalizeTerm(row.vi);
    const own = words.get(key) || [];
    const same = own.find((one) => one.vi === row.vi);
    if (same) same.meanings = stableUnique([...same.meanings, ...row.meanings]);
    else own.push(row);
    words.set(key, own);
  }
  return words;
}

/** @param {string[][]} rows @param {Options} options @returns {Outcome} */
function addVietnamese(rows, { paths, dryRun, remove }) {
  const words = rowsByWord(readUserViWords(paths.userViWords));
  const known = remove ? new Map() : dictionaryRows(paths, new Set(rows.map(([vi]) => normalizeTerm(vi))));
  /** @type {Outcome} */
  const outcome = { changed: [], same: [] };
  for (const [vi, ...meanings] of rows) {
    const key = normalizeTerm(vi);
    if (remove) {
      outcome[words.delete(key) ? 'changed' : 'same'].push(vi);
      continue;
    }
    assertVietnamese(vi);
    assertStorable(meanings, vi);
    if (!meanings.length) throw new Error(`"${vi}" needs a meaning: add-word.js vi "${vi}" "what it means"`);
    const nom = meanings.find((meaning) => CJK_ONLY_PATTERN.test(meaning.replace(/\s/g, '')));
    if (nom) throw new Error(`"${vi}": ${nom} alone would be read as Chữ Nôm; use the list nom, or "English (${nom})"`);
    const own = words.get(key) || [];
    // A word that stands in two spellings (Ba Lê, ba lê) gets the meaning in the row spelled the same way.
    const before = own.find((row) => row.vi === cleanText(vi)) || (own.length === 1 ? own[0] : undefined);
    const word = { vi: cleanText(vi), meanings: stableUnique([...(before ? before.meanings : []), ...meanings]) };
    const after = before ? own.map((row) => (row === before ? word : row)) : [...own, word];
    assertBuilds(after, known.get(key) || []);
    words.set(key, after);
    outcome[JSON.stringify(before) === JSON.stringify(word) ? 'same' : 'changed'].push(vi);
  }
  if (!dryRun && outcome.changed.length) writeUserViWords([...words.values()].flat(), paths.userViWords);
  return outcome;
}

/** @param {string[][]} rows @param {Options} options @returns {Outcome} */
function addNom(rows, { paths, dryRun, remove }) {
  const have = new Map(readAllEntries(paths.userNomEntries).map((entry) => [entry.key, entry]));
  /** @type {Outcome} */
  const outcome = { changed: [], same: [] };
  const entries = rows.map(([vi, nom, ...explain]) => {
    const before = have.get(normalizeTerm(vi));
    if (remove) {
      outcome[before ? 'changed' : 'same'].push(vi);
      return { vi, nom: [], explain: [] };
    }
    assertVietnamese(vi);
    const forms = cleanText(nom)
      .split(/[\s,，、/|]+/)
      .filter(Boolean);
    const wrong = forms.find((form) => !CJK_ONLY_PATTERN.test(form));
    if (!forms.length || wrong)
      throw new Error(`"${vi}" needs its Chữ Nôm behind it, not ${JSON.stringify(nom || '')}`);
    assertStorable(explain, vi);
    const is = (/** @type {string[]} */ all, /** @type {string[]} */ some) => some.every((one) => all.includes(one));
    outcome[before && is(before.nom, forms) && is(before.explain, explain) ? 'same' : 'changed'].push(vi);
    return { vi: cleanText(vi), nom: forms, explain };
  });
  if (dryRun || !outcome.changed.length) return outcome;
  if (remove) removeEntries(paths.userNomEntries, outcome.changed);
  else upsertEntries(paths.userNomEntries, entries);
  return outcome;
}

/** Appends lines to a list that is one word a line, or takes them out. @param {string} file @param {string[]} lines @param {boolean} remove */
function editLines(file, lines, remove) {
  const text = fs.readFileSync(file, 'utf8').replace(/\n*$/, '\n');
  const gone = new Set(lines);
  const kept = remove
    ? text
        .split('\n')
        .filter((line) => !gone.has(line))
        .join('\n')
    : text + lines.join('\n') + '\n';
  atomicWrite(file, kept);
}

/** @param {string[][]} rows @param {Options} options @returns {Outcome} */
function addMisspelling(rows, { paths, dryRun, remove }) {
  const have = new Map(readMisspellings(paths.viMisspellings).map(({ wrong, right }) => [wrong, right]));
  /** @type {Outcome} */
  const outcome = { changed: [], same: [] };
  /** @type {string[]} */
  const lines = [];
  const file = fs.readFileSync(paths.viMisspellings, 'utf8').split(/\r?\n/);
  for (const [wrongCell, rightCell, confusion] of rows) {
    const wrong = normalizeTerm(wrongCell);
    if (remove) {
      const line = file.find((one, at) => at > 0 && normalizeTerm(one.split(',')[0]) === wrong);
      outcome[line ? 'changed' : 'same'].push(wrong);
      if (line) lines.push(line);
      continue;
    }
    const right = normalizeTerm(rightCell);
    assertVietnamese(wrong, 'sáng lạn');
    assertVietnamese(right, 'xán lạn');
    // One word alone is nearly always right somewhere: "chung" is a word, "chung thành" stands in "gộp chung thành một".
    if (!wrong.includes(' ') || wrong === right)
      throw new Error(`"${wrong}": two words or more, and not the right form`);
    if (have.has(wrong) && have.get(wrong) !== right) throw new Error(`"${wrong}" is there, for "${have.get(wrong)}"`);
    outcome[have.has(wrong) ? 'same' : 'changed'].push(wrong);
    const kind = confusion || 'own';
    // This list is read line-by-line on both the JavaScript and Python sides.
    if (/[",\r\n]/.test(kind)) throw new Error(`"${wrong}": confusion cannot contain a comma, quote or line break`);
    if (!have.has(wrong)) lines.push(`${wrong},${right},${kind}`);
    have.set(wrong, right);
  }
  if (!dryRun && lines.length) editLines(paths.viMisspellings, lines, remove);
  return outcome;
}

/** @param {string[][]} rows @param {Options} options @returns {Outcome} */
function addSound(rows, { paths, dryRun, remove }) {
  const have = new Set(fs.readFileSync(paths.realwordsSource, 'utf8').split(/\r?\n/));
  /** @type {Outcome} */
  const outcome = { changed: [], same: [] };
  for (const [cell] of rows) {
    const word = normalizeTerm(cell);
    assertVietnamese(word, 'xoạc');
    if (word.includes(' ')) throw new Error(`"${word}": this list is of single syllables`);
    outcome[have.has(word) === remove ? 'changed' : 'same'].push(word);
    if (!remove) have.add(word);
  }
  if (!dryRun && outcome.changed.length) editLines(paths.realwordsSource, outcome.changed, remove);
  return outcome;
}

/** @type {Record<string, List>} */
const LISTS = {
  vi: {
    use: 'a Vietnamese word and what it means: popup dictionary and website',
    cells: 'WORD MEANING [MEANING...]',
    build: BUILD_DICTIONARIES,
    count: (paths) => readUserViWords(paths.userViWords).length,
    run: addVietnamese,
  },
  nom: {
    use: 'the Chữ Nôm of a word: ruby on pages, popup, website, the reader and the Rime keyboard of book-translator',
    cells: 'WORD NÔM [MEANING...]',
    build: BUILD_DICTIONARIES,
    count: (paths) => readAllEntries(paths.userNomEntries).length,
    run: addNom,
  },
  misspelling: {
    use: 'a spelling that is never right, shown with the entry of the right one',
    cells: 'WRONG RIGHT [CONFUSION]',
    build: BUILD_DICTIONARIES,
    count: (paths) => readMisspellings(paths.viMisspellings).length,
    run: addMisspelling,
  },
  sound: {
    use: 'a syllable the homophone search may offer',
    cells: 'SYLLABLE',
    build: ['rebuild-realwords-lexicon'],
    count: (paths) =>
      fs
        .readFileSync(paths.realwordsSource, 'utf8')
        .split('\n')
        .filter((l) => l && l[0] !== '#').length,
    run: addSound,
  },
};

/** The rows of a file: a .csv, or cells behind tabs; lines that begin with # are notes. @param {string} file @returns {string[][]} */
function readRows(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const rows = file.endsWith('.csv') ? parseCsv(text) : text.split(/\r?\n/).map((line) => line.split('\t'));
  return rows.filter((row) => row.some((cell) => cell.trim()) && !row[0].trimStart().startsWith('#'));
}

/** Validate the positional fields before any list writer runs. @param {string[][]} rawRows
 * @param {string} name @param {boolean} remove */
function checkedRows(rawRows, name, remove) {
  const max = remove || name === 'sound' ? 1 : name === 'misspelling' ? 3 : Infinity;
  return rawRows.map((raw, index) => {
    if (raw.some((cell) => /[\r\n]/.test(cell))) throw new Error(`row ${index + 1}: cells must be single-line`);
    const row = raw.map((cell) => cleanText(cell));
    // Ignore optional trailing empty cells (e.g. a spreadsheet's unused last column),
    // but never shift a later value into an empty required field.
    while (row.length && !row[row.length - 1]) row.pop();
    if (!row.length || row.some((cell) => !cell)) throw new Error(`row ${index + 1}: empty cell in ${name} row`);
    if (row.length > max) throw new Error(`row ${index + 1}: too many cells for ${remove ? 'removal' : name}`);
    return row;
  });
}

/** @param {string[]} argv @param {{paths?: Paths, log?: (line: string) => void, make?: (targets: string[]) => void}} [seams] */
function main(argv = process.argv.slice(2), seams = {}) {
  const { paths = repoPaths.absolute, log = console.log, make = runMake } = seams;
  /** @type {string[]} */
  const words = [];
  /** @type {Set<string>} */
  const flags = new Set();
  let from = '';
  for (let at = 0; at < argv.length; at += 1) {
    if (argv[at] === '--from') {
      if (from || !argv[at + 1] || argv[at + 1].startsWith('--')) throw new Error('one --from FILE is required');
      from = argv[++at];
    } else if (argv[at].startsWith('--')) flags.add(argv[at]);
    else words.push(argv[at]);
  }
  const unknown = [...flags].find((flag) => !['--dry-run', '--remove', '--build'].includes(flag));
  if (unknown) throw new Error(`no option ${unknown}; there are --from FILE, --dry-run, --remove and --build`);
  const [name, ...cells] = words;
  if (!name) {
    if (from || flags.size) throw new Error('choose a list before using options');
    for (const [key, list] of Object.entries(LISTS)) {
      log(`${key}  ${list.cells}\n    ${list.use} (${list.count(paths)} so far)`);
    }
    return 0;
  }
  const list = LISTS[name];
  if (!list) throw new Error(`no list "${name}"; there are ${Object.keys(LISTS).join(', ')}`);
  if (from && cells.length) throw new Error('choose a direct word or --from FILE, not both');
  const dryRun = flags.has('--dry-run');
  const remove = flags.has('--remove');
  const rows = checkedRows(from ? readRows(from) : [cells], name, remove);
  if (!rows.length || !rows[0].length) throw new Error(`usage: node scripts/add-word.js ${name} ${list.cells}`);
  /** @type {Outcome} */
  let outcome;
  try {
    outcome = list.run(rows, { paths, dryRun, remove });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    // Validation errors precede writes, but an OS error while publishing multiple shards
    // may leave earlier files written. Do not falsely promise rollback in that case.
    const osError = /** @type {NodeJS.ErrnoException} */ (error).code;
    throw new Error(`${detail}. ${osError ? 'Check the source diff before retrying.' : 'Nothing was written.'}`, {
      cause: error,
    });
  }
  const { changed, same } = outcome;
  const verb = remove ? 'removed' : 'added';
  log(`${dryRun ? `would be ${verb}` : verb}: ${changed.length}${changed.length ? ` (${shortened(changed)})` : ''}`);
  if (same.length) log(`${remove ? 'not in the list' : 'there already'}: ${same.length} (${shortened(same)})`);
  if (dryRun || !changed.length) return 0;
  if (flags.has('--build')) make(list.build);
  else log(`To see it: make ${list.build.join(' ')}`);
  return 0;
}

/** @param {string[]} words */
function shortened(words) {
  return words.slice(0, 5).join(', ') + (words.length > 5 ? ', …' : '');
}

/** @param {string[]} targets */
function runMake(targets) {
  execFileSync('make', targets, { cwd: path.resolve(__dirname, '..'), stdio: 'inherit' });
}

module.exports = { LISTS, main, readRows };

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`add-word: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  }
}
