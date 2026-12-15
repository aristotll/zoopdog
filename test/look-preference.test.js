'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {JSDOM} = require('jsdom');

const root = path.resolve(__dirname, '..');
const registry = fs.readFileSync(path.join(root, 'zd-extension/js/zd-looks.js'), 'utf8');
const {validateParentMessage, PROTOCOL_VERSION} = require('../zd-extension/js/zd-popup-protocol');

test('one look registry synchronizes choices and falls back without resetting an invalid selection', () => {
  const {window} = new JSDOM('<select></select><select></select>', {runScripts: 'outside-only'});
  try {
    const [a, b] = window.document.querySelectorAll('select');
    const looks = window.eval(registry + '\nzdLooks;');
    let notify;
    const paints = [];
    const writes = [];
    const controller = looks.create({
      read: () => '__proto__',
      write: id => writes.push(id),
      subscribe: receive => { notify = receive; }
    }, (id) => paints.push(id));
    controller.bind(a);
    controller.bind(a);
    controller.bind(b);
    assert.equal(a.value, 'classic');
    assert.equal(a.options.length, 2);
    a.value = 'reading-room';
    a.dispatchEvent(new window.Event('change'));
    assert.equal(b.value, 'reading-room');
    a.value = 'bogus';
    a.dispatchEvent(new window.Event('change'));
    assert.equal(a.value, 'reading-room');
    assert.deepEqual(writes, ['reading-room']);
    notify(null);
    assert.equal(a.value, 'classic');
    assert.equal(b.value, 'classic');
    assert.deepEqual(paints, ['classic', 'reading-room', 'classic']);
  } finally {
    window.close();
  }
});

test('sandboxed card only accepts a well-formed look message', () => {
  const valid = {type: 'look', version: PROTOCOL_VERSION, look: 'reading-room'};
  assert.equal(validateParentMessage(valid), true);
  assert.equal(validateParentMessage({...valid, look: {style: 'reading-room'}}), false);
  assert.equal(validateParentMessage({...valid, look: 'room; color:hotpink'}), false);
  assert.equal(validateParentMessage({...valid, look: 'a'.repeat(33)}), false);
  assert.equal(validateParentMessage({...valid, unexpected: true}), false);
});
