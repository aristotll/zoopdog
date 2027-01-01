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
  'scripts/userscript/popup-page-tones.js',
  'scripts/userscript/popup-page-sentence.js',
  'scripts/userscript/popup-page-notebook.js',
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
    'zooToneOf, zooToneShape, zooSentenceAt, zooSentenceWords, zooShowSentence, zooHideSentence, zooStartPageWords, zooBindPageWords, zooKeepPageNote, zooShortMeaning, zooInTwoLines, zooClearPageNotes';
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

test('the six choices stand in the popup, are saved by the script manager and can be taken back', () => {
  const { window, document, stored, zoo } = page(
    '<div id="zoopdog-userscript-popup"><div class="zd-popup-appearance"></div></div>'
  );
  zoo.zooStartPageWords();
  zoo.zooBindPageWords(document.querySelector('.zd-popup-appearance'));
  const labels = Array.from(document.querySelectorAll('.zd-page-words-choice'));
  assert.deepEqual(
    labels.map((label) => label.firstChild.data),
    ['Page readings', 'Reading placement', 'Borrowed words', 'Page notes', 'Tone line', 'Sentence strip']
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
    { zdReadings: 'three', zdSentence: 'off', zdTones: 'off', zdPlacement: 'inline', zdBorrowed: 'on', zdNotes: 'side' }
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
    assert.match(
      rule.trim(),
      /^(?:@media |zd-note|#zoopdog-userscript-(?:sentence|notebook)|::highlight\(zoopdog-notebook-jump\)|:root(?::root)?:has\(> #zoopdog-userscript-page-words\[)/
    );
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

// ----- Tone line, Sentence strip and the mixed script (docs/2027-01-01-innovative-styles.md) ------------------------

test('a tone is read off the spelling or the Jyutping, and only where there is one', () => {
  const { window, zoo } = page('');
  const of = (...syllables) => syllables.map((one) => zoo.zooToneOf(one));
  assert.deepEqual(of('ma', 'mà', 'má', 'mả', 'mã', 'mạ', 'đẹp', 'sách', 'nhanh', 'Ở'), [
    ...['33', '21', '35', '313', '325', '21', '21!', '35!', '33', '313'],
  ]);
  assert.deepEqual(of('si1', 'si2', 'sik6', 'ng5'), ['55', '25', '22!', '23']);
  assert.deepEqual(of('jazz', 'window', '2027', 'にほん', '', 'mp3x'), ['', '', '', '', '', '']);
  assert.equal(zoo.zooToneShape('jazz'), '');
  // Two syllables, each over its own letters: học 3 of 7, sinh 4 of 7, and no height between them.
  const shape = zoo.zooToneShape('học sinh');
  const points = shape.slice(8, -1).split(', ').map((point) => point.split(' ').map(parseFloat)); // prettier-ignore
  const there = points.slice(0, points.length / 2);
  assert.deepEqual(there.map(([x]) => x), [3.4, 3.4, 21.4, 21.4, 47.4, 47.4, 95.4, 95.4]); // prettier-ignore
  assert.ok(there[1][1] < there[2][1], 'học falls');
  points.forEach(([x, y]) => assert.ok(x >= 0 && x <= 100 && y >= 0 && y <= 100));
  window.close();
});

test('the tone line is drawn on our rubies, follows new ones, and leaves nothing behind', async () => {
  const cjk =
    '<ruby class="zd-cjk-ruby"><ruby>日本<rt>jat6 bun2</rt></ruby><rt>にほん</rt></ruby><ruby>漢<rt>hon3</rt></ruby>';
  const body = `<p id="text">${ruby('mưa', '𩄎', 'style="color: red;"')} ${cjk}</p>`;
  const { window, document, zoo, stored } = page(body, { 'zd.page-tones': 'on' });
  const before = document.getElementById('text').innerHTML;
  zoo.zooStartPageWords();
  const drawn = () =>
    Array.from(document.querySelectorAll('[data-zd-tone-of]'), (one) => one.getAttribute('data-zd-tone-of'));
  assert.deepEqual(drawn(), ['mưa', 'jat6 bun2'], "the page's own ruby gets none");
  assert.match(document.querySelector('[data-zd-tone-of]').getAttribute('style'), /color: red;.*--zd-tones: polygon\(/);
  document.getElementById('text').insertAdjacentHTML('beforeend', ruby('gió', '𩙍'));
  await tick(300);
  assert.deepEqual(drawn(), ['mưa', 'jat6 bun2', 'gió']);
  document.getElementById('text').lastElementChild.remove();
  document.body.insertAdjacentHTML(
    'beforeend',
    '<div id="zoopdog-userscript-popup"><div class="zd-popup-appearance"></div></div>'
  );
  zoo.zooBindPageWords(document.querySelector('.zd-popup-appearance'));
  const select = document.querySelectorAll('.zd-page-words-choice select')[4];
  select.value = 'off';
  select.dispatchEvent(new window.Event('change'));
  assert.equal(stored['zd.page-tones'], 'off');
  assert.equal(document.getElementById('text').innerHTML.replace(/style="[^"]*"/, 'style="color: red;"'), before);
  window.close();
});

const DICTIONARY = {
  'hôm nay': [
    ['hôm nay'],
    [
      ['𣋚𠉞', ''],
      ['today (this day)', 'noun'],
    ],
  ],
  trời: [
    ['trời'],
    [
      ['𡗶', ''],
      ['sky; heaven', 'noun'],
    ],
  ],
  mưa: [
    ['mưa'],
    [
      ['𩄎', ''],
      ['to rain', 'verb'],
    ],
  ],
  'rất to': [['rất to'], [['very big', '']]],
};
const look = (context, done) => {
  const words = context.toLowerCase().split(/\s+/);
  for (let count = Math.min(4, words.length); count; count--) {
    const entry = DICTIONARY[words.slice(0, count).join(' ')];
    if (entry) return done({ wordCount: count, results: [entry] });
  }
  return done(null);
};

test('the sentence around a word: without readings, to the full stop, not over a number or another block', () => {
  const { window, document, zoo } = page(
    `<ul><li>Một dòng khác</li><li>Giá 3.5 đồng. ${ruby('Hôm nay', '𣋚𠉞')} trời <b>mưa</b>, rất to! Mai thì nắng.</li></ul><p>今天下雨。我没带伞。</p>`
  );
  const at = (node, begin) => ({ ...zoo.zooSentenceAt(node, begin) });
  assert.deepEqual(at(document.querySelector('b').firstChild, 0), { text: 'Hôm nay trời mưa, rất to!', at: 13 });
  assert.deepEqual(at(document.querySelector('ruby').firstChild, 4), { text: 'Hôm nay trời mưa, rất to!', at: 4 });
  assert.deepEqual(at(document.querySelectorAll('li')[1].firstChild, 4), { text: 'Giá 3.5 đồng.', at: 4 });
  assert.deepEqual(at(document.querySelectorAll('li')[0].firstChild, 0), { text: 'Một dòng khác', at: 0 });
  assert.deepEqual(at(document.querySelector('p').firstChild, 6), { text: '我没带伞。', at: 1 });
  window.close();
});

test('the strip: every word with its characters and meaning, the pointed one lit, until it is closed', () => {
  const html = '<p>Hôm nay trời mưa, rất to xyz! Trời mưa.</p>';
  const { window, document, zoo } = page(html, { 'zd.page-sentence': 'on' });
  zoo.zooStartPageWords();
  const node = document.querySelector('p').firstChild;
  let asked = 0;
  const show = (begin) =>
    zoo.zooShowSentence(node, begin, (context, done) => {
      asked++;
      look(context, done);
    });
  const strip = () => document.getElementById('zoopdog-userscript-sentence');
  const rows = () =>
    Array.from(strip().querySelectorAll('li'), (li) => Array.from(li.children, (part) => part.textContent).join('|'));
  const lit = () => strip().querySelector('[data-zd-here] b').textContent;
  show(13);
  assert.deepEqual(rows(), ['Hôm nay|𣋚𠉞|today', 'trời|𡗶|sky', 'mưa|𩄎|to rain', 'rất to||very big', 'xyz||']);
  assert.equal(lit(), 'mưa');
  const before = asked;
  show(4);
  assert.equal(lit(), 'Hôm nay');
  assert.equal(asked, before, 'the same sentence is not looked up again');
  show(30);
  assert.deepEqual(rows(), ['Trời|𡗶|sky', 'mưa|𩄎|to rain']);
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(strip(), null);
  show(30);
  strip().querySelector('button').click();
  assert.equal(strip(), null);
  assert.equal(document.querySelector('p').outerHTML, html);
  window.close();
});

test('the strip: a slow answer for a sentence left behind is dropped, and off means no lookup at all', () => {
  const { window, document, zoo, stored } = page('<p>Trời mưa. Hôm nay trời mưa.</p>', { 'zd.page-sentence': 'on' });
  zoo.zooStartPageWords();
  const node = document.querySelector('p').firstChild;
  const waiting = [];
  zoo.zooShowSentence(node, 0, (context, done) => {
    waiting.push(() => look(context, done));
  });
  zoo.zooShowSentence(node, 10, look);
  waiting.forEach((answer) => answer());
  const words = () => document.querySelectorAll('#zoopdog-userscript-sentence li').length;
  assert.equal(words(), 3);
  assert.equal(stored['zd.page-sentence'], 'on');
  window.close();
  const other = page('<p>Trời mưa.</p>');
  other.zoo.zooStartPageWords();
  other.zoo.zooShowSentence(other.document.querySelector('p').firstChild, 0, () => assert.fail('asked'));
  other.window.close();
});

test('page notebook folio, spelling register and recall retain only real chosen occurrences', () => {
  const { window, document, zoo, stored } = page(
    '<main><p id=early>mưa rồi.</p><p id=late>mưa to; <b>mua</b> sách.</p>' +
      '<a>mưa</a><p hidden>mưa</p></main>' +
      '<div id=zoopdog-userscript-popup><div class=zd-popup-appearance></div></div>'
  );
  const main = document.querySelector('main');
  const original = main.innerHTML;
  zoo.zooStartPageWords();
  zoo.zooBindPageWords(document.querySelector('.zd-popup-appearance'));
  const select = document.querySelectorAll('.zd-page-words-choice select')[3];
  const choose = (mode) => {
    select.value = mode;
    select.dispatchEvent(new window.Event('change'));
  };
  const notebook = () => document.getElementById('zoopdog-userscript-notebook');
  const button = (text) => Array.from(notebook().querySelectorAll('button')).find((el) => el.textContent === text);
  choose('folio');
  assert.equal(notebook(), null, 'no launcher until a result is explicitly collected');
  const late = document.getElementById('late').firstChild;
  const early = document.getElementById('early').firstChild;
  const buy = main.querySelector('b').firstChild;
  zoo.zooKeepPageNote(late, 0, 1, true, RAIN);
  zoo.zooKeepPageNote(early, 0, 1, true, RAIN);
  zoo.zooKeepPageNote(late, 0, 1, true, RAIN);
  zoo.zooKeepPageNote(buy, 0, 1, true, [[['mua'], [['to buy', 'verb']]]]);
  zoo.zooKeepPageNote(main.querySelector('a').firstChild, 0, 1, true, RAIN);
  zoo.zooKeepPageNote(main.querySelector('[hidden]').firstChild, 0, 1, true, RAIN);
  assert.equal(main.innerHTML, original, 'no host source nodes changed');
  button('Page folio · 3').click();
  assert.deepEqual(
    Array.from(notebook().querySelectorAll('li strong'), (el) => el.textContent),
    ['mưa', 'mưa', 'mua']
  );
  choose('register');
  assert.equal(stored['zd.page-notes'], 'register');
  const headings = () => Array.from(notebook().querySelectorAll('h4'), (el) => el.textContent);
  assert.deepEqual(headings(), ['mua1 saved place', 'mưa2 saved places']);
  const filter = notebook().querySelector('input');
  filter.value = 'mu\u031ba';
  filter.dispatchEvent(new window.Event('input'));
  assert.deepEqual(headings(), ['mưa2 saved places']);
  filter.value = 'mua';
  filter.dispatchEvent(new window.Event('input'));
  assert.deepEqual(headings(), ['mua1 saved place']);
  choose('recall');
  assert.equal(notebook().querySelector('.zd-notebook-recall strong').textContent, 'mưa');
  assert.equal(notebook().querySelector('.zd-notebook-recall p').textContent, 'Meaning hidden');
  button('Reveal meaning').click();
  assert.equal(notebook().querySelector('.zd-notebook-recall p').textContent, 'to rain');
  button('Next').click();
  assert.equal(notebook().querySelector('.zd-notebook-recall p').textContent, 'Meaning hidden');
  // A live rewrite must not make "Return to source" jump to an unrelated equal spelling.
  early.data = 'nắng.';
  button('Return to source').click();
  assert.ok(button('Source changed').disabled);
  button('Remove').click();
  choose('folio');
  assert.equal(notebook().querySelectorAll('li').length, 2);
  notebook().dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(button('Page folio · 2'));
  choose('off');
  assert.equal(notebook(), null);
  choose('recall');
  assert.equal(notebook(), null, 'classic/off cleared session contents');
  window.close();
});

test('page notebook bounds collection without silently dropping an earlier note', () => {
  const { window, document, zoo } = page(
    '<main>' + Array.from({ length: 50 }, () => '<p>mưa</p>').join('') + '</main>',
    { 'zd.page-notes': 'folio' }
  );
  zoo.zooStartPageWords();
  document.querySelectorAll('p').forEach((p) => zoo.zooKeepPageNote(p.firstChild, 0, 1, true, RAIN));
  const root = document.getElementById('zoopdog-userscript-notebook');
  assert.equal(root.querySelector('button').textContent, 'Page folio · 48');
  root.querySelector('button').click();
  assert.match(root.querySelector('[data-notebook-status]').textContent, /Full; remove one/);
  assert.equal(root.querySelectorAll('li').length, 48);
  window.close();
});
