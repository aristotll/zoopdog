'use strict';

// "hoà" and "hòa" are one word: every build gives each spelling what the other one has (scripts/lib/tone-twins.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { toneSpellings, normalizeTerm } = require('../scripts/lib/text');
const { ownerLeads, joinToneTwins, joinToneTwinCandidates } = require('../scripts/lib/tone-twins');
const { buildDictionary, joinToneTwinsInDictionary } = require('../scripts/build-popupdict-userscript');
const { buildFullDictionary } = require('../scripts/build-popupdict-userscript');
const { buildFullNomMap } = require('../scripts/build-nom-userscript');
const { buildRuntimeDictionary } = require('../scripts/build-extension-vnedict-json');

const row = (/** @type {string} */ vn, /** @type {string[]} */ ...defs) => ({
  vn,
  en: defs.map((def) => ({ def, pos: '' })),
});

/** @param {ReturnType<typeof row>[]} rows @param {Map<string, string[]>} [leads] */
function popup(rows, leads = new Map()) {
  const { dictionary } = buildDictionary(rows);
  joinToneTwinsInDictionary(dictionary, leads);
  return dictionary;
}
/** @param {ReturnType<typeof popup>} dictionary @param {string} key */
const defs = (dictionary, key) => dictionary[key]?.[0][1].map(([def]) => def);

test('the two tone placements: at the end of a syllable, in capitals too, never after q', () => {
  assert.deepEqual(toneSpellings('hoà bình'), ['hoà bình', 'hòa bình']);
  assert.deepEqual(toneSpellings('Sức Khỏe'), ['Sức Khỏe', 'Sức Khoẻ']);
  assert.deepEqual(toneSpellings('HOÀ'), ['HOÀ', 'HÒA']);
  assert.deepEqual(toneSpellings('hoá học, thủy'), ['hoá học, thủy', 'hóa học, thủy', 'hoá học, thuỷ']);
  for (const word of ['quý', 'quả', 'Quỳ', 'hoàng', 'thuyền', 'hoặc', 'loẹt xoẹt']) {
    assert.deepEqual(toneSpellings(word), [word], word);
  }
});

test('the popup finds under each spelling what the other one has, and keeps its own order', () => {
  const dictionary = popup([
    row('hoà bình', '和平'),
    row('hòa bình', '龢平', '和平', 'peace'),
    row('thủy', 'water'),
    row('quý', '貴', 'precious'),
  ]);
  assert.deepEqual(defs(dictionary, 'hoà bình'), ['和平', '龢平', 'peace']);
  assert.deepEqual(defs(dictionary, 'hòa bình'), ['龢平', '和平', 'peace']);
  assert.deepEqual(dictionary['thuỷ'], [[['thuỷ'], [['water', '']]]]);
  assert.deepEqual(Object.keys(dictionary).sort(), ['hoà bình', 'hòa bình', 'quý', 'thuỷ', 'thủy'].sort());
});

test('a name keeps its capitals under the other spelling, and a spelling never shows the other one', () => {
  const dictionary = popup([row('Hòa Bình', 'a province'), row('hoà bình', 'peace')]);
  assert.deepEqual(dictionary['hoà bình'], [
    [
      ['hoà bình', 'Hoà Bình'],
      [
        ['peace', ''],
        ['a province', '', 'Hoà Bình'],
      ],
    ],
  ]);
  assert.deepEqual(dictionary['hòa bình'][0][0], ['Hòa Bình', 'hòa bình']);
});

test('nothing is repeated, reworded or dropped: a meaning the entry has already is left out', () => {
  const dictionary = popup([
    row('khoá', '鎖 (锁)', 'to lock, shut', 'course'),
    row('khóa', '鎖', '锁', 'Lock', 'term (of study)'),
  ]);
  assert.deepEqual(defs(dictionary, 'khoá'), ['鎖 (锁)', 'to lock, shut', 'course', 'term (of study)']);
  assert.deepEqual(defs(dictionary, 'khóa'), ['鎖', '锁', 'Lock', 'term (of study)', 'to lock, shut', 'course']);
});

test('what the owner wrote for one spelling leads under both, each spelling its own first', () => {
  const order = (/** @type {string} */ vi, /** @type {string[]} */ nom, caseSensitive = false) => ({
    vi,
    key: normalizeTerm(vi),
    exact: vi,
    nom,
    caseSensitive,
  });
  const leads = ownerLeads(
    [order('hoả', ['火']), order('Hoà', ['姓'], true)],
    [
      { key: 'hoà', nom: ['咊'] },
      { key: 'hòa', nom: ['龢'] },
    ],
    [{ vi: 'hòa', meanings: ['my word for it'] }]
  );
  const rows = [
    row('hoà', '咊', '和', 'peace'),
    row('hòa', '龢', '禾', 'my word for it', 'to mix'),
    row('hỏa', '伙', '火', 'fire'),
  ];
  const dictionary = popup(rows, leads);
  assert.deepEqual(defs(dictionary, 'hoà'), ['咊', '龢', '和', '禾', 'my word for it', 'peace', 'to mix']);
  assert.deepEqual(defs(dictionary, 'hòa'), ['龢', '咊', '禾', '和', 'my word for it', 'to mix', 'peace']);
  assert.deepEqual(defs(dictionary, 'hoả'), ['火', '伙', 'fire']);

  const nomMap = { hoà: '咊 / 和', hòa: '龢 / 禾', hỏa: '伙 / 火', quả: '果' };
  joinToneTwinCandidates(nomMap, leads);
  assert.deepEqual(nomMap, {
    hoà: '咊 / 龢 / 和 / 禾',
    hòa: '龢 / 咊 / 禾 / 和',
    hỏa: '火 / 伙',
    hoả: '火 / 伙',
    quả: '果',
  });
});

test('a word that mixes the two places in one phrase takes part as well', () => {
  const entries = new Map([['hoá hòa', { key: 'hoá hòa', headwords: ['hoá hòa'], en: [{ def: 'x', pos: '' }] }]]);
  const added = joinToneTwins(entries.keys(), (key) => entries.get(key));
  assert.deepEqual([...added.keys()].sort(), ['hoá hoà', 'hóa hòa'].sort());
});

test('the website’s dictionary has both spellings', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoopdog-twins-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = (/** @type {string} */ name) => path.join(dir, name);
  fs.writeFileSync(file('vnedict2.json'), JSON.stringify([row('hoà', '和'), row('hòa', 'peace'), row('luỹ', '壘')]));
  fs.writeFileSync(file('order.jsonc'), '[{"vi": "hòa", "nom": ["龢"]}]');
  buildRuntimeDictionary({
    sourcePath: file('vnedict2.json'),
    dictionaryPath: file('vnedict.json'),
    metadataPath: file('vnedict.meta.json'),
    collisionsPath: file('vnedict.collisions.json'),
    orderPath: file('order.jsonc'),
    userNomPath: file('none'),
    chunomPath: file('none.json'),
  });
  assert.deepEqual(JSON.parse(fs.readFileSync(file('vnedict.json'), 'utf8')), [
    { key: 'hoà', headwords: ['hoà'], en: row('hoà', '龢', '和', 'peace').en },
    { key: 'hòa', headwords: ['hòa'], en: row('hòa', '龢', '和', 'peace').en },
    { key: 'luỹ', headwords: ['luỹ'], en: row('luỹ', '壘').en },
    { key: 'lũy', headwords: ['lũy'], en: row('lũy', '壘').en },
  ]);
});

test('in the real builds no word knows less in one spelling than in the other', () => {
  const { dictionary, userNomEntries } = buildFullDictionary();
  const { nomMap } = buildFullNomMap();
  assert.ok(defs(dictionary, 'hoà bình').includes('peace'));
  assert.ok(defs(dictionary, 'khoẻ').some((def) => def.includes('healthy')));
  for (const map of [dictionary, nomMap]) {
    const alone = Object.keys(map).filter((key) => toneSpellings(key).some((other) => !Object.hasOwn(map, other)));
    assert.deepEqual(alone, []);
  }
  const own = new Set(userNomEntries.map((entry) => entry.key));
  for (const { key, nom } of userNomEntries) {
    for (const twin of toneSpellings(key)
      .slice(1)
      .filter((other) => !own.has(other))) {
      assert.ok(nomMap[twin].split(' / ').includes(nom[0]), `${twin} has ${nom[0]}`);
    }
  }
});
