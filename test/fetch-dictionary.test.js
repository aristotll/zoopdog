const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {fetchDictionary} = require('../scripts/fetch-dictionary');

const fixture = () => fs.mkdtempSync(path.join(os.tmpdir(), 'zoopdog-fetch-dict-'));
const publish = (rows) => (args) => {
  fs.writeFileSync(path.join(args[args.indexOf('--dir') + 1], 'vnedict2.json'), JSON.stringify(rows));
  return '';
};

test('an existing dictionary is left alone and nothing is downloaded', () => {
  const target = path.join(fixture(), 'vnedict2.json');
  fs.writeFileSync(target, '[{"vn":"local","en":[]}]');
  const result = fetchDictionary({target, gh: () => assert.fail('must not call gh')});
  assert.equal(result, 'present');
  assert.equal(fs.readFileSync(target, 'utf8'), '[{"vn":"local","en":[]}]');
});

test('a missing dictionary is downloaded from the latest release; force replaces a local one', () => {
  const target = path.join(fixture(), 'db_src', 'vnedict2.json');
  assert.equal(fetchDictionary({target, gh: publish([{vn: 'a', en: []}])}), 'downloaded');
  assert.deepEqual(JSON.parse(fs.readFileSync(target, 'utf8')), [{vn: 'a', en: []}]);
  assert.equal(fetchDictionary({target, force: true, gh: publish([{vn: 'b', en: []}])}), 'downloaded');
  assert.equal(JSON.parse(fs.readFileSync(target, 'utf8'))[0].vn, 'b');
});

test('a release without the asset, or with something else, is an error and writes nothing', () => {
  const target = path.join(fixture(), 'vnedict2.json');
  assert.throws(() => fetchDictionary({target, gh: () => ''}), /no vnedict2.json asset/);
  assert.throws(() => fetchDictionary({target, gh: publish({not: 'a list'})}), /not a dictionary/);
  assert.equal(fs.existsSync(target), false);
});
