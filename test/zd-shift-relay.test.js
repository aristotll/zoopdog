'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const fs = require('node:fs');
const vm = require('node:vm');

// A fragment of the popup userscript's IIFE (plain top-level declarations), loaded the way the
// build inlines it.
const context = vm.createContext({ Math, Date, Set });
vm.runInContext(fs.readFileSync(require.resolve('../scripts/userscript/popup-shift-relay.js'), 'utf8'), context);
const { zdCreateShiftRelay } = context;

// A window tree whose postMessage delivers synchronously, like the message events of one page.
// `acting` is the window whose code is running, so a delivered message carries it as its source.
let acting = null;
function as(win, run) {
  const previous = acting;
  acting = win;
  try {
    run();
  } finally {
    acting = previous;
  }
}

function fakeWindow(parent) {
  const listeners = [];
  const win = {
    frames: [],
    parent: parent || null,
    addEventListener(type, listener) {
      if (type === 'message') listeners.push(listener);
    },
    postMessage(data) {
      const source = acting;
      as(win, () => listeners.slice().forEach((listener) => listener({ data, source })));
    },
  };
  win.parent = parent || win;
  if (parent) parent.frames.push(win);
  return win;
}

function instrumented(win) {
  const state = { toggles: 0 };
  const relay = zdCreateShiftRelay(win, () => {
    state.toggles++;
  });
  state.relay = { press: () => as(win, () => relay.press()) };
  return state;
}

test('a Shift press in the top window reaches the instance inside the frame exactly once', () => {
  const top = fakeWindow();
  const frame = fakeWindow(top);
  const topState = instrumented(top);
  const frameState = instrumented(frame);

  topState.relay.press();

  assert.equal(topState.toggles, 1);
  assert.equal(frameState.toggles, 1);
});

test('a press in a nested frame reaches every other instance exactly once', () => {
  const top = fakeWindow();
  const a = fakeWindow(top);
  const b = fakeWindow(top);
  const nested = fakeWindow(a);
  const states = [top, a, b, nested].map(instrumented);

  states[3].relay.press();

  assert.deepEqual(
    states.map((s) => s.toggles),
    [1, 1, 1, 1]
  );
});

test('unrelated messages do not toggle', () => {
  const top = fakeWindow();
  const frame = fakeWindow(top);
  const state = instrumented(top);
  as(frame, () => {
    top.postMessage({ type: 'something-else', nonce: 'x' });
    top.postMessage('shift');
    top.postMessage(null);
  });
  assert.equal(state.toggles, 0);
});

test('a relay message from a window that is not a direct neighbour does not toggle', () => {
  const top = fakeWindow();
  const frame = fakeWindow(top);
  const nested = fakeWindow(frame);
  const opener = fakeWindow();
  const topState = instrumented(top);
  const nestedState = instrumented(nested);
  const message = (nonce) => ({ type: 'zoopdog-shift-relay', nonce });

  as(top, () => top.postMessage(message('page-itself'))); // the page posting to its own window
  as(opener, () => top.postMessage(message('opener'))); // an opener or popup
  as(nested, () => top.postMessage(message('grandchild'))); // not one of top's own frames
  top.postMessage(message('no-source'));
  as(top, () => nested.postMessage(message('grandparent'))); // not nested's parent

  assert.equal(topState.toggles, 0);
  assert.equal(nestedState.toggles, 0);

  as(frame, () => top.postMessage(message('from-child'))); // a direct neighbour still relays
  assert.equal(topState.toggles, 1);
});
