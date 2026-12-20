const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { mergeViEntries, vetCandidate, main } = require('../scripts/merge-vi-entries-into-vnedict2');

const row = (vn, ...defs) => ({ vn, en: defs.map((def) => ({ def, pos: '' })) });

test('only headwords without an entry are appended, the existing rows stay untouched', () => {
  const dictionary = [row('Ba Lê', 'Paris'), row('cần câu', 'fishing rod')];
  const before = JSON.stringify(dictionary);
  const result = mergeViEntries(dictionary, [row('ba lê', 'ballet'), row('cần  câu', 'rod'), row('ếch', 'frog')]);

  assert.deepEqual(result, { added: 1, skippedExisting: 2, droppedEntries: 0, droppedSenses: 0 });
  assert.equal(JSON.stringify(dictionary.slice(0, 2)), before);
  assert.deepEqual(dictionary[2], row('ếch', 'frog'));
});

test('a second run with the same candidates adds nothing', () => {
  const dictionary = [row('ếch', 'frog')];
  const candidates = [row('mới', 'new'), row('mới', 'novel')];
  assert.equal(mergeViEntries(dictionary, candidates).added, 1);
  assert.equal(mergeViEntries(dictionary, candidates).added, 0);
  assert.deepEqual(
    dictionary.map((entry) => entry.vn),
    ['ếch', 'mới']
  );
});

test('a gloss the grouping would fold lossily is left out instead of failing the later builds', () => {
  const vetted = vetCandidate(
    row('bay sà', 'skim over', 'skim (over) the ground', 'to fly low; to hedgehop; to skim the ground')
  );
  assert.deepEqual(
    vetted.en.map((sense) => sense.def),
    ['skim over', 'skim (over) the ground']
  );
  assert.equal(vetCandidate({ vn: 'x', en: [{ def: '  ', pos: '' }] }), null);
});

test('the command writes the dictionary atomically and a dry run writes nothing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoopdog-merge-vi-'));
  const dictionary = path.join(dir, 'vnedict2.json');
  const input = path.join(dir, 'new.json');
  fs.writeFileSync(dictionary, JSON.stringify([row('ếch', 'frog')]));
  fs.writeFileSync(input, JSON.stringify([row('mới', 'new')]));
  const log = console.log;
  console.log = () => {};
  try {
    main(['--input', input, '--dictionary', dictionary, '--dry-run']);
    assert.equal(JSON.parse(fs.readFileSync(dictionary, 'utf8')).length, 1);
    main(['--input', input, '--dictionary', dictionary]);
  } finally {
    console.log = log;
  }
  assert.deepEqual(
    JSON.parse(fs.readFileSync(dictionary, 'utf8')).map((entry) => entry.vn),
    ['ếch', 'mới']
  );
  assert.deepEqual(fs.readdirSync(dir).sort(), ['new.json', 'vnedict2.json']);
});

test('malformed input is rejected before any mutation or lock, in normal and dry-run mode', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoo-import-shape-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dictionary = path.join(dir, 'vnedict2.json');
  const input = path.join(dir, 'candidate.json');
  const bytes = JSON.stringify([row('cây', 'tree')]);
  fs.writeFileSync(dictionary, bytes);
  for (const [data, pattern] of [
    ['invalid', /expected a JSON array/],
    [{ rows: [] }, /expected a JSON array/],
    [[row('mới', 'new'), null], /row 2/],
    [[{ vn: 'mới', en: 'new' }], /row 1/],
  ]) {
    fs.writeFileSync(input, JSON.stringify(data));
    for (const flags of [[], ['--dry-run']]) {
      assert.throws(() => main(['--input', input, '--dictionary', dictionary, ...flags]), pattern);
      assert.equal(fs.readFileSync(dictionary, 'utf8'), bytes);
      assert.equal(fs.existsSync(dictionary + '.write-lock'), false);
    }
  }
});
