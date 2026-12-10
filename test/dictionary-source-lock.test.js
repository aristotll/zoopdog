'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {withDictionarySourceLock} = require('../scripts/lib/dictionary-source-lock');
const {atomicWrite} = require('../scripts/lib/fsutil');
const {fetchDictionary} = require('../scripts/fetch-dictionary');
const mdx = require('../scripts/merge-mdx-nom-into-vnedict2');
const main = require.resolve('../scripts/merge-vi-entries-into-vnedict2');

test('a competing import on an aliased path fails explicitly, then retains both edits on retry', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoo-source-lock-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const target = path.join(dir, 'vnedict2.json');
  const input = path.join(dir, 'candidate.json');
  const alias = path.join(dir, 'alias');
  fs.symlinkSync(dir, alias, 'dir');
  fs.writeFileSync(target, '[{"vn":"base","en":[]}]\n');
  fs.writeFileSync(input, '[{"vn":"bè","en":[{"def":"friends","pos":""}]}]');
  const run = (...flags) => spawnSync(process.execPath, [main, '--input', input, '--dictionary', 'alias/vnedict2.json', ...flags], {cwd: dir, encoding: 'utf8'});
  withDictionarySourceLock(target, (bytes, replace) => {
    const readOnly = run('--dry-run');
    assert.equal(readOnly.status, 0, readOnly.stderr);
    assert.match(run().stderr, /Dictionary is busy/);
    assert.throws(() => mdx.main({dictionaryPath: path.join(alias, 'vnedict2.json')}), /Dictionary is busy/);
    assert.throws(() => fetchDictionary({target: path.join(alias, 'vnedict2.json'), force: true, gh: () => assert.fail('must not download')}), /Dictionary is busy/);
    assert.equal(fs.readFileSync(target).toString(), bytes.toString());
    replace('[{"vn":"base","en":[]},{"vn":"bạn","en":[]}]', atomicWrite);
  });
  const retry = run();
  assert.equal(retry.status, 0, retry.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(target)).map(row => row.vn), ['base', 'bạn', 'bè']);
});

test('a failed writer releases its lock but an external edit or foreign lock is not deleted', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoo-source-fail-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const target = path.join(dir, 'source.json');
  const lock = target + '.write-lock';
  fs.writeFileSync(target, 'old');
  assert.throws(() => withDictionarySourceLock(target, (_bytes, replace) => replace('new', () => { throw Error('write failed'); })), /write failed/);
  assert.equal(fs.existsSync(lock), false);
  assert.equal(fs.readFileSync(target, 'utf8'), 'old');
  assert.throws(() => withDictionarySourceLock(target, (_bytes, replace) => {
    fs.writeFileSync(target, 'outside editor');
    replace('new', atomicWrite);
  }), /was edited/);
  assert.equal(fs.readFileSync(target, 'utf8'), 'outside editor');
  fs.mkdirSync(lock);
  fs.writeFileSync(path.join(lock, 'owner'), 'foreign owner');
  assert.throws(() => withDictionarySourceLock(target, () => assert.fail()), /Dictionary is busy/);
  assert.equal(fs.readFileSync(path.join(lock, 'owner'), 'utf8'), 'foreign owner');
});

test('a write failure while creating the owner marker does not poison the next import', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoo-owner-marker-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const target = path.join(dir, 'source.json');
  fs.writeFileSync(target, 'old');
  const actualWrite = fs.writeFileSync;
  const mock = t.mock.method(fs, 'writeFileSync', (targetOrFd, bytes, options) => {
    if (typeof targetOrFd !== 'number') return actualWrite(targetOrFd, bytes, options);
    actualWrite(targetOrFd, 'partial');
    throw Object.assign(Error('no space for marker'), {code: 'ENOSPC'});
  });
  assert.throws(() => withDictionarySourceLock(target, () => assert.fail('do not write')), /no space/);
  mock.mock.restore();
  assert.equal(fs.existsSync(target + '.write-lock'), false);
  assert.equal(withDictionarySourceLock(target, bytes => bytes.toString()), 'old');
});
