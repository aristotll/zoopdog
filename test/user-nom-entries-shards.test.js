'use strict';

// Permanent `make verify` coverage for the `user_nom_entries/` shard store's own invariants --
// not the read/write API (covered in test/scripts-lib.test.js), but
// whether the *committed files themselves* still satisfy the rules the store depends on. A hand
// edit to a shard (wrong sort order, an entry filed under the wrong shard, output that didn't go
// through the codec) would otherwise sit undetected until it silently broke a lookup or a future
// upsert's diff. See openspec/changes/shard-user-nom-entries-csv's open question: this is that
// "fast-follow" landed as part of the same change instead of deferred.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repoPaths = require('../scripts/lib/paths');
const { normalizeTerm } = require('../scripts/lib/text');
const { allShardPaths, shardPathFor } = require('../scripts/lib/shard-path');

test('sharding keeps lowercase and JavaScript whitespace semantics', () => {
  assert.equal(shardPathFor('Straße'), '07/15.csv');
  assert.equal(shardPathFor('a\ufeffb'), '06/08.csv');
  assert.equal(shardPathFor('a\u0085b'), '06/07.csv');
  assert.equal(shardPathFor('a\u00a0b'), '06/08.csv');
  assert.equal(shardPathFor('Cà phê'), '03/13.csv');
});

test('sharding matches the shared fixture table', () => {
  const file = path.join(shardRoot, 'SHARDING.md');
  const rows = fs
    .readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((line) => /^\|\s*(.+?)\s*\|\s*(\d{2}\/\d{2}\.csv)\s*\|$/.exec(line))
    .filter(Boolean);
  assert.ok(rows.length > 20);
  for (const row of rows) assert.equal(shardPathFor(row[1]), row[2], row[1]);
});
const { parseShardCsv, serializeShardCsv } = require('../scripts/lib/nom-entries-csv');

const shardRoot = repoPaths.absolute.userNomEntries;

test('every committed shard is byte-identical to re-deriving it from its own parsed entries', () => {
  for (const relative of allShardPaths()) {
    const target = path.join(shardRoot, relative);
    const committed = fs.readFileSync(target, 'utf8');
    const rederived = serializeShardCsv(parseShardCsv(committed));
    assert.equal(
      rederived,
      committed,
      `${relative} is not what re-serializing its own entries produces -- ` +
        'check sort order, `|`-joining, and quoting match the codec exactly (no hand edits).'
    );
  }
});

test('every entry lives in the shard its own vi actually hashes to', () => {
  const misplaced = [];
  for (const relative of allShardPaths()) {
    const target = path.join(shardRoot, relative);
    for (const entry of parseShardCsv(fs.readFileSync(target, 'utf8'))) {
      const expected = shardPathFor(entry.vi);
      if (expected !== relative) {
        misplaced.push(`"${entry.vi}" found in ${relative}, hashes to ${expected}`);
      }
    }
  }
  assert.deepEqual(misplaced, []);
});

test('no shard holds two rows for the same normalized term', () => {
  const duplicates = [];
  for (const relative of allShardPaths()) {
    const target = path.join(shardRoot, relative);
    const seen = new Map();
    for (const entry of parseShardCsv(fs.readFileSync(target, 'utf8'))) {
      const key = normalizeTerm(entry.vi);
      if (seen.has(key)) {
        duplicates.push(`${relative}: "${seen.get(key)}" and "${entry.vi}" both key "${key}"`);
      }
      seen.set(key, entry.vi);
    }
  }
  assert.deepEqual(duplicates, []);
});

test('malformed CSV is rejected with position and valid quoted Unicode round-trips', () => {
  for (const row of ['ba,巴,"\nbốn,四,\n', 'ba,巴,ab"c\n', 'ba,巴,"x"z\n', 'ba,巴\n', 'ba,巴,x,y\n']) {
    assert.throws(() => parseShardCsv('vi,nom,explain\n' + row), /line \d+.*column \d+/i, row);
  }
  const entries = [{ vi: 'bốn', nom: ['四'], explain: ['một, "hai"\nba'] }];
  assert.deepEqual(parseShardCsv(serializeShardCsv(entries)), entries);
});

test('upsert validates every affected shard before writing any', () => {
  const os = require('node:os');
  const { upsertEntries } = require('../scripts/lib/nom-entries-store');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nom-shards-invalid-'));
  try {
    const first = 'ba';
    const second = ['bốn', 'chó', 'cá'].find((word) => shardPathFor(word) !== shardPathFor(first));
    const firstFile = path.join(root, shardPathFor(first));
    const secondFile = path.join(root, shardPathFor(second));
    const artifact = path.join(root, 'existing-artifact.json');
    fs.mkdirSync(path.dirname(firstFile), { recursive: true });
    fs.mkdirSync(path.dirname(secondFile), { recursive: true });
    fs.writeFileSync(firstFile, 'vi,nom,explain\n');
    const invalid = 'vi,nom,explain\nx,字,"unclosed';
    fs.writeFileSync(secondFile, invalid);
    fs.writeFileSync(artifact, 'unchanged artifact');
    assert.throws(
      () =>
        upsertEntries(root, [
          { vi: first, nom: ['巴'] },
          { vi: second, nom: ['四'] },
        ]),
      (error) => error.message.includes(secondFile)
    );
    assert.equal(fs.readFileSync(firstFile, 'utf8'), 'vi,nom,explain\n');
    assert.equal(fs.readFileSync(secondFile, 'utf8'), invalid);
    assert.equal(fs.readFileSync(artifact, 'utf8'), 'unchanged artifact');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// The committed store never has two rows for one key (the test above), but a live hand edit or the
// reader can leave them before verify runs. An upsert into that shard used to index the rows by key
// and write back only the later one, dropping the other's renderings without a word.
test("an upsert into a shard with two rows for one term keeps both rows' renderings", () => {
  const os = require('node:os');
  const { upsertEntries } = require('../scripts/lib/nom-entries-store');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nom-shards-duplicate-'));
  try {
    const file = path.join(root, shardPathFor('hà nội'));
    const neighbour = [
      'ba',
      'bốn',
      'chó',
      'cá',
      'mèo',
      'gà',
      'sông',
      'núi',
      'trời',
      'đất',
      'nước',
      'lửa',
      'cây',
      'hoa',
      'lá',
      'mưa',
      'gió',
      'trăng',
      'sao',
      'biển',
      'rừng',
      'đường',
      'nhà',
      'cửa',
      'bàn',
      'ghế',
      'sách',
      'vở',
      'bút',
      'mực',
    ]
      .concat(Array.from({ length: 500 }, (unused, index) => `từ ${index}`))
      .find((word) => shardPathFor(word) === shardPathFor('hà nội') && normalizeTerm(word) !== 'hà nội');
    assert.ok(neighbour, 'a test word that shares the shard');
    const twoRows = 'vi,nom,explain\nHà Nội,河內,capital\nhà nội,𣷭內,\n';
    fs.mkdirSync(path.dirname(file), { recursive: true });

    fs.writeFileSync(file, twoRows);
    upsertEntries(root, [{ vi: neighbour, nom: ['字'] }]);
    const kept = parseShardCsv(fs.readFileSync(file, 'utf8')).filter((entry) => normalizeTerm(entry.vi) === 'hà nội');
    assert.equal(kept.length, 1, 'the two rows become one');
    assert.deepEqual(kept[0].nom, ['𣷭內', '河內'], 'the later row first, as the builders already show them');
    assert.deepEqual(kept[0].explain, ['capital']);

    fs.writeFileSync(file, twoRows);
    upsertEntries(root, [{ vi: 'hà nội', nom: ['河内'] }]);
    const merged = parseShardCsv(fs.readFileSync(file, 'utf8')).find((entry) => normalizeTerm(entry.vi) === 'hà nội');
    assert.deepEqual(merged.nom, ['𣷭內', '河內', '河内'], 'an additive upsert of the term itself keeps both rows too');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// The store enumerates its 128 shards instead of listing the directory, so a shard that went
// missing (a bad merge, a half-copied checkout) must stop reads and writes with the missing path.
// Read as empty, the next upsert would recreate it holding only the new term and every other
// term that hashed there would be gone from the store without a word.
test('a missing shard stops reads and upserts instead of reading as empty', () => {
  const os = require('node:os');
  const { MissingShardError, readAllEntries, upsertEntries } = require('../scripts/lib/nom-entries-store');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nom-shards-missing-'));
  try {
    for (const relative of allShardPaths()) {
      fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
      fs.writeFileSync(path.join(root, relative), 'vi,nom,explain\n');
    }
    const missing = shardPathFor('ba');
    fs.rmSync(path.join(root, missing));
    const isMissing = (error) =>
      error instanceof MissingShardError &&
      error.shardPath === missing &&
      error.message.includes(path.join(root, missing));
    assert.throws(() => readAllEntries(root), isMissing);
    assert.throws(() => upsertEntries(root, [{ vi: 'ba', nom: ['巴'] }]), isMissing);
    assert.equal(fs.existsSync(path.join(root, missing)), false, 'the upsert did not recreate it');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
