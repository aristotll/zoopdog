'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const { cleanPastedHtml } = require('../zd-extension/js/zd-browser-runtime');

test('pasted paragraphs become blank-line breaks and keep every paragraph', () => {
  assert.equal(cleanPastedHtml('<p>một</p><p class="x">hai</p><p>ba</p>'), 'một<br><br>hai<br><br>ba');
});

test('a paragraph boundary with attributes on one line does not swallow the rest of the line', () => {
  assert.equal(cleanPastedHtml('<p>a</p> <p style="margin:0">b <span>c</span></p>'), 'a<br><br>b c');
});

test('every pasted div starts a new line, not only the first', () => {
  assert.equal(cleanPastedHtml('đầu<div>một</div><div>hai</div><div>ba</div>'), 'đầu<br>một<br>hai<br>ba');
});

test('only font, span, p and div tags are stripped: pre, picture and others stay', () => {
  assert.equal(
    cleanPastedHtml('<pre>x</pre><picture><img src="a.png"></picture><font color="red">y</font>'),
    '<pre>x</pre><picture><img src="a.png"></picture>y'
  );
  assert.equal(cleanPastedHtml('<b>đậm</b> <span lang="vi">chữ</span>'), '<b>đậm</b> chữ');
});

test('the result is NFC-normalized and trimmed', () => {
  assert.equal(cleanPastedHtml('  vùng  '), 'vùng');
});
