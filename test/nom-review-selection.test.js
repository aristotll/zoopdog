'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(
  require('node:path').join(__dirname, '../scripts/userscript/popup-nom-review.js'),
  'utf8'
);
function harness() {
  const elements = [];
  function element() {
    const e = {
      style: { display: 'none' },
      children: [],
      listeners: {},
      attributes: {},
      addEventListener(n, f) {
        this.listeners[n] = f;
      },
      appendChild(c) {
        this.children.push(c);
      },
      setAttribute(n, v) {
        this.attributes[n] = v;
      },
      getBoundingClientRect() {
        return { width: 240, height: 64 };
      },
    };
    Object.defineProperty(e, 'textContent', {
      set(v) {
        this.text = v;
        this.children = [];
      },
      get() {
        return this.text;
      },
    });
    elements.push(e);
    return e;
  }
  let cleared = 0;
  const context = {
    document: { createElement: element, body: element() },
    window: {
      innerWidth: 320,
      innerHeight: 480,
      getSelection() {
        return {
          removeAllRanges() {
            cleared++;
          },
        };
      },
      setTimeout() {},
    },
    Date,
    NodeFilter: { SHOW_ALL: 0xffffffff },
    ZOO_NOM_REVIEW_CONTEXT_MAX: 500,
    zooPaintPopupLook() {},
    zooIsNomReviewQueued() {
      return false;
    },
    zooQueueNomReview() {
      return true;
    },
  };
  vm.createContext(context);
  vm.runInContext(
    source.slice(
      source.indexOf('var ZOO_NOM_REVIEW_SELECTION_MAX_CHARS'),
      source.indexOf('function zooHandleNomReviewSelectionChange()')
    ),
    context
  );
  return { context, elements, cleared: () => cleared };
}
const click = { preventDefault() {}, stopPropagation() {} };
test('review controls stay stable, collapse, expand, and explicitly clear selection on close', () => {
  const h = harness(),
    c = h.context;
  c.zooShowNomReviewSelectionBar({ left: 300, top: 470, bottom: 490 }, 'không ghét', null);
  const bar = c.zooNomReviewSelectionBarEl;
  const save = bar.children[0];
  c.zooShowNomReviewSelectionBar({ left: 300, top: 470, bottom: 490 }, 'không ghét', null);
  assert.equal(bar.children[0], save);
  assert.ok(parseFloat(bar.style.left) <= 72);
  assert.ok(parseFloat(bar.style.top) <= 408);
  assert.equal(bar.children[1].textContent, '−');
  bar.children[1].listeners.click(click);
  assert.equal(bar.attributes['data-collapsed'], 'true');
  // ASCII plus: the same width as the minus, so the toggle does not jump between states.
  assert.equal(bar.children[1].textContent, '+');
  bar.children[1].listeners.click(click);
  assert.equal(bar.attributes['data-collapsed'], 'false');
  bar.children[2].listeners.click(click);
  assert.equal(bar.style.display, 'none');
  assert.equal(h.cleared(), 1);
  assert.equal(c.zooNomReviewDismissedText, 'không ghét');
});
test('large same-node selection is rejected without reading its text', () => {
  const { context: c } = harness();
  const node = {
    nodeType: 3,
    get data() {
      throw Error('must not materialize');
    },
  };
  assert.equal(
    c.zooNomReviewSelectionTooLong(
      { startContainer: node, endContainer: node, startOffset: 0, endOffset: 1000000 },
      120
    ),
    true
  );
});
test('selection traversal bounds element nodes as well as text nodes', () => {
  const { context: c } = harness();
  const node = { nodeType: 1, childNodes: [] };
  let visits = 0;
  c.document.createTreeWalker = () => ({
    nextNode() {
      visits++;
      return { nodeType: 1 };
    },
  });
  assert.equal(
    c.zooNomReviewSelectionTooLong(
      {
        startContainer: node,
        endContainer: {},
        commonAncestorContainer: node,
        startOffset: 0,
        intersectsNode() {
          return true;
        },
      },
      120
    ),
    true
  );
  assert.ok(visits <= 200);
});

// Regression: the bar's flag button caught a throw that zooQueueNomReview never let out (it reports a
// failed GM storage write itself), so after a failed save it still read "Đã đánh dấu ✓", was disabled,
// and the bar closed: the reader was told a term was queued that was not.
test('a flag whose storage write fails keeps the button pressable and says so', () => {
  const h = harness(),
    c = h.context;
  const alerts = [];
  c.window.alert = (message) => alerts.push(message);
  c.zooNomReviewStore = {
    add() {
      throw new Error('quota');
    },
  };
  const queueSource = source.slice(
    source.indexOf('function zooQueueNomReview('),
    source.indexOf('function zooRenderNomReviewAction(')
  );
  vm.runInContext(queueSource, c);
  c.zooShowNomReviewSelectionBar({ left: 10, top: 100, bottom: 120 }, 'không ghét', null);
  const save = c.zooNomReviewSelectionBarEl.children[0];
  save.listeners.click(click);
  assert.notEqual(save.text, 'Đã đánh dấu ✓');
  assert.equal(save.disabled, false);
  assert.notEqual(c.zooNomReviewSelectionBarEl.style.display, 'none', 'the bar stays for a retry');

  c.zooNomReviewStore = {
    add() {
      return true;
    },
  };
  save.listeners.click(click);
  assert.equal(save.text, 'Đã đánh dấu ✓');
  assert.equal(save.disabled, true);
});

test('a Nôm review selection change that throws hides the bar and is reported once', () => {
  const report = fs.readFileSync(require('node:path').join(__dirname, '../scripts/userscript/popup-report.js'), 'utf8');
  const start = source.indexOf('function zooHandleNomReviewSelectionChange()');
  const end = source.indexOf('function zooWireNomReviewSelectionBar()');
  const logged = [];
  let hidden = 0;
  const context = vm.createContext({
    Date,
    zooNomReviewBarPressedUntil: 0,
    console: { error: (...args) => logged.push(args.map(String).join(' ')) },
    window: {
      getSelection() {
        throw new Error('node removed mid-gesture');
      },
    },
    zooHideNomReviewSelectionBar() {
      hidden += 1;
    },
  });
  vm.runInContext(report + '\n' + source.slice(start, end), context);
  context.zooHandleNomReviewSelectionChange();
  context.zooHandleNomReviewSelectionChange();
  assert.equal(hidden, 2);
  assert.deepEqual(logged, ['[Zoopdog] Nôm review selection bar: Error: node removed mid-gesture']);
});

/**
 * The popup userscript, as its builder makes it, on a page of its own (jsdom).
 * @param {import('node:test').TestContext} t @param {string} body
 */
async function popupPage(t, body) {
  const { JSDOM } = require('jsdom');
  const { buildUserscript, readRuntimeSources, VARIANTS } = require('../scripts/build-popupdict-userscript');
  const dictionary = { bạn: [[['bạn'], [['friend', '']]]] };
  const { window } = new JSDOM(`<!doctype html><html><head></head><body>${body}</body></html>`, {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    url: 'https://example.test/',
  });
  t.after(() => window.close());
  const document = window.document;
  const store = {};
  window.GM_getValue = (key, missing) => (key in store ? store[key] : missing);
  window.GM_setValue = (key, value) => {
    store[key] = value;
  };
  window.GM_addStyle = () => {};
  window.Range.prototype.getBoundingClientRect = () => ({
    left: 10,
    top: 100,
    right: 60,
    bottom: 120,
    width: 50,
    height: 20,
  });
  // jsdom does not lay out: a word's own element is inline, every other a block.
  window.getComputedStyle = (element) => ({ display: /^(b|ruby)$/i.test(element.tagName) ? 'inline' : 'block' });
  window.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => ({}) });
  // Signal only after the real selection handler finishes, including when it hides the bar.
  let selectionProcessed;
  window.__selectionProcessed = () => selectionProcessed?.();
  const built = buildUserscript(dictionary, 3, readRuntimeSources(false), VARIANTS[0]);
  const handler = 'function zooHandleNomReviewSelectionChange() {';
  assert.ok(built.includes(handler), 'the selection handler is present in the built userscript');
  window.eval(
    built.replace(
      handler,
      `function zooHandleNomReviewSelectionChange() {
    try { return zooHandleNomReviewSelectionChangeForTest(); }
    finally { window.__selectionProcessed(); }
  }
  function zooHandleNomReviewSelectionChangeForTest() {`
    )
  );
  const changed = async () => {
    let timeout;
    const processed = new Promise((resolve, reject) => {
      selectionProcessed = resolve;
      timeout = setTimeout(() => reject(new Error('selection handler did not finish')), 5000);
    });
    document.dispatchEvent(new window.Event('selectionchange'));
    try {
      await processed;
    } finally {
      clearTimeout(timeout);
      selectionProcessed = null;
    }
  };
  const bar = () => document.getElementById('zoopdog-nom-review-selection-bar');
  return {
    window,
    document,
    changed,
    async select(from, start, to, end) {
      const selection = window.getSelection();
      selection.removeAllRanges();
      const range = document.createRange();
      range.setStart(from, start);
      range.setEnd(to, end);
      selection.addRange(range);
      await changed();
    },
    // The term the bar offers to mark; null when no bar shows.
    offered: () =>
      bar() && bar().style.display !== 'none'
        ? bar().querySelector('button').title.replace('Đánh dấu Nôm: ', '')
        : null,
    save() {
      bar().querySelector('.zd-review-save').click();
      return JSON.parse(store.zoopdog_nom_review_queue);
    },
  };
}
const RUBY = '<ruby class="zoopdog-nom-ruby">kinh tế<rt class="zoopdog-nom-rt">經濟</rt></ruby>';

test('the marked term and its sentence are the words of the page, without the readings over them', async (t) => {
  const page = await popupPage(t, `<p>Câu trước. Nền ${RUBY} rất tốt. Câu sau.</p>`);
  const p = page.document.querySelector('p');
  await page.select(p.querySelector('ruby').firstChild, 0, p.lastChild, 4);
  assert.equal(page.offered(), 'kinh tế rất');
  assert.deepEqual(
    page.save().map(({ vi, context }) => ({ vi, context })),
    [{ vi: 'kinh tế rất', context: 'Nền kinh tế rất tốt.' }]
  );
});

test('the sentence is the one around the word, however long the paragraph before it', async (t) => {
  const page = await popupPage(t, `<p>${'Câu mở đầu rất dài. '.repeat(400)}Từ <b>trắc nghiệm</b> hôm nay. Hết.</p>`);
  const word = page.document.querySelector('b').firstChild;
  await page.select(word, 0, word, word.data.length);
  assert.equal(page.save()[0].context, 'Từ trắc nghiệm hôm nay.');
  // A paragraph without a full stop: as much as is kept, with the word in it.
  const endless = await popupPage(t, `<p>${'một hai ba '.repeat(400)}trắc nghiệm ${'bốn năm '.repeat(400)}</p>`);
  const text = endless.document.querySelector('p').firstChild;
  const at = text.data.indexOf('trắc');
  await endless.select(text, at, text, at + 'trắc nghiệm'.length);
  const { context } = endless.save()[0];
  assert.ok(context.includes('ba trắc nghiệm bốn') && context.length <= 500, context);
});

test('words selected again after they were dismissed bring the bar back', async (t) => {
  const page = await popupPage(t, '<p>không ghét</p>');
  const text = page.document.querySelector('p').firstChild;
  await page.select(text, 0, text, 5);
  assert.equal(page.offered(), 'không');
  // A click elsewhere on a page that keeps the selection: the bar stays away.
  for (const type of ['mousedown', 'mouseup'])
    page.document.body.dispatchEvent(new page.window.MouseEvent(type, { bubbles: true, clientX: 5, clientY: 5 }));
  await page.changed();
  assert.equal(page.offered(), null);
  page.window.getSelection().removeAllRanges();
  await page.changed();
  await page.select(text, 0, text, 5);
  assert.equal(page.offered(), 'không');
});

test('Escape is the page’s own unless the bar shows', async (t) => {
  const page = await popupPage(t, '<div contenteditable="true">soạn thảo</div><p>không ghét</p>');
  const editor = page.document.querySelector('div');
  const escape = (target) =>
    target.dispatchEvent(new page.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  page.window.getSelection().collapse(editor.firstChild, 4);
  await page.changed();
  escape(editor);
  assert.equal(page.window.getSelection().rangeCount, 1, 'the caret stays');
  const text = page.document.querySelector('p').firstChild;
  await page.select(text, 0, text, 5);
  escape(page.document.body);
  assert.equal(page.offered(), null);
  assert.equal(page.window.getSelection().rangeCount, 0);
});

test('no bar and no popup inside an editor, whichever way it is made editable', async (t) => {
  const page = await popupPage(
    t,
    '<div contenteditable><p>bạn ơi</p></div><div contenteditable="plaintext-only">bạn ơi</div><section>bạn ơi</section><p>bạn ơi</p>'
  );
  // jsdom has no isContentEditable; a browser answers true for everything inside an editor.
  Object.defineProperty(page.document.querySelector('section'), 'isContentEditable', { value: true });
  const [inner, plain, design, ordinary] = ['div p', 'div + div', 'section', 'body > p'].map(
    (selector) => page.document.querySelector(selector).firstChild
  );
  for (const text of [inner, plain, design]) {
    await page.select(text, 0, text, 3);
    assert.equal(page.offered(), null, text.parentNode.outerHTML);
  }
  await page.select(ordinary, 0, ordinary, 3);
  assert.equal(page.offered(), 'bạn');
});
