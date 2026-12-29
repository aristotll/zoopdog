const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const { NOM_ENTRIES_LOCK, STALE_MS } = require('../scripts/lib/nom-entries-lock');
const { readAllEntries, upsertEntries } = require('../scripts/lib/nom-entries-store');
const { allShardPaths, shardPathFor } = require('../scripts/lib/shard-path');

/** An empty store of 128 shards. @param {import('node:test').TestContext} t */
function emptyStore(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nom-lock-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const shard of allShardPaths()) {
    fs.mkdirSync(path.dirname(path.join(root, shard)), { recursive: true });
    fs.writeFileSync(path.join(root, shard), 'vi,nom,explain\n');
  }
  return root;
}

test('programs that add words at the same moment lose none', async (t) => {
  const root = emptyStore(t);
  const shard = shardPathFor('từ 0');
  const words = Array.from({ length: 4000 }, (_unused, index) => `từ ${index}`).filter(
    (word) => shardPathFor(word) === shard
  );
  assert.ok(words.length >= 12, 'enough words of one shard');
  const store = require.resolve('../scripts/lib/nom-entries-store');
  const add = (/** @type {string[]} */ mine) =>
    new Promise((resolve) => {
      const code = `const { upsertEntries } = require(${JSON.stringify(store)});
        for (const vi of ${JSON.stringify(mine)}) upsertEntries(${JSON.stringify(root)}, [{ vi, nom: ['字'] }]);`;
      spawn(process.execPath, ['-e', code], { stdio: 'inherit' }).on('exit', resolve);
    });
  const exits = await Promise.all([0, 1, 2].map((part) => add(words.filter((_word, index) => index % 3 === part))));
  assert.deepEqual(exits, [0, 0, 0]);
  assert.equal(readAllEntries(root).length, words.length);
  assert.equal(fs.existsSync(path.join(root, NOM_ENTRIES_LOCK)), false);
});

test('a lock left by a killed program is taken over, and a failed write leaves none', (t) => {
  const root = emptyStore(t);
  const lock = path.join(root, NOM_ENTRIES_LOCK);
  fs.mkdirSync(lock);
  const old = (Date.now() - STALE_MS - 1000) / 1000;
  fs.utimesSync(lock, old, old);
  upsertEntries(root, [{ vi: 'ba', nom: ['巴'] }]);
  assert.equal(readAllEntries(root).length, 1);
  assert.throws(() => upsertEntries(root, [{ vi: 'bốn', nom: ['四|五'] }]));
  assert.deepEqual(
    fs.readdirSync(root).filter((name) => name.startsWith('.')),
    []
  );
});

test('a waiting program never removes the new lock of the one before it', (t) => {
  const root = emptyStore(t);
  const lock = path.join(root, NOM_ENTRIES_LOCK);
  fs.mkdirSync(lock);
  const old = (Date.now() - STALE_MS - 1000) / 1000;
  fs.utimesSync(lock, old, old);
  const mkdirSync = fs.mkdirSync;
  /** @type {boolean[]} */
  const seen = [];
  // both saw the abandoned lock; the first one has taken it over by the time the second one wants it away
  t.mock.method(fs, 'mkdirSync', (/** @type {string} */ target, /** @type {any} */ options) => {
    if (seen.length === 1 && target === lock) {
      seen.push(fs.existsSync(lock));
      fs.rmdirSync(lock); // the first one is done
    }
    const made = mkdirSync(target, options);
    if (seen.length === 0 && target === `${lock}.stale`) {
      const now = Date.now() / 1000;
      fs.utimesSync(lock, now, now);
      seen.push(true);
    }
    return made;
  });
  upsertEntries(root, [{ vi: 'ba', nom: ['巴'] }]);
  assert.deepEqual(seen, [true, true]);
  assert.equal(fs.existsSync(lock), false);
});
