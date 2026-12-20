'use strict';

// book-translator owns memory/japanese_loanword_learned.csv and may add or reorder columns; the
// builder reads the two it needs by header name, and names the file and column when one is gone.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { readJaLoanwords } = require('../scripts/build-cjk-ruby-userscript');

function withLoanwordsCsv(t, csv) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zd-loanwords-'));
  fs.mkdirSync(path.join(root, 'memory'));
  fs.writeFileSync(path.join(root, 'memory', 'japanese_loanword_learned.csv'), csv);
  const previous = process.env.BOOK_TRANSLATOR_DIR;
  process.env.BOOK_TRANSLATOR_DIR = root;
  t.after(() => {
    if (previous === undefined) delete process.env.BOOK_TRANSLATOR_DIR;
    else process.env.BOOK_TRANSLATOR_DIR = previous;
    fs.rmSync(root, { recursive: true, force: true });
  });
}

test('loanword columns are found by header name, in any order', (t) => {
  withLoanwordsCsv(t, 'src,english,katakana\nbook-a,test,テスト\nbook-b,coffee,コーヒー\n');
  assert.deepEqual(readJaLoanwords(), { テスト: 'test', コーヒー: 'coffee' });
});

test('the usual column order and a byte-order mark still read', (t) => {
  withLoanwordsCsv(t, '﻿katakana,english,src\r\nテスト,test,book-a\r\n');
  assert.deepEqual(readJaLoanwords(), { テスト: 'test' });
});

test('a missing column fails the build and names the file and the column', (t) => {
  withLoanwordsCsv(t, 'katakana,translation\nテスト,test\n');
  assert.throws(readJaLoanwords, (error) => {
    assert.match(error.message, /japanese_loanword_learned\.csv/u);
    assert.match(error.message, /"english"/u);
    return true;
  });
});

test('a malformed quote fails the build and names the file and the place', (t) => {
  // The builder's own parser read an unbalanced quote as a field running to the next quote,
  // silently merging the rows in between into one value.
  withLoanwordsCsv(t, 'katakana,english\nテスト,"test\nコーヒー,coffee\n');
  assert.throws(readJaLoanwords, /japanese_loanword_learned\.csv: Unclosed quote/u);
});
