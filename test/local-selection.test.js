'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('selection helper normalizes punctuation, format marks and decomposed Vietnamese', () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(require.resolve('../scripts/userscript/local-selection.js'), 'utf8'), context);
  const tools = context.createZooSelectionTools({ document: {}, scanLimit: 10 });
  assert.equal(tools.trim('  “ti\u0300nh\u200b bạn!”  '), 'tình bạn');
});

test('selection helper bounds traversal of open shadow roots', () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(require.resolve('../scripts/userscript/local-selection.js'), 'utf8'), context);
  const tools = context.createZooSelectionTools({ document: {}, scanLimit: 2 });
  const root = { nodeType: 1, children: [{ nodeType: 1, children: [], shadowRoot: { children: [] } }] };
  assert.equal(tools.collectRoots(root).length, 1);
  assert.equal(tools.composed({}, root), null);
});

test('link annotation lookup follows the caret and requires an enclosing link', () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(require.resolve('../scripts/userscript/local-selection.js'), 'utf8'), context);
  const link = {},
    ruby = { closest: (selector) => (selector === 'a[href]' ? link : null) };
  const element = { closest: (selector) => (selector === 'ruby.zoopdog-nom-ruby' ? ruby : null) };
  const tools = context.createZooSelectionTools({
    document: {},
    scanLimit: 10,
    caretFromPoint: () => ({ node: { nodeType: 3, parentElement: element } }),
  });
  assert.equal(tools.annotationInLinkAt(2, 3), ruby);
  ruby.closest = () => null;
  assert.equal(tools.annotationInLinkAt(2, 3), null);
});

test('selection helper handles reverse drags and equal-offset word selection', () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(require.resolve('../scripts/userscript/local-selection.js'), 'utf8'), context);
  const selected = [];
  const node = {};
  const document = {
    createRange() {
      return {
        collapsed: true,
        setStart(_node, offset) {
          this.start = offset;
        },
        setEnd(_node, offset) {
          this.collapsed = offset <= this.start;
        },
        selectNodeContents(value) {
          this.node = value;
          this.collapsed = false;
        },
      };
    },
  };
  const tools = context.createZooSelectionTools({
    document,
    scanLimit: 10,
    caretFromPoint: (point) => ({ node, offset: point.x }),
    getSelection: () => ({
      removeAllRanges() {},
      addRange(range) {
        selected.push(range);
      },
    }),
  });
  tools.selectBetweenPoints({ x: 2, y: 0 }, { x: 0, y: 0 });
  assert.equal(selected.length, 1);
  assert.equal(selected[0].start, 0);
  tools.selectBetweenPoints({ x: 1, y: 0 }, { x: 1, y: 0 });
  assert.equal(selected[1].node, node);
});

function loadSelectionTools(options) {
  const context = vm.createContext({});
  for (const file of ['popup-targets.js', 'local-selection.js'])
    vm.runInContext(fs.readFileSync(require.resolve(`../scripts/userscript/${file}`), 'utf8'), context);
  return context.createZooSelectionTools(Object.assign({ scanLimit: 10 }, options));
}

test('plainText drops Chu Nom annotations the browser still reports in toString()', () => {
  const { JSDOM } = require('jsdom');
  const { window } = new JSDOM('<p>Tôi <ruby>đọc<rt>讀</rt></ruby> sách</p><p>rất hay</p>');
  const { document } = window;
  let copies = 0;
  const clone = window.Range.prototype.cloneContents;
  window.Range.prototype.cloneContents = function () {
    copies++;
    return clone.call(this);
  };
  const tools = loadSelectionTools({ document });
  const plain = (from, start, to, end) => {
    const range = document.createRange();
    range.setStart(from, start);
    range.setEnd(to, end);
    // toString() with the readings in it, as WebKit gives it.
    return tools.plainText({ rangeCount: 1, getRangeAt: () => range, toString: () => range.toString() });
  };
  const [first, second] = document.querySelectorAll('p');
  assert.equal(plain(first.firstChild, 0, first.lastChild, 5), 'Tôi đọc sách');
  assert.equal(copies, 1);
  // Nothing is copied while a selection without readings is dragged, however many readings the page has.
  assert.equal(plain(first.lastChild, 1, second.firstChild, 3), 'sáchrất');
  assert.equal(plain(second.firstChild, 0, second.firstChild, 3), 'rất');
  assert.equal(copies, 1);
  window.close();
});

test('unblockSelection clears copy-protection handlers only', () => {
  const guard = function disable_copy() {
    return false;
  };
  const own = function pageMenu() {
    return true;
  };
  const doc = { onselectstart: guard, onmousedown: guard, body: { onmousedown: own }, documentElement: {} };
  loadSelectionTools({ document: doc }).unblockSelection();
  assert.equal(doc.onselectstart, null);
  assert.equal(doc.onmousedown, null);
  assert.equal(doc.body.onmousedown, own);
});
