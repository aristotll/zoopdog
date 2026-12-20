'use strict';

// The `user_nom_entries` shard row shape on the shared RFC 4180 parser (./csv.js) and a matching
// writer. No external dependency is used (this repo has no runtime npm dependency, per
// AGENTS.md); the format is three columns with no quoting edge case beyond RFC 4180 itself.
const { parseCsv } = require('./csv');
const { cleanText, normalizeTerm } = require('./text');

const HEADER = ['vi', 'nom', 'explain'];
const LIST_SEPARATOR = '|';

/** @param {string} field */
function needsQuoting(field) {
  return field.includes(',') || field.includes('"') || field.includes('\n') || field.includes('\r');
}

/** @param {string} field */
function quoteField(field) {
  return needsQuoting(field) ? `"${field.replace(/"/g, '""')}"` : field;
}

/** @param {string[]} fields */
function serializeRow(fields) {
  return fields.map(quoteField).join(',');
}

/** @param {string[] | null | undefined} values */
function joinList(values) {
  return (values || []).join(LIST_SEPARATOR);
}

/** @param {string} value */
function splitList(value) {
  return value === '' ? [] : value.split(LIST_SEPARATOR);
}

// Throws rather than silently joining two values into one ambiguous cell -- no `nom`/`explain`
// value has ever contained `|` in this dataset (see design.md Decision 3), so this only fires on
// genuinely new, unexpected input.
/** @param {string[] | null | undefined} values @param {string} field @param {string} vi */
function assertNoListSeparator(values, field, vi) {
  for (const value of values || []) {
    if (value.includes(LIST_SEPARATOR)) {
      throw new Error(
        `Cannot store "${vi}": ${field} value ${JSON.stringify(value)} contains the reserved ` +
          `list separator "${LIST_SEPARATOR}"`
      );
    }
  }
}

// One shard file's rows -> entries, sorted by normalized `vi` (the order shards are always
// written in). Blank lines and the header are skipped so a hand-created empty file (header only)
// parses to an empty array.
/** @param {unknown} text */
function parseShardCsv(text) {
  const rows = parseCsv(String(text || ''), { columns: HEADER.length });
  /** @type {{vi: string, nom: string[], explain: string[]}[]} */
  const entries = [];
  for (const row of rows) {
    if (!row.length || (row.length === 1 && row[0] === '')) continue;
    const [vi, nom, explain] = row;
    if (vi === HEADER[0] && nom === HEADER[1] && explain === HEADER[2]) continue;
    entries.push({
      vi: cleanText(vi),
      nom: splitList(nom).map((/** @type {string} */ value) => cleanText(value)),
      explain: splitList(explain).map((/** @type {string} */ value) => cleanText(value)),
    });
  }
  return entries;
}

// Plain codepoint comparison, not `localeCompare` -- `localeCompare()` with no explicit locale
// resolves against the runtime's default locale and ICU data, which differ across Node builds
// and machines (observed: the same input sorted differently on two ordinary `node -e` runs on
// this same machine). A shard's sort order only needs to be *some* fixed order stable enough
// that one insertion is a one-line diff (design.md Decision 4); it was never meant to be
// linguistically correct Vietnamese alphabetical order, so there is nothing to lose by pinning
// it to something that can never depend on the environment.
/** @param {{vi: string}} a @param {{vi: string}} b */
function compareNormalized(a, b) {
  const left = normalizeTerm(a.vi);
  const right = normalizeTerm(b.vi);
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

/** @param {{vi: string, nom?: string[], explain?: string[]}[]} entries */
function serializeShardCsv(entries) {
  const sorted = [...entries].sort(compareNormalized);
  const lines = [serializeRow(HEADER)];
  for (const entry of sorted) {
    assertNoListSeparator(entry.nom, 'nom', entry.vi);
    assertNoListSeparator(entry.explain, 'explain', entry.vi);
    lines.push(serializeRow([entry.vi, joinList(entry.nom), joinList(entry.explain)]));
  }
  return `${lines.join('\n')}\n`;
}

// HEADER and LIST_SEPARATOR stay private: the schema's other implementation is book-translator's
// Python reader (scripts/reader/nom_sources.py), which keeps its own copy.
module.exports = {
  parseShardCsv,
  serializeShardCsv,
};
