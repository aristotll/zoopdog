'use strict';

// The watcher must survive an input that vanishes or breaks mid-scan (a shard renamed or removed
// by a concurrent edit between the directory listing and the read): the cycle is skipped and
// retried, not the whole long-running process killed by an unhandled error.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const watcher = require('../scripts/watch-local-userscripts');

function shardRootWithVanishedFile(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zd-watch-vanished-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, '00'));
  fs.writeFileSync(path.join(root, '00', '00.csv'), 'vi,nom,explain\n');
  // Listed by readdir, gone by the time it is stat'ed: the state a concurrent removal leaves.
  fs.symlinkSync(path.join(root, '00', 'removed.csv'), path.join(root, '00', '01.csv'));
  return root;
}

test('an input removed mid-scan skips the cycle and keeps the previous hash', (t) => {
  const shardRoot = shardRootWithVanishedFile(t);
  const missing = path.join(shardRoot, 'missing');
  const hashInputs = () => watcher.computeInputsHash({ shardRoot, orderPath: missing, chunomPath: missing });
  assert.throws(hashInputs, { code: 'ENOENT' });

  const errors = [];
  t.mock.method(console, 'error', (message) => errors.push(String(message)));
  let rebuilt = false;
  const next = watcher.checkAndRebuild('previous', {
    hashInputs,
    rebuild: () => {
      rebuilt = true;
      return true;
    },
  });

  assert.equal(next, 'previous', 'the next cycle compares against the last good hash and retries');
  assert.equal(rebuilt, false);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /ENOENT/u);
});

test('a builder that throws instead of reporting failure keeps the previous hash too', (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(console, 'log', () => {});
  const next = watcher.checkAndRebuild('previous', {
    hashInputs: () => 'changed',
    rebuild: () => {
      throw new Error('boom');
    },
  });
  assert.equal(next, 'previous');
});

test('a rebuild after a change still records the new hash', (t) => {
  t.mock.method(console, 'log', () => {});
  assert.equal(watcher.checkAndRebuild('previous', { hashInputs: () => 'changed', rebuild: () => true }), 'changed');
  assert.equal(
    watcher.checkAndRebuild('same', { hashInputs: () => 'same', rebuild: () => assert.fail('no change') }),
    'same'
  );
});

test('the command-line entry point reports a rejected main() instead of leaving it unhandled', () => {
  const source = fs.readFileSync(path.join(__dirname, '../scripts/watch-local-userscripts.js'), 'utf8');
  assert.match(source, /if \(require\.main === module\) \{\s*main\(\)\.catch\(/u);
});
