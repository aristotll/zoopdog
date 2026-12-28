'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readMisspellings, forEachAlias } = require('../scripts/lib/vi-misspellings');
const { toneSpellings } = require('../scripts/lib/text');
const { buildDictionary, addMisspellings } = require('../scripts/build-popupdict-userscript');

test('both tone placements of a phrase are spelled out', () => {
  assert.deepEqual(toneSpellings('trung thủy').sort(), ['trung thuỷ', 'trung thủy'].sort());
  assert.deepEqual(toneSpellings('chăm sóc'), ['chăm sóc']);
});

test('the list is two words or more, never maps a phrase to itself and names no wrong form twice', () => {
  const rows = readMisspellings();
  assert.ok(rows.length > 50);
  for (const { wrong, right } of rows) {
    assert.ok(wrong.includes(' ') && right && wrong !== right, wrong);
  }
  const all = rows.flatMap((row) => toneSpellings(row.wrong));
  assert.equal(new Set(all).size, all.length);
});

test('the Sino-Vietnamese forms with trung (中) are the correct ones', () => {
  const right = new Map(readMisspellings().map((row) => [row.wrong, row.right]));
  assert.equal(right.get('vô hình chung'), 'vô hình trung');
  assert.equal(right.get('tựu chung'), 'tựu trung');
  assert.ok(!right.has('vô hình trung'));
});

test('an alias is made only when the correct form is known', () => {
  /** @type {string[]} */
  const made = [];
  forEachAlias(
    [
      { wrong: 'trung thủy', right: 'chung thủy' },
      { wrong: 'a b', right: 'c d' },
    ],
    (key) => key === 'chung thuỷ',
    (wrong, rightKey) => made.push(`${wrong}>${rightKey}`)
  );
  assert.deepEqual(made.sort(), ['trung thuỷ>chung thuỷ', 'trung thủy>chung thuỷ']);
});

test('the popup shows the correct headword, says so, and leaves a wrong form with its own Nom alone', () => {
  const sense = (def) => ({ def, pos: '' });
  const { dictionary } = buildDictionary([
    { vn: 'chung thủy', en: [sense('終始'), sense('faithful')] },
    { vn: 'sáp nhập', en: [sense('插入')] },
    { vn: 'sát nhập', en: [sense('擦入')] },
    { vn: 'chẩn đoán', en: [sense('診斷')] },
    { vn: 'chuẩn đoán', en: [sense('diagnosis')] },
  ]);
  addMisspellings(dictionary, [
    { wrong: 'trung thủy', right: 'chung thủy' },
    { wrong: 'sát nhập', right: 'sáp nhập' },
    { wrong: 'chuẩn đoán', right: 'chẩn đoán' },
  ]);
  const [headwords, senses] = dictionary['trung thủy'][0];
  assert.deepEqual(headwords, ['chung thủy']);
  assert.deepEqual(
    senses.map((s) => s[0]),
    ['終始', 'faithful', 'common misspelling of “chung thủy”']
  );
  assert.equal(dictionary['sát nhập'][0][1][0][0], '擦入');
  assert.deepEqual(dictionary['chuẩn đoán'][0][1].map((s) => s[0]).slice(-1), ['diagnosis']);
  assert.equal(dictionary['chuẩn đoán'][0][1][0][0], '診斷');
});
