'use strict';

// scripts/add-word.js on a small copy of the lists: what it writes, what it refuses, and that the builders show it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { LISTS, main } = require('../scripts/add-word');
const { buildRuntimeDictionary } = require('../scripts/build-extension-vnedict-json');
const { buildDictionary } = require('../scripts/build-popupdict-userscript');
const { readUserViWords, toSourceEntries } = require('../scripts/lib/user-vi-words');
const { allShardPaths } = require('../scripts/lib/shard-path');
const { readAllEntries } = require('../scripts/lib/nom-entries-store');

const HOUSE = { vn: 'nhà', en: [{ def: 'building, house', pos: '' }] };

/** @param {import('node:test').TestContext} t */
function lists(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoopdog-add-word-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const paths = {
    dictionary: path.join(dir, 'vnedict2.json'),
    userViWords: path.join(dir, 'user_vi_words.csv'),
    userNomEntries: path.join(dir, 'user_nom_entries'),
    viMisspellings: path.join(dir, 'vi_misspellings.csv'),
    realwordsSource: path.join(dir, 'realwords-source.txt'),
  };
  fs.writeFileSync(paths.dictionary, JSON.stringify([HOUSE]));
  fs.writeFileSync(paths.viMisspellings, 'misspelling,correct,confusion\ntrung thủy,chung thủy,tr/ch\n');
  fs.writeFileSync(paths.realwordsSource, '# note\nba\n');
  for (const shard of allShardPaths()) {
    const file = path.join(paths.userNomEntries, shard);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'vi,nom,explain\n');
  }
  /** @type {string[]} */
  const said = [];
  /** @type {string[][]} */
  const made = [];
  const add = (/** @type {string[]} */ ...argv) =>
    main(argv, { paths, log: (line) => said.push(line), make: (targets) => made.push(targets) });
  return { dir, paths, said, made, add, words: () => readUserViWords(paths.userViWords) };
}

test('a word with its meanings is stored, a second call adds a meaning, --remove takes it out', (t) => {
  const { add, words, paths, said } = lists(t);
  add('vi', 'trạm sạc', 'charging station');
  add('vi', 'Trạm sạc', 'a place to charge, fast');
  add('vi', 'ví điện tử', 'e-wallet');
  assert.equal(
    fs.readFileSync(paths.userViWords, 'utf8'),
    'vi,meaning\nTrạm sạc,"charging station|a place to charge, fast"\nví điện tử,e-wallet\n'
  );
  add('vi', 'ví điện tử', 'e-wallet');
  assert.equal(said.pop(), 'there already: 1 (ví điện tử)');
  add('vi', 'trạm sạc', '--remove');
  assert.deepEqual(
    words().map((word) => word.vi),
    ['ví điện tử']
  );
});

test('a word with two rows, written by hand, loses neither when another word is added', (t) => {
  const { add, words, paths } = lists(t);
  fs.writeFileSync(paths.userViWords, 'vi,meaning\nđồ sứ,porcelain (my note)\nĐồ sứ,china|chinaware\nđồ sứ,pottery\n');
  add('vi', 'con mèo', 'cat');
  const rows = [
    { vi: 'đồ sứ', meanings: ['porcelain (my note)', 'pottery'] },
    { vi: 'Đồ sứ', meanings: ['china', 'chinaware'] },
  ];
  assert.deepEqual(words(), [{ vi: 'con mèo', meanings: ['cat'] }, ...rows]);
  add('vi', 'Đồ sứ', 'a china cup');
  rows[1].meanings.push('a china cup');
  assert.deepEqual(words().slice(1), rows);
  add('vi', 'đồ sứ', '--remove');
  assert.deepEqual(words(), [{ vi: 'con mèo', meanings: ['cat'] }]);
});

test('the website and the popup show the word, and its meaning before the dictionary’s own', (t) => {
  const { add, words, dir, paths } = lists(t);
  add('vi', 'trạm sạc', 'charging station');
  add('vi', 'nhà', 'my own place');
  const target = (/** @type {string} */ name) => path.join(dir, 'js', name);
  buildRuntimeDictionary({
    sourcePath: paths.dictionary,
    dictionaryPath: target('vnedict.json'),
    metadataPath: target('vnedict.meta.json'),
    collisionsPath: target('vnedict.collisions.json'),
    orderPath: path.join(dir, 'none.jsonc'),
    userNomPath: paths.userNomEntries,
    chunomPath: path.join(dir, 'none.json'),
  });
  /** @type {{key: string, en: {def: string}[]}[]} */
  const site = JSON.parse(fs.readFileSync(target('vnedict.json'), 'utf8'));
  const { dictionary } = buildDictionary([...toSourceEntries(words()), HOUSE]);
  for (const [key, meanings] of Object.entries({
    'trạm sạc': ['charging station'],
    nhà: ['my own place', 'building, house'],
  })) {
    assert.deepEqual(
      site.find((row) => row.key === key)?.en.map((sense) => sense.def),
      meanings
    );
    assert.deepEqual(
      dictionary[key][0][1].map((sense) => sense[0]),
      meanings
    );
  }
});

test('many words come from a file, all of them or none', (t) => {
  const { add, dir, words } = lists(t);
  const file = path.join(dir, 'more.tsv');
  fs.writeFileSync(file, '# mine\ntrạm sạc\tcharging station\tEV charger\n\nsạc nhanh\tfast charging\n');
  add('vi', '--from', file, '--dry-run');
  assert.deepEqual(words(), []);
  add('vi', '--from', file);
  assert.deepEqual(
    words().map((word) => word.meanings),
    [['fast charging'], ['charging station', 'EV charger']]
  );
  fs.writeFileSync(file, 'mã QR\tQR code\n二維碼\tQR code\n');
  assert.throws(() => add('vi', '--from', file), /二維碼.*Nothing was written/);
  assert.equal(words().length, 2);
});

test('what would be shown wrongly or stop the build is refused', (t) => {
  const { add, words } = lists(t);
  assert.throws(() => add('vi', 'trạm sạc'), /needs a meaning/);
  assert.throws(() => add('vi', 'trạm sạc', '充電站'), /read as Chữ Nôm/);
  assert.throws(() => add('vi', 'trạm sạc', 'a|b'), /cannot stand/);
  assert.throws(() => add('nom', 'trạm sạc', 'charging'), /needs its Chữ Nôm/);
  assert.throws(() => add('misspelling', 'chung', 'trung'), /two words/);
  assert.throws(() => add('misspelling', 'trung thủy', 'trung thu'), /is there, for "chung thủy"/);
  assert.throws(() => add('sound', 'hai tiếng'), /single syllables/);
  assert.throws(() => add('words', 'x'), /there are vi, nom, misspelling, sound/);
  assert.throws(() => add('vi', 'x', 'y', '--force'), /no option --force/);
  assert.deepEqual(words(), []);
});

test('Chữ Nôm, misspellings and syllables go to their own lists', (t) => {
  const { add, paths, made } = lists(t);
  const before = fs.readFileSync(paths.viMisspellings, 'utf8');
  const sounds = fs.readFileSync(paths.realwordsSource, 'utf8');
  add('nom', 'trạm sạc', '站𤑟 站飭', 'charging station', '--build');
  assert.deepEqual(readAllEntries(paths.userNomEntries), [
    { vi: 'trạm sạc', key: 'trạm sạc', nom: ['站𤑟', '站飭'], explain: ['charging station'] },
  ]);
  assert.deepEqual(made, [LISTS.nom.build]);
  add('misspelling', 'Sáng lạn', 'xán lạn', 's/x');
  assert.equal(fs.readFileSync(paths.viMisspellings, 'utf8'), `${before}sáng lạn,xán lạn,s/x\n`);
  add('sound', 'xoạc');
  assert.equal(fs.readFileSync(paths.realwordsSource, 'utf8'), `${sounds}xoạc\n`);
  add('nom', 'trạm sạc', '--remove');
  add('misspelling', 'sáng lạn', '--remove');
  add('sound', 'xoạc', '--remove');
  assert.deepEqual(readAllEntries(paths.userNomEntries), []);
  assert.equal(fs.readFileSync(paths.viMisspellings, 'utf8'), before);
  assert.equal(fs.readFileSync(paths.realwordsSource, 'utf8'), sounds);
});

test('batch input does not silently shift empty fields or skip a missing term', (t) => {
  const { add, dir, paths } = lists(t);
  const file = path.join(dir, 'more.csv');
  fs.writeFileSync(file, 'trạm sạc,站𤑟,charging station\nxe điện,,電\n');
  assert.throws(() => add('nom', '--from', file), /row 2: empty cell/);
  assert.deepEqual(readAllEntries(paths.userNomEntries), []);
  fs.writeFileSync(file, 'trạm sạc,charging station\n,missing headword\n');
  assert.throws(() => add('vi', '--from', file), /row 2: empty cell/);
  assert.equal(fs.existsSync(paths.userViWords), false);
  fs.writeFileSync(file, '   # note\ntrạm sạc,"charging station",\n');
  add('vi', '--from', file);
  assert.deepEqual(readUserViWords(paths.userViWords), [{ vi: 'trạm sạc', meanings: ['charging station'] }]);
});

test('ambiguous flags, extra cells and unsafe misspelling metadata cannot write', (t) => {
  const { add, dir, paths, words } = lists(t);
  const file = path.join(dir, 'more.tsv');
  fs.writeFileSync(file, 'trạm sạc\tcharging station\n');
  assert.throws(() => add('vi', 'xe điện', 'EV', '--from', file), /not both/);
  assert.throws(() => add('vi', 'xe điện', 'EV', '--from'), /--from FILE/);
  assert.throws(() => add('vi', '--from', file, '--from', file), /--from FILE/);
  assert.throws(() => add('--remove'), /choose a list/);
  assert.throws(() => add('sound', 'xoạc', 'extra'), /too many cells/);
  assert.throws(() => add('misspelling', 'sáng lạn', 'xán lạn', 's,x'), /comma, quote or line break/);
  assert.throws(() => add('misspelling', 'sáng lạn', 'xán lạn', 's/x', 'extra'), /too many cells/);
  assert.deepEqual(words(), []);
  assert.equal(
    fs.readFileSync(paths.viMisspellings, 'utf8'),
    'misspelling,correct,confusion\ntrung thủy,chung thủy,tr/ch\n'
  );
  add('vi', '--from', file);
  assert.throws(() => add('vi', 'trạm sạc', 'charging station', '--remove'), /too many cells for removal/);
  fs.writeFileSync(file, 'trạm sạc\n');
  add('vi', '--from', file, '--remove');
  assert.deepEqual(words(), []);
});
