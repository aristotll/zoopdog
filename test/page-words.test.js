'use strict';

// Page readings, Borrowed words and Page notes (docs/page-words.md): the popup userscript's part, in jsdom, and the
// marks the nom-ruby script puts on its rubies.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const { zdCreateBorrowedWords, zdSoundKey } = require('../zd-extension/js/zd-borrowed.js');
const nomBuilder = require('../scripts/build-nom-userscript');

const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const FRAGMENTS = [
  'zd-extension/js/zd-words.js',
  'zd-extension/js/zd-looks.js',
  'scripts/userscript/popup-render.js',
  'scripts/userscript/popup-mobile.js',
  'scripts/userscript/popup-page-words.js',
];
const CSS = read('scripts/userscript/popup-page-words.css');
const ruby = (word, reading, extra = '') =>
  `<ruby class="zoopdog-nom-ruby" title="Chu Nom: ${reading}" ${extra}>${word}<rt class="zoopdog-nom-rt">${reading}</rt></ruby>`;
const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function page(body, stored = {}) {
  const { window } = new JSDOM(`<html><head><style>${CSS}</style></head><body>${body}</body></html>`, {
    url: 'https://example.test/',
    runScripts: 'outside-only',
  });
  window.GM_getValue = (key, fallback) => (key in stored ? stored[key] : fallback);
  window.GM_setValue = (key, value) => (stored[key] = value);
  window.Range.prototype.getClientRects = () => [{ left: 10, right: 50, top: 0, bottom: 20, height: 20 }];
  const names =
    'zooStartPageWords, zooBindPageWords, zooKeepPageNote, zooShortMeaning, zooInTwoLines, zooClearPageNotes';
  window.eval(
    `(() => { var ZOO_SETTINGS = {}, zooLocal = null;\n${FRAGMENTS.map(read).join('\n')}\nwindow.zoo = { ${names} }; })()`
  );
  return { window, document: window.document, stored, zoo: window.zoo };
}

const RAIN = [[['mưa'], [['𩄎', ''], ['to rain; rain (water)', 'verb']]]]; // prettier-ignore

test('nothing on the page changes until a choice is made', async () => {
  const { window, document, zoo } = page(`<p>${ruby('học sinh', '學生')} ${ruby('học sinh', '學生')}</p>`);
  const before = document.body.innerHTML;
  zoo.zooStartPageWords();
  await tick(250);
  assert.equal(document.body.innerHTML, before);
  document.querySelectorAll('rt').forEach((rt) => assert.notEqual(window.getComputedStyle(rt).display, 'none'));
  window.close();
});

test('a reading leaves after its first time, or after three, counted down the page', async () => {
  const words = Array.from({ length: 5 }, () => ruby('học sinh', '學生')).join(' ');
  const { window, document, zoo } = page(`<p id="late"></p><p>${words} ${ruby('Học sinh', '學生')}</p>`, {
    'zd.page-readings': 'first',
  });
  zoo.zooStartPageWords();
  const marks = () => Array.from(document.querySelectorAll('ruby'), (item) => item.getAttribute('data-zd-met'));
  assert.deepEqual(marks(), [null, '1', '2', '3', '3', '3']);
  // The same word added above: that one is the first now, and the old first one leaves.
  document.getElementById('late').innerHTML = ruby('học sinh', '學生') + ruby('học sinh', '學牲');
  await tick(300);
  assert.deepEqual(marks(), [null, null, '1', '2', '3', '3', '3', '3']);
  window.close();
});

test('the four choices stand in the popup, are saved by the script manager and can be taken back', () => {
  const { window, document, stored, zoo } = page(
    '<div id="zoopdog-userscript-popup"><div class="zd-popup-appearance"></div></div>'
  );
  zoo.zooStartPageWords();
  zoo.zooBindPageWords(document.querySelector('.zd-popup-appearance'));
  const labels = Array.from(document.querySelectorAll('.zd-page-words-choice'));
  assert.deepEqual(
    labels.map((label) => label.firstChild.data),
    ['Page readings', 'Reading placement', 'Borrowed words', 'Page notes']
  );
  assert.equal(document.getElementById('zoopdog-userscript-page-words'), null, 'no marker before a choice');
  const choose = (index, value) => {
    const select = labels[index].querySelector('select');
    select.value = value;
    select.dispatchEvent(new window.Event('change'));
  };
  choose(0, 'three');
  choose(1, 'inline');
  choose(2, 'on');
  choose(3, 'side');
  const marker = document.getElementById('zoopdog-userscript-page-words');
  assert.deepEqual(
    { ...marker.dataset },
    { zdReadings: 'three', zdPlacement: 'inline', zdBorrowed: 'on', zdNotes: 'side' }
  );
  assert.deepEqual(stored, {
    'zd.page-readings': 'three',
    'zd.page-reading-placement': 'inline',
    'zd.page-borrowed': 'on',
    'zd.page-notes': 'side',
  });
  choose(0, 'always');
  assert.equal(marker.dataset.zdReadings, 'always');
  assert.equal(document.documentElement.getAttributeNames().length, 0, 'the page itself is given no attribute');
  window.close();
});

test('paragraph and single-occurrence density switch immediately and track page mutations', async () => {
  const word = ruby('học sinh', '學生');
  const unique = ruby('mưa', '𩄎');
  const { window, document, zoo, stored } = page(
    '<div hidden>' +
      word +
      '</div><p>' +
      word +
      word +
      '</p><p>' +
      word +
      unique +
      '</p>' +
      '<div id="zoopdog-userscript-popup"><div class="zd-popup-appearance"></div></div>',
    { 'zd.page-readings': 'paragraph' }
  );
  zoo.zooStartPageWords();
  zoo.zooBindPageWords(document.querySelector('.zd-popup-appearance'));
  const density = document.querySelector('.zd-page-words-choice select');
  const marks = () => Array.from(document.querySelectorAll('ruby'), (item) => item.getAttribute('data-zd-met'));
  const choose = (value) => {
    density.value = value;
    density.dispatchEvent(new window.Event('change'));
  };
  assert.deepEqual(marks(), [null, null, '1', null, null]);
  choose('rare');
  assert.deepEqual(marks(), [null, '1', '1', '1', null]);
  assert.equal(stored['zd.page-readings'], 'rare');
  const first = document.querySelector('p ruby');
  // Replace a word's meaning in place, rather than adding children.
  first.firstChild.data = 'học viên';
  await tick(300);
  assert.deepEqual(marks(), [null, null, '1', '1', null]);
  document.querySelector('p').hidden = true;
  await tick(300);
  assert.deepEqual(marks(), [null, null, null, null, null]);
  choose('always');
  assert.deepEqual(marks(), [null, null, null, null, null]);
  window.close();
});

test('two visible occurrences of a word become independent when one reading changes', async () => {
  const { window, document, zoo } = page('<p>' + ruby('học', '學') + ruby('học', '學') + '</p>', {
    'zd.page-readings': 'rare',
  });
  zoo.zooStartPageWords();
  const marks = () => Array.from(document.querySelectorAll('ruby'), (item) => item.getAttribute('data-zd-met'));
  assert.deepEqual(marks(), ['1', '1']);
  document.querySelector('ruby rt').firstChild.data = '斅';
  await tick(300);
  assert.deepEqual(marks(), [null, null]);
  window.close();
});

test('a short meaning is the first plain one, cut at its first comma, in two lines of like length', () => {
  const { window, zoo } = page('');
  assert.equal(zoo.zooShortMeaning(RAIN), 'to rain');
  assert.equal(zoo.zooShortMeaning([[['x'], [['(old) borrowed, lent', 'adj']]]]), 'borrowed');
  assert.equal(
    Array.from(zoo.zooShortMeaning([[['x'], [['a very long meaning that nobody can put into one note', '']]]])).length,
    28
  );
  assert.equal(zoo.zooShortMeaning([[['x'], [['沒', '']]]]), '沒');
  assert.equal(zoo.zooShortMeaning([[['x'], []]]), '');
  assert.equal(zoo.zooInTwoLines('to be surprised'), 'to be\nsurprised');
  assert.equal(zoo.zooInTwoLines('rain'), 'rain');
  window.close();
});

test('a note never changes the text of the page, and leaves without a trace', () => {
  const { window, document, zoo } = page('<p id="p">Một hôm trời mưa, chỉ có mưa thôi.</p>', {
    'zd.page-notes': 'under',
  });
  zoo.zooStartPageWords();
  const p = document.getElementById('p');
  const text = p.textContent;
  zoo.zooKeepPageNote(p.firstChild, text.indexOf('mưa'), 1, true, RAIN);
  const second = p.lastChild;
  zoo.zooKeepPageNote(second, second.data.indexOf('mưa'), 1, true, RAIN);
  const notes = () => Array.from(p.querySelectorAll('zd-note'));
  assert.equal(notes().length, 2);
  assert.equal(p.textContent, text);
  assert.equal(notes()[0].getAttribute('data-zd-note'), 'to\nrain');
  // Asked again for the same word: still one note.
  zoo.zooKeepPageNote(p.firstChild, text.indexOf('mưa'), 1, true, RAIN);
  assert.equal(notes().length, 2);
  // The first goes with a tap; the second still knows its place.
  notes()[0].dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.equal(notes().length, 1);
  assert.equal(p.textContent, text);
  zoo.zooClearPageNotes();
  assert.equal(p.childNodes.length, 1);
  assert.equal(p.textContent, text);
  window.close();
});

test('a word with a reading keeps its ruby whole and has the note behind it', () => {
  const { window, document, zoo } = page(`<p id="p">trời ${ruby('mưa', '𩄎')}, chỉ</p>`, { 'zd.page-notes': 'side' });
  zoo.zooStartPageWords();
  const word = document.querySelector('ruby');
  zoo.zooKeepPageNote(word.firstChild, 0, 1, true, RAIN);
  assert.equal(word.nextSibling.localName, 'zd-note');
  assert.equal(document.getElementById('p').childNodes.length, 4);
  window.close();
});

test('links, buttons and code get no note', () => {
  const { window, document, zoo } = page('<a href="#">mưa</a><code>mưa</code><button>mưa</button>', {
    'zd.page-notes': 'under',
  });
  zoo.zooStartPageWords();
  for (const name of ['a', 'code', 'button'])
    zoo.zooKeepPageNote(document.querySelector(name).firstChild, 0, 1, true, RAIN);
  assert.equal(document.querySelectorAll('zd-note').length, 0);
  window.close();
});

test('a page that writes its text again never shows a part of it twice', async () => {
  const { window, document, zoo } = page('<p id="p">trời mưa to</p>', { 'zd.page-notes': 'under' });
  zoo.zooStartPageWords();
  const p = document.getElementById('p');
  const own = p.firstChild;
  zoo.zooKeepPageNote(own, 5, 1, true, RAIN);
  own.data = 'trời nắng to';
  await tick(10);
  assert.equal(p.textContent, 'trời nắng to');
  assert.equal(p.querySelectorAll('zd-note').length, 0);
  window.close();
});

test('another script that puts a ruby into the first half loses no text', async () => {
  const { window, document, zoo } = page('<p id="p">trời mưa to</p>', { 'zd.page-notes': 'under' });
  zoo.zooStartPageWords();
  const p = document.getElementById('p');
  const own = p.firstChild;
  zoo.zooKeepPageNote(own, 5, 1, true, RAIN);
  own.data = 'trời ';
  own.insertAdjacentHTML = null;
  const holder = document.createElement('div');
  holder.innerHTML = '<ruby>mưa</ruby>';
  p.insertBefore(holder.firstChild, own.nextSibling);
  await tick(10);
  assert.equal(p.textContent, 'trời mưa to');
  window.close();
});

test('every rule hangs on the marker, so without a choice none applies', () => {
  const rules = CSS.replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}]+(?=\{)/g);
  for (const rule of rules.flatMap((list) => list.split(/,\s*(?=:root|zd-note)/)))
    assert.match(rule.trim(), /^(?:zd-note|:root(?::root)?:has\(> #zoopdog-userscript-page-words\[)/);
});

// The same words as book-translator's tests/test_reading_aids.py: both programs must mark the same ones.
const isBorrowed = zdCreateBorrowedWords(JSON.parse(read('zd-extension/db_src/han_viet_readings.json')));

test('words from Chinese are known, native words are not', () => {
  const yes =
    'từ điển 詞典|Kết quả 結果|quản lý 管理|ký hiệu 記號|khoá học 課學|khóa học 課學|sản phẩm 產品|lợi ích 利益|thông tin 通信|học 學';
  const no = 'và 吧|có 固|được 得|với 貝|cho 朱|này 尼|đã 㐌|người 𠊛|để 抵|lại 吏|qua 戈|bên trái 邊債|từ điển 詞';
  const split = (list) =>
    list.split('|').map((row) => [row.slice(0, row.lastIndexOf(' ')), row.slice(row.lastIndexOf(' ') + 1)]);
  for (const [word, chars] of split(yes)) assert.equal(isBorrowed(word, chars), true, word);
  for (const [word, chars] of split(no)) assert.equal(isBorrowed(word, chars), false, word);
  assert.equal(isBorrowed('', ''), false);
  assert.equal(zdSoundKey('khóa'), zdSoundKey('khoá'));
});

test('the nom-ruby script marks the ruby of a borrowed word and nothing else', async () => {
  const map = { 'từ điển': '詞典', và: '吧 / 啝', người: '𠊛' };
  const script = nomBuilder.buildUserscript(map, {}, nomBuilder.VARIANTS[0]);
  const { window } = new JSDOM(`<p>từ điển và người đọc</p><script>${script}</script>`, {
    url: 'https://example.test/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
  });
  await tick(700);
  const marked = Array.from(window.document.querySelectorAll('ruby'), (item) => [
    item.firstChild.data,
    item.hasAttribute('data-zd-borrowed'),
  ]);
  assert.deepEqual(marked, [['từ điển', true], ['và', false], ['người', false]]); // prettier-ignore
  window.close();
});
