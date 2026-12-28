'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { main } = require('../scripts/audit-word-coverage');
const { allShardPaths } = require('../scripts/lib/shard-path');
const { upsertEntries } = require('../scripts/lib/nom-entries-store');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoopdog-coverage-'));
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }));
  const paths = {
    dictionary: path.join(dir, 'vnedict2.json'),
    userViWords: path.join(dir, 'vi.csv'),
    userNomEntries: path.join(dir, 'nom'),
    viMisspellings: path.join(dir, 'misspellings.csv'),
    realwordsSource: path.join(dir, 'sound.txt'),
  };
  const bytes = JSON.stringify([{ vn: 'Nhà', en: [{ def: 'house', pos: '' }] }]);
  fs.writeFileSync(paths.dictionary, bytes);
  const pin = {
    repository: 'fixture/not-real',
    tag: 'fixture',
    sha256: createHash('sha256').update(bytes).digest('hex'),
  };
  fs.writeFileSync(paths.userViWords, 'vi,meaning\nxe điện,electric vehicle\n');
  fs.writeFileSync(paths.viMisspellings, 'misspelling,correct,confusion\ntrung thủy,chung thủy,tr/ch\n');
  fs.writeFileSync(paths.realwordsSource, 'ba\n');
  for (const shard of allShardPaths()) {
    const file = path.join(paths.userNomEntries, shard);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'vi,nom,explain\n');
  }
  upsertEntries(paths.userNomEntries, [{ vi: 'đi học', nom: ['呧學'], explain: [] }]);
  const snapshot = () =>
    Object.fromEntries(
      fs
        .readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => {
          const file = path.join(entry.parentPath, entry.name);
          return [path.relative(dir, file), fs.readFileSync(file).toString('base64')];
        })
    );
  const run = (file, ...flags) => {
    const lines = [];
    const result = main(['--from', file, ...flags], { paths, pin, log: (line) => lines.push(line) });
    assert.deepEqual(JSON.parse(lines.join('\n')), result);
    return result;
  };
  return { dir, paths, pin, run, snapshot };
}

test('coverage folds NFC/case/whitespace duplicates, keeps tone keys, ranks frequencies, and never writes', (t) => {
  const { dir, run, snapshot } = fixture(t);
  const file = path.join(dir, 'candidates.tsv');
  fs.writeFileSync(file, '\uFEFF# candidate list\nNHA\u0300\t3\nnhà\t5\nxe  điện\t2\nđi học\ntrung thủy\nba\nnhá\n');
  const before = snapshot();
  const report = run(file, '--require-pinned-base');
  assert.deepEqual(report.counts, { exact: 3, aliasReview: 1, sourceGap: 2, unknownBase: 0, soundListed: 1 });
  assert.equal(report.input.rows, 7);
  assert.equal(report.input.unique, 6);
  assert.equal(report.input.duplicateRows, 1);
  assert.equal(report.input.sha256, createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
  assert.equal(report.base.state, 'pinned');
  assert.deepEqual(report.words[0], {
    term: 'NHÀ',
    key: 'nhà',
    occurrences: 8,
    rows: 2,
    state: 'exact',
    sources: { base: true, personalVi: false, personalNom: false, configuredAliasTarget: null, soundListed: false },
  });
  const words = Object.fromEntries(report.words.map((word) => [word.key, word]));
  assert.equal(words['xe điện'].sources.personalVi, true);
  assert.equal(words['đi học'].sources.personalNom, true);
  assert.equal(words['trung thủy'].sources.configuredAliasTarget, 'chung thủy');
  assert.equal(words['ba'].state, 'sourceGap'); // sound-list entry is not a definition.
  assert.equal(words['nhá'].state, 'sourceGap'); // not accent folded.
  assert.deepEqual(run(file, '--require-pinned-base'), report);
  assert.deepEqual(snapshot(), before);
});

test('missing or modified base stays explicit; strict mode fails instead of silently claiming the pin', (t) => {
  const { dir, paths, run } = fixture(t);
  const file = path.join(dir, 'list.csv');
  fs.writeFileSync(file, 'nhà,20\r\n"xe điện",2\r\ntrung thủy,1\r\n');
  fs.appendFileSync(paths.dictionary, '\n'); // semantically same JSON, different bytes.
  const edited = run(file);
  assert.equal(edited.base.state, 'local-unpinned');
  assert.notEqual(edited.base.sha256, edited.base.expected.sha256);
  assert.throws(() => run(file, '--require-pinned-base'), /local-unpinned/);
  fs.unlinkSync(paths.dictionary);
  const missing = run(file);
  assert.equal(missing.base.state, 'missing');
  assert.deepEqual(missing.counts, { exact: 1, aliasReview: 1, sourceGap: 0, unknownBase: 1, soundListed: 0 });
  assert.equal(missing.words[0].sources.base, null);
  assert.equal(missing.words[0].state, 'unknownBase');
  assert.throws(() => run(file, '--require-pinned-base'), /missing/);
});

test('malformed candidates, missing tracked inputs and corrupt base fail read-only', (t) => {
  const { dir, paths, run, snapshot } = fixture(t);
  const file = path.join(dir, 'list.tsv');
  for (const input of [
    'nhà\t0',
    'nhà\t1.2',
    'nhà\tdefinition',
    '屋\t1',
    '\t1',
    'nhà\t1\t2',
    '# note',
    'nhà\t1e2',
    'nhà\t9007199254740991\nNHÀ\t1',
  ]) {
    fs.writeFileSync(file, input);
    const before = snapshot();
    assert.throws(() => run(file));
    assert.deepEqual(snapshot(), before);
  }
  fs.writeFileSync(file, 'nhà');
  assert.throws(() => run(file, '--from', file), /Unexpected option/);
  fs.writeFileSync(paths.dictionary, '{}');
  assert.throws(() => run(file), /not an array/);
  fs.unlinkSync(paths.dictionary);
  fs.unlinkSync(paths.userViWords);
  assert.throws(() => run(file), /Missing tracked source/);
});
