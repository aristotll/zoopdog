'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { withDictionarySourceLock } = require('../scripts/lib/dictionary-source-lock');
const { atomicWrite } = require('../scripts/lib/fsutil');
const { fetchDictionary } = require('../scripts/fetch-dictionary');
const mdx = require('../scripts/merge-mdx-nom-into-vnedict2');
const main = require.resolve('../scripts/merge-vi-entries-into-vnedict2');

test('a competing import on an aliased path fails explicitly, then retains both edits on retry', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoo-source-lock-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const target = path.join(dir, 'vnedict2.json');
  const input = path.join(dir, 'candidate.json');
  const alias = path.join(dir, 'alias');
  fs.symlinkSync(dir, alias, 'dir');
  fs.writeFileSync(target, '[{"vn":"base","en":[]}]\n');
  fs.writeFileSync(input, '[{"vn":"bè","en":[{"def":"friends","pos":""}]}]');
  const run = (...flags) =>
    spawnSync(process.execPath, [main, '--input', input, '--dictionary', 'alias/vnedict2.json', ...flags], {
      cwd: dir,
      encoding: 'utf8',
    });
  withDictionarySourceLock(target, (bytes, replace) => {
    const readOnly = run('--dry-run');
    assert.equal(readOnly.status, 0, readOnly.stderr);
    assert.match(run().stderr, /Dictionary is busy/);
    assert.throws(() => mdx.main({ dictionaryPath: path.join(alias, 'vnedict2.json') }), /Dictionary is busy/);
    assert.throws(
      () =>
        fetchDictionary({
          target: path.join(alias, 'vnedict2.json'),
          force: true,
          gh: () => assert.fail('must not download'),
        }),
      /Dictionary is busy/
    );
    assert.equal(fs.readFileSync(target).toString(), bytes.toString());
    replace('[{"vn":"base","en":[]},{"vn":"bạn","en":[]}]', atomicWrite);
  });
  const retry = run();
  assert.equal(retry.status, 0, retry.stderr);
  assert.deepEqual(
    JSON.parse(fs.readFileSync(target)).map((row) => row.vn),
    ['base', 'bạn', 'bè']
  );
});

test('a failed writer releases its lock but an external edit or foreign lock is not deleted', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoo-source-fail-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const target = path.join(dir, 'source.json');
  const lock = target + '.write-lock';
  fs.writeFileSync(target, 'old');
  assert.throws(
    () =>
      withDictionarySourceLock(target, (_bytes, replace) =>
        replace('new', () => {
          throw Error('write failed');
        })
      ),
    /write failed/
  );
  assert.equal(fs.existsSync(lock), false);
  assert.equal(fs.readFileSync(target, 'utf8'), 'old');
  assert.throws(
    () =>
      withDictionarySourceLock(target, (_bytes, replace) => {
        fs.writeFileSync(target, 'outside editor');
        replace('new', atomicWrite);
      }),
    /was edited/
  );
  assert.equal(fs.readFileSync(target, 'utf8'), 'outside editor');
  fs.mkdirSync(lock);
  fs.writeFileSync(path.join(lock, 'owner'), 'foreign owner');
  assert.throws(() => withDictionarySourceLock(target, () => assert.fail()), /Dictionary is busy/);
  assert.equal(fs.readFileSync(path.join(lock, 'owner'), 'utf8'), 'foreign owner');
});

test('a write failure while creating the owner marker does not poison the next import', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoo-owner-marker-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const target = path.join(dir, 'source.json');
  fs.writeFileSync(target, 'old');
  const actualWrite = fs.writeFileSync;
  const mock = t.mock.method(fs, 'writeFileSync', (targetOrFd, bytes, options) => {
    if (typeof targetOrFd !== 'number') return actualWrite(targetOrFd, bytes, options);
    actualWrite(targetOrFd, 'partial');
    throw Object.assign(Error('no space for marker'), { code: 'ENOSPC' });
  });
  assert.throws(() => withDictionarySourceLock(target, () => assert.fail('do not write')), /no space/);
  mock.mock.restore();
  assert.equal(fs.existsSync(target + '.write-lock'), false);
  assert.equal(
    withDictionarySourceLock(target, (bytes) => bytes.toString()),
    'old'
  );
});

test('cleanup failure distinguishes a committed write and preserves a primary failure', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoo-lock-cleanup-'));
  const target = path.join(dir, 'source.json');
  const second = path.join(dir, 'second.json');
  const unlink = fs.unlinkSync;
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cleanup = t.mock.method(fs, 'unlinkSync', (name) => {
    if (String(name).endsWith('/owner')) throw Object.assign(Error('cleanup denied'), { code: 'EACCES' });
    return unlink(name);
  });
  try {
    fs.writeFileSync(target, 'old');
    assert.throws(
      () => withDictionarySourceLock(target, (_bytes, replace) => replace('saved', atomicWrite)),
      (error) => {
        assert.equal(error.code, 'DICTIONARY_COMMITTED_LOCK_CLEANUP');
        assert.equal(error.committed, true);
        assert.match(error.message, /data was saved.*Do not repeat/);
        return true;
      }
    );
    assert.equal(fs.readFileSync(target, 'utf8'), 'saved');
    assert.equal(fs.existsSync(target + '.write-lock'), true);

    fs.writeFileSync(second, 'old');
    const failure = Error('primary write error');
    assert.throws(
      () =>
        withDictionarySourceLock(second, () => {
          throw failure;
        }),
      (error) => {
        assert.equal(error.code, 'DICTIONARY_LOCK_CLEANUP');
        assert.equal(error.committed, false);
        assert.match(error.message, /primary write error/);
        assert.equal(error.cause.errors[0], failure);
        assert.match(error.cause.errors[1].message, /cleanup denied/);
        return true;
      }
    );
    assert.equal(fs.readFileSync(second, 'utf8'), 'old');
  } finally {
    cleanup.mock.restore();
  }
});

test('VI import CLI distinguishes committed cleanup trouble from an ordinary input failure', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoo-lock-cli-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dictionary = path.join(dir, 'source.json'),
    candidates = path.join(dir, 'new.json');
  const preload = path.join(dir, 'inject.cjs');
  fs.writeFileSync(dictionary, JSON.stringify([{ vn: 'ếch', en: [{ def: 'frog', pos: '' }] }]));
  fs.writeFileSync(candidates, JSON.stringify([{ vn: 'mới', en: [{ def: 'new', pos: '' }] }]));
  fs.writeFileSync(
    preload,
    `const fs = require('node:fs');
const unlink = fs.unlinkSync;
fs.unlinkSync = name => {
  if (String(name).endsWith('/owner')) throw Object.assign(new Error('permission error'), {code: 'EACCES'});
  return unlink(name);
};`
  );
  const invoke = () =>
    spawnSync(process.execPath, ['-r', preload, main, '--dictionary', dictionary, '--input', candidates], {
      cwd: dir,
      encoding: 'utf8',
    });
  const done = invoke();
  assert.equal(done.status, 2, done.stderr);
  assert.match(done.stderr, /data was saved.*Do not repeat/);
  assert.deepEqual(
    JSON.parse(fs.readFileSync(dictionary)).map((row) => row.vn),
    ['ếch', 'mới']
  );
  fs.writeFileSync(candidates, '123');
  const bad = invoke();
  assert.equal(bad.status, 1, bad.stderr);
  assert.match(bad.stderr, /expected a JSON array/);
});
