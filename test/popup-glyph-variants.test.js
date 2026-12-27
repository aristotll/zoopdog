'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { buildDictionary } = require('../scripts/build-popupdict-userscript');

/** @param {string[]} defs */
const tokensOf = (defs) => {
  const { dictionary } = buildDictionary([{ vn: 'phú hộ', en: defs.map((def) => ({ def, pos: '' })) }]);
  const text = dictionary['phú hộ'][0][1].map((sense) => sense[0]).join(' ');
  return [...new Set(text.match(/[^\s()]+/g))];
};

test('a Japanese shape of a listed character is not repeated', () => {
  assert.deepStrictEqual(tokensOf(['富戶 (富户)', '富戸']), ['富戶', '富户']);
  assert.deepStrictEqual(tokensOf(['富戸', '富戶 (富户)']), ['富戶', '富户']);
});

test('a word known only in that shape keeps it', () => {
  assert.deepStrictEqual(tokensOf(['富戸']), ['富戸']);
});
