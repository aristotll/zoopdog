'use strict';

// The one CSV parser of the build scripts (RFC 4180): the user Nom entry shards
// (./nom-entries-csv.js) and book-translator's loanword list (build-cjk-ruby-userscript.js) both
// read through it. Handles quoted fields, doubled `""` escapes, and commas/newlines inside quotes
// -- a plain `line.split(',')` breaks on any of those, which the shards' `explain` column already
// exercises (e.g. "manager, manage, administer"). Malformed quoting fails with its line and column
// instead of being read as some other value.

/**
 * Parses one full CSV document into rows of raw string fields.
 * @param {string} text
 * @param {{columns?: number}} [options] with `columns`, every row but a blank line must have
 *   exactly that many fields
 * @returns {string[][]}
 */
function parseCsv(text, options = {}) {
  const columns = options.columns;
  /** @type {string[][]} */
  const rows = [];
  /** @type {string[]} */
  let row = [];
  let field = '';
  let inQuotes = false;
  let closedQuote = false;
  let i = 0;
  const fail = (/** @type {string} */ message) => {
    const before = text.slice(0, i);
    const lines = before.split(/\r\n|\r|\n/);
    const line = lines.length;
    const column = lines[lines.length - 1].length + 1;
    throw new Error(`${message} at line ${line}, column ${column}`);
  };
  const push = () => {
    row.push(field);
    field = '';
    closedQuote = false;
  };
  const endRow = () => {
    push();
    if (columns !== undefined && !(row.length === 1 && row[0] === '') && row.length !== columns) {
      fail(`Expected ${columns} CSV columns, found ${row.length}`);
    }
    rows.push(row);
    row = [];
  };
  while (i < text.length) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        closedQuote = true;
        i++;
        continue;
      }
      field += char;
      i++;
      continue;
    }
    if (char === '"') {
      if (field !== '' || closedQuote) fail('Unexpected quote');
      inQuotes = true;
      i++;
      continue;
    }
    if (char === ',') {
      push();
      i++;
      continue;
    }
    if (char === '\r' && text[i + 1] === '\n') {
      endRow();
      i += 2;
      continue;
    }
    if (char === '\n' || char === '\r') {
      endRow();
      i++;
      continue;
    }
    if (closedQuote) fail('Unexpected character after closing quote');
    field += char;
    i++;
  }
  if (inQuotes) fail('Unclosed quote');
  if (field !== '' || row.length || closedQuote) {
    endRow();
  }
  return rows;
}

module.exports = { parseCsv };
