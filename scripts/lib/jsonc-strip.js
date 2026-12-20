'use strict';

// Strips `//` and `/* */` comments (and trailing commas) from a JSONC document so it can be
// handed to `JSON.parse`. A comma is dropped only outside strings, when the next thing after it
// (past whitespace and comments) closes an object or array; a string holding `, ]` keeps it. Split out of `user-nom-entries.js` when that file stopped being
// JSONC-backed (see openspec/changes/shard-user-nom-entries-csv) -- `user_nom_order.jsonc` is
// still a single hand-maintained JSONC file and is this function's only remaining caller.
/** @param {string} source */
function stripJsonComments(source) {
  let result = '';
  let inString = false;
  let quote = '';
  let escaped = false;
  // Where the last comma outside a string sits in `result`, until something other than
  // whitespace or a comment follows it.
  let pendingComma = -1;

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1];

    if (inString) {
      result += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        inString = false;
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      pendingComma = -1;
      inString = true;
      quote = ch;
      result += ch;
      continue;
    }

    if (ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') {
        i++;
      }
      result += '\n';
      continue;
    }

    if (ch === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') {
          result += '\n';
        }
        i++;
      }
      i++;
      continue;
    }

    if (!/\s/.test(ch)) {
      if ((ch === '}' || ch === ']') && pendingComma >= 0) {
        result = result.slice(0, pendingComma) + result.slice(pendingComma + 1);
      }
      pendingComma = ch === ',' ? result.length : -1;
    }
    result += ch;
  }

  return result;
}

module.exports = { stripJsonComments };
