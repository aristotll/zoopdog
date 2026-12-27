'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const registry = fs.readFileSync(path.join(root, 'zd-extension/js/zd-looks.js'), 'utf8');
const { validateParentMessage, PROTOCOL_VERSION } = require('../zd-extension/js/zd-popup-protocol');

test('one look registry synchronizes choices and falls back without resetting an invalid selection', () => {
  const { window } = new JSDOM('<select></select><select></select>', { runScripts: 'outside-only' });
  try {
    const [a, b] = window.document.querySelectorAll('select');
    const looks = window.eval(registry + '\nzdLooks;');
    let notify;
    const paints = [];
    const writes = [];
    const controller = looks.create(
      {
        read: () => '__proto__',
        write: (id) => writes.push(id),
        subscribe: (receive) => {
          notify = receive;
        },
      },
      (id) => paints.push(id)
    );
    controller.bind(a);
    controller.bind(a);
    controller.bind(b);
    assert.equal(a.value, 'classic');
    assert.deepEqual(
      Array.from(a.options, (option) => option.value),
      [
        'classic',
        'reading-room',
        'focus',
        'reading-desk',
        'compact',
        'gallery',
        'ledger',
        'conversation',
        'ledger-sheet',
        'split',
        'deck',
        'glass',
        'paper',
        'lacquer',
        'press',
        'specimen',
        'exhibit',
        'dongho',
        'northsouth',
        'calm',
        'chunky',
        'bento',
        'airmail',
        'gachbong',
        'highlighter',
        'tufte',
      ]
    );
    a.value = 'reading-room';
    a.dispatchEvent(new window.Event('change'));
    assert.equal(b.value, 'reading-room');
    a.value = 'bogus';
    a.dispatchEvent(new window.Event('change'));
    assert.equal(a.value, 'reading-room');
    assert.deepEqual(writes, ['reading-room']);
    notify('ledger');
    assert.equal(a.value, 'ledger');
    assert.equal(b.value, 'ledger');
    notify(null);
    assert.equal(a.value, 'classic');
    assert.equal(b.value, 'classic');
    assert.deepEqual(paints, ['classic', 'reading-room', 'ledger', 'classic']);
  } finally {
    window.close();
  }
});

test('sandboxed card only accepts a well-formed look message', () => {
  const valid = { type: 'look', version: PROTOCOL_VERSION, look: 'reading-room' };
  for (const look of ['reading-room', 'focus', 'reading-desk', 'compact', 'gallery', 'ledger']) {
    assert.equal(validateParentMessage({ ...valid, look }), true);
  }
  assert.equal(validateParentMessage({ ...valid, look: { style: 'reading-room' } }), false);
  assert.equal(validateParentMessage({ ...valid, look: 'room; color:hotpink' }), false);
  assert.equal(validateParentMessage({ ...valid, look: 'a'.repeat(33) }), false);
  assert.equal(validateParentMessage({ ...valid, unexpected: true }), false);
});

test('Large Type persists independently and validates a single Boolean before it crosses into the sandbox', () => {
  const { window } = new JSDOM('<label>Look</label><label>Look</label>', { runScripts: 'outside-only' });
  try {
    const root = window.document.documentElement;
    const looks = window.eval(registry + '\nzdLooks;');
    looks.paint(root, 'reading-desk');
    let updates;
    const writes = [];
    const size = looks.createSize(
      {
        read: () => false,
        write: (value) => writes.push(value),
        subscribe: (receive) => {
          updates = receive;
        },
      },
      (enabled) => looks.paintSize(root, enabled)
    );
    const labels = window.document.querySelectorAll('label');
    size.mountAfter(labels[0]);
    size.mountAfter(labels[1]);
    const [first, second] = window.document.querySelectorAll('button');
    first.click();
    assert.equal(size.enabled, true);
    assert.equal(second.getAttribute('aria-pressed'), 'true');
    assert.equal(root.hasAttribute('data-large-type'), true);
    assert.equal(root.dataset.appLook, 'reading-desk');
    updates(false);
    assert.equal(root.hasAttribute('data-large-type'), false);
    assert.equal(first.getAttribute('aria-pressed'), 'false');
    assert.deepEqual(writes, [true]);
    const message = { type: 'text-size', version: PROTOCOL_VERSION, large: true };
    assert.equal(validateParentMessage(message), true);
    assert.equal(validateParentMessage({ ...message, large: 'true' }), false);
    assert.equal(validateParentMessage({ ...message, host: 'no' }), false);
  } finally {
    window.close();
  }
});
