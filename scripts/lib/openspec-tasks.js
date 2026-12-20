'use strict';

// Reads an OpenSpec change's tasks.md: its checkbox rows, and the `(deferred: ...)` /
// `(resolved: ...)` / `(operator-only)` markers in a task's text. scripts/check-openspec-lifecycle.js
// gates archiving and builds the operator queue from these.

const fs = require('node:fs');
const path = require('node:path');
const { isFile } = require('./fsutil');

// Indentation and list marker are both free: a sub-task a reader can see must be a task the
// completeness gate can see, or a checked parent silently archives its unchecked children.
const CHECKBOX_RE = /^([ \t]*)([-*]) \[([ xX])\][ \t]+(.+)$/gm;

// A task only an operator can finish carries this tag, written by the task's author. Inferring
// it from prose makes the false-negative rate a function of vocabulary.
const OPERATOR_ONLY_RE = /\(operator-only\)/i;

/** One checkbox line of a tasks.md. @typedef {{indent: number, checked: boolean, text: string, line: number}} TaskRow */

/** @param {string} text @returns {TaskRow[]} */
function parseTaskRows(text) {
  const rows = [];
  for (const match of text.matchAll(CHECKBOX_RE)) {
    rows.push({
      indent: match[1].length,
      checked: match[3].toLowerCase() === 'x',
      text: match[4].trim(),
      line: text.slice(0, match.index).split('\n').length,
    });
  }
  return rows;
}

// A marker inside an inline code span documents the syntax; it does not record a deferral.
// Masking preserves length, so offsets found in the mask still index the original text.
/** @param {string} text */
function maskCodeSpans(text) {
  return text.replace(/`[^`]*`/g, (span) => ' '.repeat(span.length));
}

// Walks from `(<name>:` to the parenthesis that closes it. A regex cannot do this: a greedy
// one runs to the last `)` on the line and eats the text after the marker, and a `[^)]+` one
// stops at the first `(` inside the reason and truncates it mid-phrase. `scan` is what the
// marker is located in; the returned strings are always sliced from `text`.
/** @param {string} text @param {string} name @param {string} [scan] */
function parseMarker(text, name, scan = maskCodeSpans(text)) {
  const opener = new RegExp(`\\(${name}:`, 'i');
  const found = opener.exec(scan);
  if (!found) {
    return null;
  }
  const start = found.index;
  let depth = 0;
  let end = -1;
  for (let index = start; index < scan.length; index += 1) {
    if (scan[index] === '(') {
      depth += 1;
    } else if (scan[index] === ')') {
      depth -= 1;
      if (depth === 0) {
        end = index;
        break;
      }
    }
  }
  if (end === -1) {
    return null;
  }
  const rest = `${text.slice(0, start)} ${text.slice(end + 1)}`;
  return {
    reason: text.slice(start + found[0].length, end).trim(),
    rest: rest
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^[-—\s]+|[-—\s]+$/g, ''),
  };
}

/** @param {string} text */
function isOperatorOnly(text) {
  return OPERATOR_ONLY_RE.test(text);
}

/** @param {string} changeDir @returns {TaskRow[] | null} null when the change has no tasks.md */
function readTaskRows(changeDir) {
  const tasksPath = path.join(changeDir, 'tasks.md');
  if (!isFile(tasksPath)) {
    return null;
  }
  return parseTaskRows(fs.readFileSync(tasksPath, 'utf8'));
}

module.exports = { parseTaskRows, maskCodeSpans, parseMarker, isOperatorOnly, readTaskRows };
