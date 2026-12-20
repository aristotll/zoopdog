'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const core = require('../zd-extension/js/zd-pron-core').createPronunciationCore(
  require('../zd-extension/js/zd-pron-data'),
  require('../zd-extension/js/realwords').allPossibleRealWords
);
const { wordUnitsRegex } = require('../zd-extension/js/zd-pron-data');
const { zdFormatHomophonesLike } = require('../zd-extension/js/zd-pron-format');
const formatLike = (str, homophones) => zdFormatHomophonesLike(str, homophones, wordUnitsRegex);

test('website adapters handle whitespace and recover for valid input', () => {
  const input = { value: '', addEventListener() {} };
  const reported = [];
  const elements = Object.fromEntries(
    ['hanoi', 'quangnam', 'saigon'].map((d) => [
      d,
      {
        innerHTML: '',
        children: [],
        get firstChild() {
          return this.children[0];
        },
        removeChild() {
          this.children.shift();
        },
        appendChild(child) {
          this.children.push(child);
        },
      },
    ])
  );
  const document = {
    dispatchEvent(event) {
      reported.push({ type: event.type, value: input.value, rows: elements.hanoi.children.length });
    },
    getElementsByClassName(name) {
      return name === 'pron' ? Object.values(elements) : [];
    },
    getElementById() {
      return input;
    },
    querySelector(selector) {
      return elements[selector.match(/dialect=(\w+)/)[1]];
    },
    createElement() {
      return { innerHTML: '', textContent: '', classList: { add() {} }, addEventListener() {} };
    },
  };
  const context = vm.createContext({
    document,
    Event,
    window: {},
    dialects: ['hanoi', 'quangnam', 'saigon'],
    pronunciationGuide: core.pronunciationGuide,
    getMultiWordHomophones: core.getMultiWordHomophones,
    formatHomophonesLike: (str, homophones) => zdFormatHomophonesLike(str, homophones, wordUnitsRegex),
    drawTonesAndGradients() {},
    zdBrowserRuntime: { runWhenReady() {} },
  });
  vm.runInContext(fs.readFileSync(require.resolve('../js/zd-pron.js'), 'utf8'), context);
  for (const value of ['', '   ', '\t\n', '!!!', '0', '😀']) {
    input.value = value;
    assert.doesNotThrow(() => vm.runInContext('pronounceMe(); homophoneMe()', context));
  }
  input.value = 'ba';
  assert.doesNotThrow(() => vm.runInContext('pronounceMe(); homophoneMe()', context));
  assert.ok(elements.hanoi.children.length > 0);
  assert.equal(reported.length, 7);
  assert.equal(reported[0].type, 'zd:homophones-rendered');
  assert.deepEqual(reported.at(-1), {
    type: 'zd:homophones-rendered',
    value: 'ba',
    rows: elements.hanoi.children.length,
  });
});

test('typing is debounced to one render per 100 ms pause', () => {
  let inputListener;
  const input = {
    value: 'ba',
    addEventListener(type, listener) {
      if (type === 'input') inputListener = listener;
    },
  };
  const timers = [];
  let renders = 0;
  const element = {
    innerHTML: '',
    children: [],
    get firstChild() {
      return this.children[0];
    },
    removeChild() {
      this.children.shift();
    },
    appendChild(child) {
      this.children.push(child);
    },
  };
  const document = {
    getElementsByClassName(name) {
      return name === 'pron' ? [element] : [];
    },
    getElementById() {
      return input;
    },
    querySelector() {
      return element;
    },
    createElement() {
      return { innerHTML: '', classList: { add() {} } };
    },
  };
  const context = vm.createContext({
    document,
    window: {},
    dialects: ['hanoi'],
    pronunciationGuide(...args) {
      renders += 1;
      return core.pronunciationGuide(...args);
    },
    getMultiWordHomophones: core.getMultiWordHomophones,
    drawTonesAndGradients() {},
    zdBrowserRuntime: { runWhenReady() {} },
    setTimeout(fn, ms) {
      timers.push({ fn, ms, live: true });
      return timers.length - 1;
    },
    clearTimeout(id) {
      if (timers[id]) timers[id].live = false;
    },
  });
  vm.runInContext(fs.readFileSync(require.resolve('../js/zd-pron.js'), 'utf8'), context);

  for (let i = 0; i < 5; i++) inputListener();
  assert.equal(renders, 0, 'no render while keystrokes keep arriving');
  const live = timers.filter((timer) => timer.live);
  assert.equal(live.length, 1);
  assert.equal(live[0].ms, 100);
  live[0].fn();
  assert.ok(renders > 0, 'the last keystroke renders once the pause elapses');
});

test('the pronunciation guide still renders when the URL fragment is not a valid selector', () => {
  const { JSDOM } = require('jsdom');
  // A fragment keeps a raw apostrophe or bracket (only space, quotes, <, > and ` are escaped), and
  // a bookmarked or hand-typed one can hold any; built into a selector it made querySelector throw.
  for (const hash of ["#it's", '#a]b', '#vowels']) {
    const dom = new JSDOM('<a href="#consonants">C</a><a href="#vowels">V</a><dl><dt class="zd">ba</dt></dl>', {
      url: `https://example.test/pronguide.html${hash}`,
      runScripts: 'outside-only',
    });
    const { window } = dom;
    let drawn = 0;
    Object.assign(window, {
      pronunciationGuide: (text) => ({ hanoi: { zd: `<b>${text}</b>` }, saigon: { zd: '' } }),
      drawTonesAndGradients: () => {
        drawn += 1;
      },
      zdBrowserRuntime: { runWhenReady: (_doc, callback) => callback() },
    });
    window.eval(fs.readFileSync(require.resolve('../zd-extension/js/zd-pronguide.js'), 'utf8'));
    const active = [...window.document.querySelectorAll('a.active')].map((a) => a.getAttribute('href'));
    assert.deepEqual(active, [hash === '#vowels' ? '#vowels' : '#consonants'], hash);
    assert.equal(window.document.querySelector('dt.zd').innerHTML, '<b>ba</b>', hash);
    assert.equal(drawn, 1, hash);
    window.close();
  }
});

test('homophones are written like the input: its capitals and its spacing around punctuation', () => {
  const input = 'Giảm giá là gì? Nguyễn Hoàng là ai?';
  assert.deepEqual(formatLike(input, ['giảm giá là dì ? nguyễn hoàng là ai ?']), [
    'Giảm giá là dì? Nguyễn Hoàng là ai?',
  ]);
  assert.deepEqual(formatLike('HÀ NỘI, đẹp', ['hà nội , đẹp']), ['HÀ NỘI, đẹp']);
  assert.deepEqual(formatLike('Ba', ['bà']), ['Bà']);
  // A shape the source does not have is left alone rather than guessed.
  assert.deepEqual(formatLike('ba ba', ['ba']), ['ba']);
  assert.deepEqual(formatLike(null, []), []);
});
