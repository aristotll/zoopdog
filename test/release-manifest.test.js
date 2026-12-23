'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createReleaseManifest } = require('../scripts/lib/release-manifest');

test('release inputs include the external loanword bytes', () => {
  const {
    releaseManifestOptions,
    verifyReleaseManifest,
    assertReleaseInputsUnchanged,
  } = require('../scripts/lib/release-manifest');
  const root = path.resolve(__dirname, '..');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zd-loanwords-'));
  const previous = process.env.BOOK_TRANSLATOR_DIR;
  try {
    const memory = path.join(directory, 'memory');
    fs.mkdirSync(memory);
    const file = path.join(memory, 'japanese_loanword_learned.csv');
    process.env.BOOK_TRANSLATOR_DIR = directory;
    fs.writeFileSync(file, 'one');
    const first = createReleaseManifest(releaseManifestOptions(root, [], 'fixture'));
    assert.ok(first.external.japanese_loanwords);
    assert.ok(!JSON.stringify(first).includes(directory));
    assert.doesNotThrow(() => verifyReleaseManifest(root, first));
    fs.writeFileSync(file, 'two');
    const second = createReleaseManifest(releaseManifestOptions(root, [], 'fixture'));
    assert.notDeepEqual(first.external, second.external);
    assert.throws(() => assertReleaseInputsUnchanged(first, second), /inputs changed/);
    assert.throws(() => verifyReleaseManifest(root, first), /manifest/i);
    fs.unlinkSync(file);
    assert.throws(() => createReleaseManifest(releaseManifestOptions(root, [], 'fixture')), /ENOENT/);
  } finally {
    if (previous === undefined) delete process.env.BOOK_TRANSLATOR_DIR;
    else process.env.BOOK_TRANSLATOR_DIR = previous;
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('release manifest captures input hashes, absent optional data and stamped assets', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zoopdog-manifest-'));
  try {
    for (const dir of ['scripts', 'zd-extension/db_src', 'dist'])
      fs.mkdirSync(path.join(root, dir), { recursive: true });
    fs.writeFileSync(path.join(root, 'scripts', 'build.js'), 'first');
    fs.writeFileSync(path.join(root, 'zd-extension/db_src', 'dictionary.json'), '[]');
    fs.writeFileSync(
      path.join(root, 'dist', 'a.user.js'),
      '// ==UserScript==\n// @version 2026.10.28\n// ==/UserScript==\n'
    );
    const args = {
      root,
      inputs: ['scripts', 'zd-extension/db_src'],
      optional: ['zd-extension/db_src/chunom_standard.json'],
      assets: ['dist/a.user.js'],
      commit: 'abc',
      nodeVersion: 'v24.1.0',
      toolVersions: { esbuild: '1.0' },
    };
    const first = createReleaseManifest(args);
    assert.deepEqual(first, createReleaseManifest(args));
    assert.equal(first.commit, 'abc');
    assert.equal(first.optional['zd-extension/db_src/chunom_standard.json'], null);
    assert.equal(first.assets['dist/a.user.js'].version, '2026.10.28');
    assert.match(first.inputs['scripts/build.js'].sha256, /^[a-f\d]{64}$/);
    fs.writeFileSync(path.join(root, 'scripts', 'build.js'), 'second');
    const after = createReleaseManifest(args);
    assert.notEqual(after.inputs['scripts/build.js'].sha256, first.inputs['scripts/build.js'].sha256);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('manifest verification detects changed, added or removed inputs and assets', () => {
  const { verifyReleaseManifest } = require('../scripts/lib/release-manifest');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zd-manifest-verify-'));
  try {
    fs.mkdirSync(path.join(root, 'scripts'));
    fs.writeFileSync(path.join(root, 'scripts/input'), 'first');
    fs.writeFileSync(path.join(root, 'output'), 'result');
    const manifest = createReleaseManifest({
      root,
      inputs: ['scripts'],
      optional: ['optional'],
      assets: ['output'],
      commit: 'abc',
      nodeVersion: 'v24',
      toolVersions: {},
    });
    assert.doesNotThrow(() => verifyReleaseManifest(root, manifest));
    fs.writeFileSync(path.join(root, 'scripts/new'), 'new');
    assert.throws(() => verifyReleaseManifest(root, manifest), /manifest/i);
    fs.unlinkSync(path.join(root, 'scripts/new'));
    fs.writeFileSync(path.join(root, 'output'), 'changed');
    assert.throws(() => verifyReleaseManifest(root, manifest), /manifest/i);
    fs.unlinkSync(path.join(root, 'output'));
    assert.throws(() => verifyReleaseManifest(root, manifest), /manifest/i);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('release refuses inputs changed between build preparation and preflight', () => {
  const { assertReleaseInputsUnchanged } = require('../scripts/lib/release-manifest');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zd-release-inputs-'));
  try {
    fs.mkdirSync(path.join(root, 'scripts'));
    fs.writeFileSync(path.join(root, 'scripts/a'), 'first');
    const options = {
      root,
      inputs: ['scripts'],
      optional: ['optional'],
      assets: [],
      commit: 'abc',
      nodeVersion: 'v24',
      toolVersions: {},
    };
    const before = createReleaseManifest(options);
    assert.doesNotThrow(() => assertReleaseInputsUnchanged(before, createReleaseManifest(options)));
    fs.writeFileSync(path.join(root, 'scripts/a'), 'new');
    assert.throws(() => assertReleaseInputsUnchanged(before, createReleaseManifest(options)), /inputs changed/i);
    fs.writeFileSync(path.join(root, 'scripts/a'), 'first');
    assert.throws(
      () => assertReleaseInputsUnchanged(before, { ...createReleaseManifest(options), commit: 'changed' }),
      /inputs changed/i
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a file the build writes into an input folder is not a changed input, and a refusal names the changed file', () => {
  const { assertReleaseInputsUnchanged } = require('../scripts/lib/release-manifest');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zd-release-generated-'));
  try {
    const source = path.join(root, 'zd-extension/db_src');
    fs.mkdirSync(source, { recursive: true });
    fs.writeFileSync(path.join(source, 'vnedict.json'), '[]');
    const take = () =>
      createReleaseManifest({
        root,
        inputs: ['zd-extension/db_src'],
        optional: [],
        assets: [],
        commit: 'abc',
        nodeVersion: 'v24',
        toolVersions: {},
      });
    const before = take();
    for (const text of ['left by an earlier build', 'written by this build']) {
      fs.writeFileSync(path.join(source, 'popup_local_dictionary.json'), text);
      fs.writeFileSync(path.join(source, '.DS_Store'), text);
      assert.doesNotThrow(() => assertReleaseInputsUnchanged(before, take()));
    }
    fs.writeFileSync(path.join(source, 'vnedict.json'), '[1]');
    assert.throws(
      () => assertReleaseInputsUnchanged(before, take()),
      /\(inputs: zd-extension\/db_src\/vnedict\.json\)/
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
