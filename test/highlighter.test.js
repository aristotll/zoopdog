'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const words = require('../zd-extension/js/zd-words');
const { textNode, elementNode, linkChildren, rubyWord, rubyPageStyle } = require('./support/ruby-dom');

// highlighter.js expects zdWordSpans and `Range` as
// ambient globals -- exactly what a browser sees once the page has loaded zd-words.js first
// (see popupdict.pug). Wiring the real functions in here, rather than re-implementing fakes
// for them, is what keeps this test honest about what the shipped class actually calls.
global.zdWordSpans = words.zdWordSpans;
global.window = { innerWidth: 800, innerHeight: 600 };

// A fake Range that records the (node, offset) pair `Highlighter.on` asked for and reports back
// whatever client rect the test registered for that node -- enough of the real Range contract
// to drive the highlighting walk without a real DOM.
let rectsByNode;
class FakeRange {
  setStart(node, offset) {
    this.node = node;
    this.startOffset = offset;
  }
  setEnd(node, offset) {
    this.endOffset = offset;
  }
  getClientRects() {
    return rectsByNode.get(this.node) || [];
  }
}
global.Range = FakeRange;

function fakeCanvasContext() {
  return {
    rects: [],
    calls: [],
    rect(...args) {
      this.rects.push(args);
      this.calls.push('rect');
    },
    beginPath() {
      this.calls.push('beginPath');
    },
    setTransform() {},
    clearRect() {},
    fill() {
      this.calls.push('fill');
    },
  };
}

function fakeDocument() {
  const context = fakeCanvasContext();
  const canvas = { style: {}, getContext: () => context };
  return {
    createElement: () => canvas,
    body: { appendChild() {} },
  };
}

function withComputedStyle(styleFor, run) {
  const previous = global.getComputedStyle;
  global.getComputedStyle = (el) => ({ display: styleFor(el) });
  try {
    return run();
  } finally {
    if (previous === undefined) {
      delete global.getComputedStyle;
    } else {
      global.getComputedStyle = previous;
    }
  }
}

function newHighlighter() {
  global.document = fakeDocument();
  const { Highlighter } = require('../zd-extension/js/highlighter');
  return new Highlighter();
}

// Regression coverage for the same book-translator-reader bug test/zd-words.test.js covers at
// the context-lookup layer: "một câu" and "câu nói" are both dictionary entries, but the reader
// wraps every word in its own <ruby>, so a two-word match ("câu nói") can start in one <ruby>
// and end in the next one. Before Highlighter.on could walk across text nodes, `i` never moved
// past the end of the *first* node's data, so a match longer than one <ruby> either drew no
// highlight past that node or (depending on `howManyWords`) drew nothing recognizable at all.
test('a match spanning two <ruby> tags gets a rect from each node', () => {
  const cau = rubyWord('câu', '句');
  const noi = rubyWord('nói', '吶');
  linkChildren(elementNode('P'), [cau.ruby, textNode(' '), noi.ruby]);

  rectsByNode = new Map([
    [cau.wordText, [{ left: 0, top: 0, width: 30, height: 20 }]],
    [noi.wordText, [{ left: 34, top: 0, width: 28, height: 20 }]],
  ]);

  const highlighter = withComputedStyle(rubyPageStyle, () => newHighlighter());
  withComputedStyle(rubyPageStyle, () => {
    highlighter.on(cau.wordText, 0, 2);
  });

  assert.deepEqual(
    highlighter.highlights,
    [
      { left: 0, top: 0, width: 30, height: 20 },
      { left: 34, top: 0, width: 28, height: 20 },
    ],
    'one rect comes from the <ruby> the match started in, the other from the next <ruby>'
  );
});

test('a single-word match still highlights only its own node, unchanged from before', () => {
  const cau = rubyWord('câu');
  linkChildren(elementNode('P'), [cau.ruby]);

  rectsByNode = new Map([[cau.wordText, [{ left: 5, top: 5, width: 20, height: 10 }]]]);

  const highlighter = withComputedStyle(rubyPageStyle, () => newHighlighter());
  withComputedStyle(rubyPageStyle, () => {
    highlighter.on(cau.wordText, 0, 1);
  });

  assert.deepEqual(highlighter.highlights, [{ left: 5, top: 5, width: 20, height: 10 }]);
});

test('a match that stops mid-node never crosses into the next <ruby>', () => {
  // "câu." -- the word ends in real punctuation inside the same node, so even though a sibling
  // <ruby> follows, howManyWords 2 has nothing left to find there.
  const cau = rubyWord('câu.');
  const noi = rubyWord('nói');
  linkChildren(elementNode('P'), [cau.ruby, textNode(' '), noi.ruby]);

  rectsByNode = new Map([[cau.wordText, [{ left: 0, top: 0, width: 30, height: 20 }]]]);

  const highlighter = withComputedStyle(rubyPageStyle, () => newHighlighter());
  withComputedStyle(rubyPageStyle, () => {
    highlighter.on(cau.wordText, 0, 2);
  });

  assert.deepEqual(highlighter.highlights, [{ left: 0, top: 0, width: 30, height: 20 }]);
});

// Video-caption overlays (Eudict) put an empty text node after each word and separate words with
// &nbsp;, not an ASCII space. Either one used to end the walk right after the first word, so the
// popup found "chế độ" while the highlight covered only "chế".
test('a match still spans two words split by an empty text node and a no-break space', () => {
  const che = rubyWord('chế', '制');
  const doWord = rubyWord('độ', '度');
  linkChildren(elementNode('DIV'), [che.ruby, textNode(''), textNode(' '), doWord.ruby]);

  rectsByNode = new Map([
    [che.wordText, [{ left: 0, top: 0, width: 30, height: 20 }]],
    [doWord.wordText, [{ left: 40, top: 0, width: 28, height: 20 }]],
  ]);

  const highlighter = withComputedStyle(rubyPageStyle, () => newHighlighter());
  withComputedStyle(rubyPageStyle, () => {
    highlighter.on(che.wordText, 0, 2);
  });

  assert.deepEqual(highlighter.highlights, [
    { left: 0, top: 0, width: 30, height: 20 },
    { left: 40, top: 0, width: 28, height: 20 },
  ]);
});

// Three rects of one match: a fill per rect repainted the whole path each time, so the first rect
// came out three layers deep at alpha 0.25 and the last one layer. One path, one fill.
function threeWordMatch() {
  const mot = rubyWord('một');
  const cau = rubyWord('câu');
  const noi = rubyWord('nói');
  linkChildren(elementNode('P'), [mot.ruby, textNode(' '), cau.ruby, textNode(' '), noi.ruby]);
  rectsByNode = new Map([
    [mot.wordText, [{ left: 0, top: 0, width: 30, height: 20 }]],
    [cau.wordText, [{ left: 34, top: 0, width: 28, height: 20 }]],
    [noi.wordText, [{ left: 66, top: 0, width: 28, height: 20 }]],
  ]);
  return mot.wordText;
}

function assertOnePathOneFill(context) {
  assert.equal(context.rects.length, 3);
  assert.deepEqual(
    context.calls,
    ['beginPath', 'rect', 'rect', 'rect', 'fill'],
    'a fresh path gets every rect, then is filled once'
  );
}

test('the website highlighter fills all rects of a match once, on a fresh path', () => {
  const start = threeWordMatch();
  const highlighter = withComputedStyle(rubyPageStyle, () => newHighlighter());
  withComputedStyle(rubyPageStyle, () => highlighter.on(start, 0, 3));
  assertOnePathOneFill(highlighter.context);
});

test('the userscript highlighter fills all rects of a match once', () => {
  // A fragment of the popup userscript's IIFE, so it is run as a script with its globals supplied.
  const source = fs.readFileSync(path.join(__dirname, '../scripts/userscript/popup-highlighter.js'), 'utf8');
  const sandbox = {
    document: fakeDocument(),
    window: { innerWidth: 800, innerHeight: 600 },
    Range: FakeRange,
    zdWordSpans: words.zdWordSpans,
  };
  vm.runInNewContext(`${source}\nthis.Highlighter = Highlighter;`, sandbox);
  const start = threeWordMatch();
  const highlighter = withComputedStyle(rubyPageStyle, () => new sandbox.Highlighter());
  withComputedStyle(rubyPageStyle, () => highlighter.on(start, 0, 3));
  assertOnePathOneFill(highlighter.context);
});

test('the website highlighter resizes its one canvas instead of being rebuilt', () => {
  const highlighter = newHighlighter();
  const canvas = highlighter.canvas;
  global.window = { innerWidth: 1024, innerHeight: 700 };
  try {
    highlighter.resize();
  } finally {
    global.window = { innerWidth: 800, innerHeight: 600 };
  }
  assert.equal(highlighter.canvas, canvas);
  assert.equal(canvas.width, 1024);
  assert.equal(canvas.height, 700);

  // The demo page builds its Highlighter once: a resize used to append a new canvas every time.
  const page = fs.readFileSync(path.join(__dirname, '../js/popupdict.js'), 'utf8');
  assert.equal(page.split('new Highlighter(').length - 1, 1, 'js/popupdict.js creates one Highlighter');
  assert.match(page, /highlighter\.resize\(\)/u);
});

// The walk itself, shared by both highlighters (zd-words.js): plain {node, start, end} spans.
function spansOf(node, begin, howManyWords) {
  return withComputedStyle(rubyPageStyle, () => words.zdWordSpans(node, begin, howManyWords)).map((span) => [
    span.node.data,
    span.start,
    span.end,
  ]);
}

test('word spans cover the counted words of one node and stop at punctuation', () => {
  const sentence = textNode('một câu nói, rồi');
  linkChildren(elementNode('P'), [sentence]);
  assert.deepEqual(spansOf(sentence, 0, 2), [['một câu nói, rồi', 0, 7]]);
  assert.deepEqual(spansOf(sentence, 3, 2), [['một câu nói, rồi', 4, 11]], 'a leading space is not painted');
  assert.deepEqual(spansOf(sentence, 4, 5), [['một câu nói, rồi', 4, 11]], 'the comma ends the match early');
  assert.deepEqual(spansOf(sentence, 11, 1), [], 'nothing to paint from a punctuation mark');
});

test('word spans carry on into the next <ruby> word, one span per text node', () => {
  const start = threeWordMatch();
  assert.deepEqual(spansOf(start, 0, 2), [
    ['một', 0, 3],
    ['câu', 0, 3],
  ]);
  assert.deepEqual(spansOf(start, 0, 3), [
    ['một', 0, 3],
    ['câu', 0, 3],
    ['nói', 0, 3],
  ]);
  assert.deepEqual(spansOf(start, 1, 1), [['một', 1, 3]]);
});
