'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const repoRoot = path.resolve(__dirname, '..');

const {
  METADATA_SCHEMA_VERSION,
  buildMetadata,
  groupEntries,
  mergeUserNomEntriesIntoEntries,
  serializeRuntimeDictionary,
  validateEntry,
} = require('../scripts/build-extension-vnedict-json');
const {
  ERRORS,
  STATES,
  RuntimeError,
  createCoordinator,
  createDexieAdapter,
  parseDictionary,
  validateMetadata,
} = require('../zd-extension/js/zd-dictionary-runtime');
const {
  FRAME_BOUNDS,
  PROTOCOL_VERSION,
  bindFramePort,
  clampDimensions,
  validateFrameMessage,
  validateInitEvent,
  validateParentMessage,
} = require('../zd-extension/js/zd-popup-protocol');
const zdWords = require('../zd-extension/js/zd-words');
const { createLatestTask, runWhenReady } = require('../zd-extension/js/zd-browser-runtime');

test('runtime dictionary builder emits deterministic compact bytes and exact metadata', () => {
  const entries = groupEntries([
    { vn: 'xin chào', en: [{ def: 'hello', pos: 'int' }] },
    { vn: 'chó', en: [{ def: 'dog', pos: '' }] },
  ]);
  const bytes = serializeRuntimeDictionary(entries);
  const again = serializeRuntimeDictionary(entries);
  const metadata = buildMetadata(bytes);

  assert.equal(bytes, again);
  assert.equal(bytes, JSON.stringify(entries));
  assert.deepEqual(metadata, {
    schemaVersion: METADATA_SCHEMA_VERSION,
    revision: crypto.createHash('sha256').update(bytes).digest('hex'),
    entryCount: 2,
    payload: `vnedict.${crypto.createHash('sha256').update(bytes).digest('hex')}.json`,
  });
});

test('runtime dictionary revision changes when content changes', () => {
  const before = serializeRuntimeDictionary(groupEntries([{ vn: 'chó', en: [{ def: 'dog', pos: '' }] }]));
  const after = serializeRuntimeDictionary(groupEntries([{ vn: 'chó', en: [{ def: 'hound', pos: '' }] }]));

  assert.notEqual(buildMetadata(before).revision, buildMetadata(after).revision);
});

test('runtime dictionary builder rejects malformed grouped rows before writing', () => {
  assert.throws(
    () => serializeRuntimeDictionary([{ key: 'chó', headwords: ['chó'], en: [{ def: 3, pos: '' }] }]),
    TypeError
  );
  assert.throws(() => serializeRuntimeDictionary([{ vn: 'chó', en: [] }]), TypeError);
});

test('groupEntries preserves both display variants on a capitalization collision', () => {
  const groups = groupEntries([
    { vn: 'Ba Lê', en: [{ def: 'Paris (proper name)', pos: 'n' }] },
    { vn: 'ba lê', en: [{ def: 'ballet', pos: 'n' }] },
  ]);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].headwords, ['Ba Lê', 'ba lê']);
  assert.deepEqual(groups[0].en, [
    { def: 'Paris (proper name)', pos: 'n' },
    { def: 'ballet', pos: 'n', headword: 'ba lê' },
  ]);
});

test('a failed metadata publication leaves the previous matching dictionary/metadata pair intact', () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'zoopdog-runtime-publish-'));
  const dictionaryPath = path.join(dir, 'vnedict.json');
  const metadataPath = path.join(dir, 'vnedict.meta.json');
  const { atomicWrite } = require('../scripts/lib/fsutil');
  const { publishDictionaryAndMetadata } = require('../scripts/build-extension-vnedict-json');

  const previousBytes = serializeRuntimeDictionary(groupEntries([{ vn: 'chó', en: [{ def: 'dog', pos: '' }] }]));
  const previousMetadata = `${JSON.stringify({ schemaVersion: 1, revision: 'old', entryCount: 1 }, null, 2)}\n`;
  atomicWrite(dictionaryPath, previousBytes);
  atomicWrite(metadataPath, previousMetadata);

  const nextBytes = serializeRuntimeDictionary(groupEntries([{ vn: 'mèo', en: [{ def: 'cat', pos: '' }] }]));
  const nextMetadata = `${JSON.stringify({ schemaVersion: 1, revision: 'new', entryCount: 1 }, null, 2)}\n`;
  let calls = 0;
  const failOnSecondWrite = (target, content) => {
    calls += 1;
    if (calls === 2) throw new Error('injected publication failure');
    atomicWrite(target, content);
  };

  assert.throws(
    () =>
      publishDictionaryAndMetadata(dictionaryPath, nextBytes, metadataPath, nextMetadata, { write: failOnSecondWrite }),
    /injected publication failure/
  );

  assert.equal(fs.readFileSync(dictionaryPath, 'utf8'), previousBytes);
  assert.equal(fs.readFileSync(metadataPath, 'utf8'), previousMetadata);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a failed metadata publication with no prior dictionary leaves neither file behind', () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'zoopdog-runtime-publish-'));
  const dictionaryPath = path.join(dir, 'vnedict.json');
  const metadataPath = path.join(dir, 'vnedict.meta.json');
  const { publishDictionaryAndMetadata } = require('../scripts/build-extension-vnedict-json');

  const bytes = serializeRuntimeDictionary(groupEntries([{ vn: 'mèo', en: [{ def: 'cat', pos: '' }] }]));
  const metadata = `${JSON.stringify({ schemaVersion: 1, revision: 'new', entryCount: 1 }, null, 2)}\n`;
  const failingWrite = (target, content) => {
    if (target === metadataPath) throw new Error('injected publication failure');
    fs.writeFileSync(target, content);
  };

  assert.throws(
    () => publishDictionaryAndMetadata(dictionaryPath, bytes, metadataPath, metadata, { write: failingWrite }),
    /injected publication failure/
  );

  assert.equal(fs.existsSync(dictionaryPath), false);
  assert.equal(fs.existsSync(metadataPath), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

// The hand-maintained entries are the authority on a term's Chu Nom, and the extension is
// the surface that reads `zd-extension/js/vnedict.json` -- so they have to reach it the same
// way they already reach both userscripts.
test('the extension build merges hand-maintained Nom into an existing headword', () => {
  const entries = [{ vn: 'đúng lúc', en: [{ def: 'at the right time', pos: '' }] }];

  const merged = mergeUserNomEntriesIntoEntries(entries, [
    { vi: 'đúng lúc', key: 'đúng lúc', nom: ['中𣅶'], explain: ['At the right time'] },
  ]);

  assert.equal(merged, 1);
  assert.equal(entries.length, 1);
  assert.deepEqual(
    entries[0].en.map((item) => item.def),
    ['中𣅶', 'at the right time', 'At the right time']
  );
  validateEntry(entries[0], 0);
});

test('the extension build creates an entry for a headword the dictionary never listed', () => {
  const entries = [{ vn: 'chó', en: [{ def: 'dog', pos: '' }] }];

  const merged = mergeUserNomEntriesIntoEntries(entries, [
    { vi: 'Thượng Quan', key: 'thượng quan', nom: ['上官'], explain: ['Shangguan'] },
  ]);

  assert.equal(merged, 1);
  assert.deepEqual(entries[1], {
    vn: 'Thượng Quan',
    en: [
      { def: '上官', pos: '' },
      { def: 'Shangguan', pos: '' },
    ],
  });
  validateEntry(entries[1], 1);
});

test('the extension build never duplicates a rendering the dictionary already carries', () => {
  const entries = [
    {
      vn: 'ba',
      en: [
        { def: '𠀧', pos: '' },
        { def: 'three', pos: '' },
      ],
    },
  ];

  const merged = mergeUserNomEntriesIntoEntries(entries, [{ vi: 'ba', key: 'ba', nom: ['𠀧'], explain: ['three'] }]);

  assert.equal(merged, 0);
  assert.deepEqual(
    entries[0].en.map((item) => item.def),
    ['𠀧', 'three']
  );
});

test('the extension build hoists a hand-maintained rendering already present later', () => {
  const entries = [
    {
      vn: 'câu',
      en: [
        { def: '勾', pos: '' },
        { def: '句', pos: '' },
        { def: 'sentence', pos: '' },
      ],
    },
  ];

  const merged = mergeUserNomEntriesIntoEntries(entries, [{ vi: 'câu', key: 'câu', nom: ['句'], explain: [] }]);

  assert.equal(merged, 1);
  assert.deepEqual(
    entries[0].en.map((item) => item.def),
    ['句', '勾', 'sentence']
  );
});

test('the extension build applies a hand-maintained override to every duplicate headword row', () => {
  const entries = [
    {
      vn: 'hoa',
      en: [
        { def: '花|華', pos: '' },
        { def: 'flower', pos: '' },
      ],
    },
    {
      vn: 'Hoa',
      en: [
        { def: '化', pos: '' },
        { def: 'to transform', pos: '' },
      ],
    },
  ];

  mergeUserNomEntriesIntoEntries(entries, [{ vi: 'hoa', key: 'hoa', nom: ['華'], explain: [] }]);

  assert.deepEqual(
    entries.map((entry) => entry.en[0].def),
    ['華', '華']
  );
});

test('the repository runtime dictionary carries the hand-maintained entries', () => {
  require('./helpers/ensure-built').ensureRuntimeDictionaryBuilt();
  const repoPaths = require('../scripts/lib/paths');
  const { readUserNomEntries } = require('../scripts/user-nom-entries');
  const userEntries = readUserNomEntries(repoPaths.absolute.userNomEntries);
  const runtime = JSON.parse(fs.readFileSync(repoPaths.absolute.runtimeDictionary, 'utf8'));

  const byKey = new Map();
  for (const entry of runtime) {
    if (!byKey.has(entry.key)) {
      byKey.set(entry.key, new Set());
    }
    for (const item of entry.en) {
      byKey.get(entry.key).add(item.def);
    }
  }

  const missing = userEntries.filter((entry) => {
    const definitions = byKey.get(entry.key);
    return !definitions || !entry.nom.every((nom) => definitions.has(nom));
  });

  assert.deepEqual(
    missing.map((entry) => entry.vi),
    []
  );
});

function fixtureBytes(definition = 'dog') {
  return JSON.stringify(groupEntries([{ vn: 'chó', en: [{ def: definition, pos: '' }] }]));
}

function fixtureMetadata(bytes = fixtureBytes()) {
  return {
    schemaVersion: METADATA_SCHEMA_VERSION,
    revision: crypto.createHash('sha256').update(bytes).digest('hex'),
    entryCount: 1,
  };
}

function createAdapter({ metadata = null, entries = [] } = {}) {
  const state = { metadata, entries: structuredClone(entries), replacements: 0 };
  return {
    state,
    async readState() {
      return { metadata: state.metadata, entryCount: state.entries.length };
    },
    async replace(nextEntries, nextMetadata) {
      state.entries = structuredClone(nextEntries);
      state.metadata = structuredClone(nextMetadata);
      state.replacements += 1;
    },
  };
}

test('runtime metadata and payload validators reject wrong schema, count and entry shape', () => {
  const bytes = fixtureBytes();
  assert.deepEqual(validateMetadata(fixtureMetadata(bytes)), fixtureMetadata(bytes));
  assert.throws(
    () => validateMetadata({ ...fixtureMetadata(bytes), schemaVersion: 1 }),
    (error) => error instanceof RuntimeError && error.code === ERRORS.METADATA_INVALID.code
  );
  assert.throws(
    () => parseDictionary(bytes, { ...fixtureMetadata(bytes), entryCount: 2 }),
    (error) => error instanceof RuntimeError && error.code === ERRORS.PAYLOAD_INVALID.code
  );
  assert.throws(
    () => parseDictionary('[{"vn":"chó","en":[{"def":3,"pos":""}]}]', fixtureMetadata(bytes)),
    (error) => error instanceof RuntimeError && error.code === ERRORS.PAYLOAD_INVALID.code
  );
  assert.throws(
    () => parseDictionary('[{"vn":"chó","en":[]}]', fixtureMetadata(bytes)),
    (error) => error instanceof RuntimeError && error.code === ERRORS.PAYLOAD_INVALID.code,
    'the old per-headword {vn, en} shape must never be accepted as a grouped row'
  );
});

test('coordinator skips payload replacement only for internally current data', async () => {
  const bytes = fixtureBytes();
  const metadata = fixtureMetadata(bytes);
  const adapter = createAdapter({ metadata, entries: JSON.parse(bytes) });
  let dictionaryFetches = 0;
  const coordinator = createCoordinator({
    adapter,
    fetchMetadata: async () => metadata,
    fetchDictionaryText: async () => {
      dictionaryFetches += 1;
      return bytes;
    },
    digest: async () => metadata.revision,
  });

  const result = await coordinator.ensureReady();
  assert.equal(result.state, STATES.READY_CURRENT);
  assert.equal(dictionaryFetches, 0);
  assert.equal(adapter.state.replacements, 0);
});

test('metadata-less rows refresh once and a forced reload refreshes current rows', async () => {
  const bytes = fixtureBytes();
  const metadata = fixtureMetadata(bytes);
  const adapter = createAdapter({ entries: JSON.parse(bytes) });
  const coordinator = createCoordinator({
    adapter,
    fetchMetadata: async () => metadata,
    fetchDictionaryText: async () => bytes,
    digest: async () => metadata.revision,
  });

  assert.equal((await coordinator.ensureReady()).state, STATES.READY_REFRESHED);
  assert.equal(adapter.state.replacements, 1);
  assert.equal((await coordinator.ensureReady({ force: true })).state, STATES.READY_REFRESHED);
  assert.equal(adapter.state.replacements, 2);
});

test('coordinator coalesces concurrent readiness calls into one replacement', async () => {
  const bytes = fixtureBytes();
  const metadata = fixtureMetadata(bytes);
  const adapter = createAdapter();
  let resolveDictionary;
  const dictionary = new Promise((resolve) => {
    resolveDictionary = resolve;
  });
  const coordinator = createCoordinator({
    adapter,
    fetchMetadata: async () => metadata,
    fetchDictionaryText: async () => dictionary,
    digest: async () => metadata.revision,
  });

  const first = coordinator.ensureReady();
  const second = coordinator.ensureReady();
  resolveDictionary(bytes);
  const [firstResult, secondResult] = await Promise.all([first, second]);
  assert.equal(firstResult.state, STATES.READY_REFRESHED);
  assert.deepEqual(secondResult, firstResult);
  assert.equal(adapter.state.replacements, 1);
});

test('a force request during an in-flight ordinary call still forces exactly one replacement', async () => {
  const bytes = fixtureBytes();
  const metadata = fixtureMetadata(bytes);
  const adapter = createAdapter({ metadata, entries: JSON.parse(bytes) });
  let resolveMetadata;
  const metadataPromise = new Promise((resolve) => {
    resolveMetadata = resolve;
  });
  const coordinator = createCoordinator({
    adapter,
    fetchMetadata: async () => metadataPromise,
    fetchDictionaryText: async () => bytes,
    digest: async () => metadata.revision,
  });

  // The installed row is already current, so an ordinary call alone would resolve to
  // `ready-current` and never touch the adapter.
  const ordinary = coordinator.ensureReady();
  const forced = coordinator.ensureReady({ force: true });
  const forcedAgain = coordinator.ensureReady({ force: true });
  assert.equal(forced, forcedAgain, 'concurrent force requests coalesce into one queued run');

  resolveMetadata(metadata);
  const [ordinaryResult, forcedResult] = await Promise.all([ordinary, forced]);

  assert.equal(ordinaryResult.state, STATES.READY_CURRENT);
  assert.equal(forcedResult.state, STATES.READY_REFRESHED);
  assert.equal(adapter.state.replacements, 1);
});

test('refresh failure preserves validated prior data as stale and performs no replacement', async () => {
  const oldBytes = fixtureBytes('old dog');
  const oldMetadata = fixtureMetadata(oldBytes);
  const adapter = createAdapter({ metadata: oldMetadata, entries: JSON.parse(oldBytes) });
  const coordinator = createCoordinator({
    adapter,
    fetchMetadata: async () => fixtureMetadata(fixtureBytes('new dog')),
    fetchDictionaryText: async () => {
      throw new Error('offline');
    },
    digest: async () => 'unused',
  });

  const result = await coordinator.ensureReady();
  assert.equal(result.state, STATES.READY_STALE);
  assert.equal(result.error.code, ERRORS.PAYLOAD_FETCH.code);
  assert.match(result.error.remedy, /retry/i);
  assert.equal(adapter.state.replacements, 0);
  assert.deepEqual(adapter.state.entries, JSON.parse(oldBytes));
});

test('first-run failure is unavailable with a stable remedy', async () => {
  const adapter = createAdapter();
  const coordinator = createCoordinator({
    adapter,
    fetchMetadata: async () => {
      throw new Error('offline');
    },
    fetchDictionaryText: async () => fixtureBytes(),
    digest: async () => 'unused',
  });

  const result = await coordinator.ensureReady();
  assert.equal(result.state, STATES.UNAVAILABLE);
  assert.equal(result.error.code, ERRORS.METADATA_FETCH.code);
  assert.match(result.error.remedy, /retry/i);
});

test('digest mismatch blocks replacement while no-digest mode is explicit', async () => {
  const bytes = fixtureBytes();
  const metadata = fixtureMetadata(bytes);
  const rejectedAdapter = createAdapter();
  const rejected = createCoordinator({
    adapter: rejectedAdapter,
    fetchMetadata: async () => metadata,
    fetchDictionaryText: async () => bytes,
    digest: async () => '0'.repeat(64),
  });
  const rejectedResult = await rejected.ensureReady();
  assert.equal(rejectedResult.error.code, ERRORS.DIGEST_MISMATCH.code);
  assert.equal(rejectedAdapter.state.replacements, 0);

  const reducedAdapter = createAdapter();
  const immutableMetadata = { ...metadata, payload: `vnedict.${metadata.revision}.json` };
  const reduced = createCoordinator({
    adapter: reducedAdapter,
    fetchMetadata: async () => immutableMetadata,
    fetchDictionaryText: async () => bytes,
    digest: null,
  });
  const reducedResult = await reduced.ensureReady();
  assert.equal(reducedResult.state, STATES.READY_REFRESHED);
  assert.equal(reducedResult.verification, 'shape-and-count');
});

test('legacy mutable payload is not installed when digest verification is unavailable', async () => {
  const oldBytes = fixtureBytes('old');
  const changedBytes = fixtureBytes('new');
  const adapter = createAdapter();
  const coordinator = createCoordinator({
    adapter,
    fetchMetadata: async () => fixtureMetadata(oldBytes),
    fetchDictionaryText: async () => changedBytes,
    digest: null,
  });
  const result = await coordinator.ensureReady();
  assert.equal(result.state, STATES.UNAVAILABLE);
  assert.equal(result.error.code, ERRORS.DIGEST_UNAVAILABLE.code);
  assert.equal(adapter.state.replacements, 0);
});

// Task 4.3: an installed row still carrying schema-1 metadata (one row per source headword,
// {vn, en}, no `key`/`headwords`) must never be treated as current -- it always triggers a
// full replace rather than mixing schemas in the same table.
test('a schema-1 installed database always upgrades to a schema-2 grouped replace', async () => {
  const bytes = fixtureBytes();
  const metadata = fixtureMetadata(bytes);
  const legacyMetadata = { schemaVersion: 1, revision: metadata.revision, entryCount: 1 };
  const adapter = createAdapter({
    metadata: legacyMetadata,
    entries: [{ vn: 'chó', en: [{ def: 'dog', pos: '' }] }],
  });
  const coordinator = createCoordinator({
    adapter,
    fetchMetadata: async () => metadata,
    fetchDictionaryText: async () => bytes,
    digest: async () => metadata.revision,
  });

  const result = await coordinator.ensureReady();
  assert.equal(result.state, STATES.READY_REFRESHED);
  assert.equal(adapter.state.replacements, 1);
  assert.deepEqual(adapter.state.entries, JSON.parse(bytes));
  assert.equal(adapter.state.metadata.schemaVersion, METADATA_SCHEMA_VERSION);
});

// Task 4.3: a collision lookup round-trips every headword and every tagged sense through the
// exact wire format (JSON bytes + metadata) the coordinator validates.
test('a normalized-key collision survives validation with every headword and tagged sense', async () => {
  const groups = groupEntries([
    { vn: 'Ba Lê', en: [{ def: 'Paris (proper name)', pos: 'n' }] },
    { vn: 'ba lê', en: [{ def: 'ballet', pos: 'n' }] },
  ]);
  const bytes = serializeRuntimeDictionary(groups);
  const metadata = buildMetadata(bytes);
  const adapter = createAdapter();
  const coordinator = createCoordinator({
    adapter,
    fetchMetadata: async () => metadata,
    fetchDictionaryText: async () => bytes,
    digest: async () => metadata.revision,
  });

  const result = await coordinator.ensureReady();
  assert.equal(result.state, STATES.READY_REFRESHED);
  assert.equal(adapter.state.entries.length, 1);
  const [entry] = adapter.state.entries;
  assert.deepEqual(entry.headwords, ['Ba Lê', 'ba lê']);
  assert.deepEqual(entry.en, [
    { def: 'Paris (proper name)', pos: 'n' },
    { def: 'ballet', pos: 'n', headword: 'ba lê' },
  ]);
});

// Task 4.3: an ordinary (non-colliding) lookup carries exactly one headword and no `headword`
// tag on any sense.
test('an ordinary lookup carries one headword and no redundant sense tags', async () => {
  const groups = groupEntries([{ vn: 'nhà', en: [{ def: 'house', pos: 'n' }] }]);
  const bytes = serializeRuntimeDictionary(groups);
  const metadata = buildMetadata(bytes);
  const adapter = createAdapter();
  const coordinator = createCoordinator({
    adapter,
    fetchMetadata: async () => metadata,
    fetchDictionaryText: async () => bytes,
    digest: async () => metadata.revision,
  });

  await coordinator.ensureReady();
  assert.deepEqual(adapter.state.entries, [{ key: 'nhà', headwords: ['nhà'], en: [{ def: 'house', pos: 'n' }] }]);
});

// Task 4.3: the extension runtime builder and the popup-userscript builder must resolve the
// same normalized-key collision to the same headwords and the same senses -- they both call
// scripts/lib/dictionary-identity.js's groupEntries rather than keeping separate merge logic.
test('the extension and popup-userscript builders agree on a collision fixture', () => {
  const { buildDictionary } = require('../scripts/build-popupdict-userscript');
  const fixture = [
    { vn: 'Ba Lê', en: [{ def: 'Paris (proper name)', pos: 'n' }] },
    { vn: 'ba lê', en: [{ def: 'ballet', pos: 'n' }] },
  ];

  const extensionGroups = groupEntries(fixture);
  const { dictionary: popupDictionary } = buildDictionary(fixture);

  assert.equal(extensionGroups.length, 1);
  const [extensionGroup] = extensionGroups;
  const [[popupHeadwords, popupSenses]] = popupDictionary[extensionGroup.key];

  assert.deepEqual(popupHeadwords, extensionGroup.headwords);
  assert.deepEqual(
    popupSenses.map(([def, pos, headword]) => (headword ? { def, pos, headword } : { def, pos })),
    extensionGroup.en
  );
});

test('both dictionary consumers retain distinct POS when an untagged sense bridges them', () => {
  const { buildDictionary } = require('../scripts/build-popupdict-userscript');
  const source = [
    {
      vn: 'đọc',
      en: [
        { def: 'read', pos: 'noun' },
        { def: 'read', pos: 'verb' },
        { def: 'read', pos: '' },
      ],
    },
  ];
  const [website] = groupEntries(source);
  const [[headwords, senses]] = buildDictionary(source).dictionary['đọc'];
  assert.deepEqual(headwords, website.headwords);
  assert.deepEqual(
    senses,
    website.en.map(({ def, pos }) => [def, pos])
  );
  assert.deepEqual(senses, [
    ['read', 'noun'],
    ['read', 'verb'],
  ]);
});

function createFakeDexie({ entries, metadata, failBulkAdd = false }) {
  let rows = structuredClone(entries);
  let record = metadata ? { ...metadata, key: 'dictionary' } : undefined;
  const entriesTable = {
    async count() {
      return rows.length;
    },
    async clear() {
      rows = [];
    },
    async bulkAdd(nextRows) {
      if (failBulkAdd) throw new Error('controlled bulk failure');
      rows.push(...structuredClone(nextRows));
    },
  };
  const metadataTable = {
    async get() {
      return record;
    },
    async put(nextRecord) {
      record = structuredClone(nextRecord);
    },
  };
  return {
    entries: entriesTable,
    metadata: metadataTable,
    snapshot() {
      return { entries: structuredClone(rows), metadata: structuredClone(record) };
    },
    async transaction(_mode, _entries, _metadata, operation) {
      const before = this.snapshot();
      try {
        return await operation();
      } catch (error) {
        rows = before.entries;
        record = before.metadata;
        throw error;
      }
    },
  };
}

test('Dexie adapter replaces entries and metadata atomically', async () => {
  const oldBytes = fixtureBytes('old dog');
  const oldMetadata = fixtureMetadata(oldBytes);
  const nextBytes = fixtureBytes('new dog');
  const nextMetadata = fixtureMetadata(nextBytes);
  const db = createFakeDexie({
    entries: JSON.parse(oldBytes),
    metadata: oldMetadata,
    failBulkAdd: true,
  });
  const adapter = createDexieAdapter(db);

  await assert.rejects(() => adapter.replace(JSON.parse(nextBytes), nextMetadata), /controlled bulk failure/);
  assert.deepEqual(db.snapshot(), {
    entries: JSON.parse(oldBytes),
    metadata: { ...oldMetadata, key: 'dictionary' },
  });
});

test('website source and generated page load dictionary runtime before popup logic', () => {
  for (const relativePath of ['popupdict.pug', 'popupdict.html']) {
    const source = fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
    const runtime = source.indexOf('zd-extension/js/zd-dictionary-runtime.js');
    const popup = source.indexOf('js/popupdict.js');
    assert.notEqual(runtime, -1, relativePath);
    assert.ok(runtime < popup, relativePath);
    assert.match(source, /dictionary-status/u, relativePath);
  }
  const popupSource = fs.readFileSync(path.join(repoRoot, 'js/popupdict.js'), 'utf8');
  assert.match(popupSource, /new Dexie\(['"]zoopdog-website-dictionary['"]\)/u);
  assert.match(popupSource, /db\.version\(1\)\.stores\([\s\S]*metadata:\s*['"]&key['"]/u);
  assert.match(popupSource, /zdDictionaryRuntime\.createCoordinator/u);
  assert.match(popupSource, /location\.protocol\s*===\s*['"]file:['"]/u);
  assert.match(popupSource, /new XMLHttpRequest\(\)/u);
  assert.match(popupSource, /dialect-menu[\s\S]*addEventListener\(['"]change['"]/u);
});

function validResults() {
  return [{ key: 'chó', headwords: ['chó'], en: [{ def: 'dog', pos: 'noun' }] }];
}

test('popup protocol accepts only closed, bounded parent messages', () => {
  assert.equal(
    validateParentMessage({
      version: PROTOCOL_VERSION,
      type: 'populate',
      dialect: 'hanoi',
      results: validResults(),
    }),
    true
  );
  assert.equal(validateParentMessage({ version: PROTOCOL_VERSION, type: 'lock' }), true);
  assert.equal(validateParentMessage({ version: PROTOCOL_VERSION, type: 'unlock' }), true);
  assert.equal(validateParentMessage({ version: 99, type: 'lock' }), false);
  assert.equal(
    validateParentMessage({ version: PROTOCOL_VERSION, type: 'populate', dialect: 'x', results: validResults() }),
    false
  );
  assert.equal(
    validateParentMessage({
      version: PROTOCOL_VERSION,
      type: 'populate',
      dialect: 'hanoi',
      results: Array(101).fill(validResults()[0]),
    }),
    false
  );
  assert.equal(validateParentMessage({ version: PROTOCOL_VERSION, type: 'lock', payload: 'no' }), false);
});

test('popup protocol validates and clamps frame dimensions', () => {
  assert.equal(
    validateFrameMessage({
      version: PROTOCOL_VERSION,
      type: 'resize',
      dimensions: { height: 120, width: 240, verticalPadding: 10, horizontalPadding: 10 },
    }),
    true
  );
  assert.equal(validateFrameMessage({ version: PROTOCOL_VERSION, type: 'toggle-lock' }), true);
  for (const bad of [-1, Infinity, NaN, '12', undefined]) {
    assert.equal(
      validateFrameMessage({
        version: PROTOCOL_VERSION,
        type: 'resize',
        dimensions: { height: bad, width: 20, verticalPadding: 0, horizontalPadding: 0 },
      }),
      false
    );
  }
  assert.deepEqual(clampDimensions({ height: 10000, width: 10000, verticalPadding: 50, horizontalPadding: 50 }), {
    height: FRAME_BOUNDS.maxHeight,
    width: FRAME_BOUNDS.maxWidth,
  });
});

test('popup initializer requires the parent source, protocol version and one transferred port', () => {
  const parent = {};
  const port = { postMessage() {} };
  assert.equal(
    validateInitEvent(
      {
        source: parent,
        data: { type: 'zd:init', version: PROTOCOL_VERSION },
        ports: [port],
      },
      parent
    ),
    port
  );
  assert.equal(
    validateInitEvent({ source: {}, data: { type: 'zd:init', version: PROTOCOL_VERSION }, ports: [port] }, parent),
    null
  );
  assert.equal(
    validateInitEvent({ source: parent, data: { type: 'populate', version: PROTOCOL_VERSION }, ports: [port] }, parent),
    null
  );
  assert.equal(
    validateInitEvent({ source: parent, data: { type: 'zd:init', version: PROTOCOL_VERSION }, ports: [] }, parent),
    null
  );
});

test('frame port binder accepts one initializer, ignores ambient traffic and closes its session', () => {
  const listeners = new Set();
  const target = {
    addEventListener(type, listener) {
      if (type === 'message') listeners.add(listener);
    },
    removeEventListener(type, listener) {
      if (type === 'message') listeners.delete(listener);
    },
    dispatch(event) {
      for (const listener of [...listeners]) listener(event);
    },
  };
  const parent = {};
  const messages = [];
  function fakePort(name) {
    return {
      name,
      closed: false,
      postMessage() {},
      start() {},
      close() {
        this.closed = true;
      },
    };
  }
  const first = fakePort('first');
  const second = fakePort('second');
  const binding = bindFramePort(target, parent, (message) => messages.push(message));

  target.dispatch({ source: parent, data: { type: 'populate', version: PROTOCOL_VERSION }, ports: [first] });
  assert.equal(binding.getPort(), null);
  target.dispatch({ source: parent, data: { type: 'zd:init', version: PROTOCOL_VERSION }, ports: [first] });
  assert.equal(binding.getPort(), first);
  target.dispatch({ source: parent, data: { type: 'zd:init', version: PROTOCOL_VERSION }, ports: [second] });
  assert.equal(binding.getPort(), first);
  first.onmessage({ data: { type: 'lock' } });
  assert.deepEqual(messages, [{ type: 'lock' }]);
  binding.close();
  assert.equal(first.closed, true);
  assert.equal(binding.getPort(), null);
});

test('Handlebars popup template escapes dictionary-controlled markup', () => {
  const Handlebars = require('../zd-extension/js/lib/handlebars.min.js');
  const templateSource = fs.readFileSync(path.join(repoRoot, 'zd-extension/frame.pug'), 'utf8');
  assert.doesNotMatch(templateSource, /\{\{\{/u);
  const rendered = Handlebars.compile('{{vn}} {{def}}')({ vn: '<img src=x>', def: '<script>x</script>' });
  assert.equal(rendered, '&lt;img src&#x3D;x&gt; &lt;script&gt;x&lt;/script&gt;');
});

test('popup endpoints use one-time MessageChannel transport and one frame source', () => {
  const showframe = fs.readFileSync(path.join(repoRoot, 'zd-extension/js/showframe.js'), 'utf8');
  const frame = fs.readFileSync(path.join(repoRoot, 'zd-extension/js/frame.js'), 'utf8');
  const protocol = fs.readFileSync(path.join(repoRoot, 'zd-extension/js/zd-popup-protocol.js'), 'utf8');
  const pug = fs.readFileSync(path.join(repoRoot, 'zd-extension/frame.pug'), 'utf8');
  const html = fs.readFileSync(path.join(repoRoot, 'zd-extension/frame.html'), 'utf8');

  assert.match(showframe, /new MessageChannel\(\)/u);
  assert.match(showframe, /setAttribute\(['"]sandbox['"],\s*['"]allow-scripts['"]\)/u);
  assert.match(showframe, /this\.dialect\s*=\s*['"]hanoi['"]/u);
  assert.match(showframe, /postMessage\([\s\S]*zd:init[\s\S]*\[channel\.port2\]/u);
  assert.doesNotMatch(showframe, /addEventListener\(['"]message/u);
  assert.match(protocol, /event\.ports\[0\]/u);
  assert.match(protocol, /removeEventListener\(['"]message/u);
  assert.match(frame, /bindFramePort\(window, window\.parent/u);
  assert.doesNotMatch(frame, /window\.postMessage\(\{type:\s*['"]toggle-lock/u);
  assert.match(pug, /script\(src=["']js\/zd-popup-protocol\.js["'], defer\)/u);
  assert.match(pug, /script\(src=["']js\/frame\.js["'], defer\)/u);
  assert.doesNotMatch(pug, /const sendSize|window\.addEventListener/u);
  assert.match(html, /src="js\/zd-popup-protocol\.js"/u);
  assert.match(html, /src="js\/frame\.js"/u);
});

test('ready-state initializer runs once before or after DOM readiness', () => {
  let loadingListener;
  const loadingDocument = {
    readyState: 'loading',
    addEventListener(type, listener, options) {
      assert.equal(type, 'DOMContentLoaded');
      assert.deepEqual(options, { once: true });
      loadingListener = listener;
    },
  };
  let loadingCalls = 0;
  const start = runWhenReady(loadingDocument, () => {
    loadingCalls += 1;
  });
  assert.equal(loadingCalls, 0);
  loadingListener();
  loadingListener();
  start();
  assert.equal(loadingCalls, 1);

  let readyCalls = 0;
  runWhenReady({ readyState: 'interactive' }, () => {
    readyCalls += 1;
  });
  assert.equal(readyCalls, 1);
});

test('latest-task epochs reject stale and invalidated async work', () => {
  const tasks = createLatestTask();
  const first = tasks.begin();
  const second = tasks.begin();
  assert.equal(tasks.isCurrent(first), false);
  assert.equal(tasks.isCurrent(second), true);
  tasks.invalidate();
  assert.equal(tasks.isCurrent(second), false);
});

test('browser entry points initialize additively and lookup sources use epochs', () => {
  const firstPartySources = ['js/popupdict.js', 'js/zd-pron.js', 'zd-extension/js/zd-pronguide.js'];
  for (const relativePath of firstPartySources) {
    const source = fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
    assert.doesNotMatch(source, /window\.onload\s*=/u, relativePath);
    assert.match(source, /zdBrowserRuntime\.runWhenReady/u, relativePath);
  }
  for (const relativePath of ['js/popupdict.js']) {
    const source = fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
    assert.match(source, /createLatestTask\(\)/u, relativePath);
    assert.match(source, /isCurrent\(/u, relativePath);
    assert.match(source, /invalidate\(\)/u, relativePath);
    assert.match(source, /oldWord\s*=\s*null/u, relativePath);
    assert.match(source, /popup\.onToggleLock/u, relativePath);
    assert.match(source, /await\s+(?:window|self)\.popup\.inject\(\)[\s\S]*isCurrent\(/u, relativePath);
    const invalidOriginGuard = source.indexOf('if (!origin || !origin.word || !');
    assert.notEqual(invalidOriginGuard, -1, relativePath);
    assert.match(source.slice(invalidOriginGuard, invalidOriginGuard + 300), /invalidateLookup\(\)/u, relativePath);
  }
});

test('browser runtime helper loads before every consumer', () => {
  const pages = [
    ['popupdict.pug', 'js/popupdict.js'],
    ['pronunciation.pug', 'js/zd-pron.js'],
    ['homophones.pug', 'js/zd-pron.js'],
    ['pronguide.pug', 'zd-extension/js/zd-pronguide.js'],
  ];
  for (const [relativePath, consumer] of pages) {
    const source = fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
    assert.ok(source.indexOf('zd-browser-runtime.js') < source.indexOf(consumer), relativePath);
  }
});

test('website scripts are deferred except early Pace and look initialization', () => {
  for (const relativePath of ['popupdict', 'pronunciation', 'homophones', 'pronguide', 'zd-extension/frame']) {
    const html = fs.readFileSync(path.join(repoRoot, `${relativePath}.html`), 'utf8');
    const external = html.match(/<script\b[^>]*\bsrc=[^>]*>/gu) || [];
    assert.ok(external.length > 0, relativePath);
    for (const tag of external) {
      if (/pace\.min\.js|src="(?:zd-extension\/js\/zd-looks|js\/look-site)\.js"/u.test(tag)) {
        assert.doesNotMatch(tag, /\bdefer\b/u, relativePath);
      } else {
        assert.match(tag, /\bdefer\b/u, `${relativePath}: ${tag}`);
      }
    }
  }
});

test('runtime dictionary build is wired, documented and uses one atomic writer', () => {
  const makefile = fs.readFileSync(path.join(repoRoot, 'Makefile'), 'utf8');
  const buildDocs = fs.readFileSync(path.join(repoRoot, 'docs/build.md'), 'utf8');
  const dataDocs = fs.readFileSync(path.join(repoRoot, 'docs/dictionary-data.md'), 'utf8');
  const pathsSource = fs.readFileSync(path.join(repoRoot, 'scripts/lib/paths.js'), 'utf8');
  const scriptFiles = fs
    .readdirSync(path.join(repoRoot, 'scripts'), { recursive: true })
    .filter((entry) => String(entry).endsWith('.js'))
    .map((entry) => fs.readFileSync(path.join(repoRoot, 'scripts', String(entry)), 'utf8'))
    .join('\n');

  assert.match(makefile, /^rebuild-extension-vnedict-json:/mu);
  assert.match(makefile, /scripts\/build-extension-vnedict-json\.js/u);
  assert.match(buildDocs, /rebuild-extension-vnedict-json/u);
  assert.match(dataDocs, /vnedict\.meta\.json/u);
  assert.match(pathsSource, /runtimeDictionaryMetadata/u);
  assert.equal((scriptFiles.match(/function atomicWrite\s*\(/gu) || []).length, 1);
  const gitignore = fs.readFileSync(path.join(repoRoot, '.gitignore'), 'utf8');
  assert.match(gitignore, /^\/zd-extension\/js\/vnedict\.json$/mu);
  assert.match(gitignore, /^\/zd-extension\/js\/vnedict\.meta\.json$/mu);
});

test('make verify syntax-checks first-party browser modules', () => {
  const makefile = fs.readFileSync(path.join(repoRoot, 'Makefile'), 'utf8');

  const dependencies = makefile
    .match(/^verify:\s+([^\n]+)/mu)[1]
    .trim()
    .split(/\s+/u);
  assert.ok(dependencies.includes('verify-scripts'));
  assert.ok(dependencies.includes('verify-browser'));
  assert.ok(dependencies.includes('check-types'));
  assert.match(makefile, /^verify-browser:/mu);
  assert.match(makefile, /find js zd-extension\/js -name '\*\.js'/u);
  assert.match(makefile, /! -path '\*\/lib\/\*'/u);
});

test('the Nôm export panel recognises the reader /control page by IP, localhost and Bonjour name', () => {
  const source = fs.readFileSync(path.join(repoRoot, 'scripts/userscript/popup-nom-review.js'), 'utf8');
  const body = source.match(
    /(?:var ZOO_READER_PORT = [^\n]*\n)?function zooOnReaderControlPage\(\) \{[\s\S]*?\n\}\n/
  )[0];
  const onPage = (hostname, pathname = '/control', port = '8770', protocol = 'http:') =>
    new Function('window', `${body}; return zooOnReaderControlPage();`)({
      location: { hostname, pathname, port, protocol },
    });

  for (const host of [
    '127.0.0.1',
    'localhost',
    '192.168.100.5',
    '10.0.0.2',
    '172.20.1.1',
    'MacBook-Air-cua-cheng.local',
  ]) {
    assert.equal(onPage(host), true, host);
  }
  assert.equal(onPage('MacBook-Air-cua-cheng.local', '/other'), false);
  for (const host of ['example.com', 'local', 'evil.local.example.com', '8.8.8.8']) {
    assert.equal(onPage(host), false, host);
  }
  // Another local server's or LAN device's /control page never sees the queue.
  for (const host of ['127.0.0.1', 'localhost', '192.168.100.5']) {
    assert.equal(onPage(host, '/control', '3000'), false, `${host}:3000`);
    assert.equal(onPage(host, '/control', ''), false, `${host} on port 80`);
    assert.equal(onPage(host, '/control', '8770', 'https:'), false, `https://${host}:8770`);
  }
});

test('popup retains Chu Nom definitions when Prototype replaces Array.from', () => {
  const vm = require('node:vm');
  const source = fs.readFileSync(path.join(repoRoot, 'scripts/userscript/popup-render.js'), 'utf8');
  const functions = source.slice(
    source.indexOf('function renderDefinitionItems('),
    source.indexOf('function renderDefinitionItem(')
  );
  const cjkDeclarations = source
    .split('\n')
    .filter((line) => /var ZOO_CJK_(RE|SEQUENCE_RE) =/.test(line))
    .join('\n');
  const context = vm.createContext({});
  vm.runInContext(
    `Array.from = function (value) { return Array.prototype.slice.call(value); };
    ${cjkDeclarations}
    var ZOO_SETTINGS = {cjkDefinitionLineLength: 18};
    function escapeHtml(value) { return value; }
    function renderDefinitionItem(item) { return '<li>' + item[0] + '</li>'; }
    ${functions}`,
    context
  );
  const output = vm.runInContext(
    "renderDefinitionItems([['查究', ''], ['查究 | 𧵑', ''], ['to consult', 'verb']])",
    context
  );
  assert.equal(output, '<li class="zoopdog-cjk-def" lang="vi-Hani">查究 | 𧵑</li><li>to consult</li>');
});

test('popup lookup ignores inherited dictionary properties but accepts own entries', () => {
  const source = fs.readFileSync(path.join(repoRoot, 'scripts/userscript/popupdict.runtime.js'), 'utf8');
  const start = source.indexOf('function lookupContext(');
  const body = source.slice(start, source.indexOf('\n  }\n', start) + 4);
  const lookup = new Function('zooDictionary', 'ZOO_MAX_WORDS', 'normalizeLookup', `${body}; return lookupContext;`);
  const dictionary = JSON.parse('{"bạn":[["friend",""]]}');
  const find = lookup(
    () => dictionary,
    5,
    (value) => value
  );
  assert.equal(find('constructor'), null);
  assert.equal(find('bạn').results[0][0], 'friend');
  dictionary.constructor = [['builder', '']];
  assert.equal(find('constructor').results[0][0], 'builder');
});

test('revision payload remains readable while a dictionary generation is published', () => {
  const os = require('node:os');
  const { atomicWrite } = require('../scripts/lib/fsutil');
  const { publishDictionaryAndMetadata } = require('../scripts/build-extension-vnedict-json');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoopdog-published-generations-'));
  try {
    const dictionary = path.join(dir, 'vnedict.json');
    const metadataFile = path.join(dir, 'vnedict.meta.json');
    const oldBytes = serializeRuntimeDictionary(groupEntries([{ vn: 'chó', en: [{ def: 'dog', pos: '' }] }]));
    const newBytes = serializeRuntimeDictionary(groupEntries([{ vn: 'mèo', en: [{ def: 'cat', pos: '' }] }]));
    const encode = (bytes) => JSON.stringify(buildMetadata(bytes));
    publishDictionaryAndMetadata(dictionary, oldBytes, metadataFile, encode(oldBytes));
    const oldMetadata = JSON.parse(fs.readFileSync(metadataFile, 'utf8'));
    const readGeneration = () => {
      const metadata = JSON.parse(fs.readFileSync(metadataFile, 'utf8'));
      const data = fs.readFileSync(path.join(dir, metadata.payload), 'utf8');
      assert.equal(crypto.createHash('sha256').update(data).digest('hex'), metadata.revision);
    };
    const writer = (target, content) => {
      atomicWrite(target, content);
      readGeneration();
    };
    publishDictionaryAndMetadata(dictionary, newBytes, metadataFile, encode(newBytes), { write: writer });
    assert.equal(fs.readFileSync(path.join(dir, oldMetadata.payload), 'utf8'), oldBytes);
    readGeneration();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('coordinator requests the revision advertised by metadata', async () => {
  const bytes = fixtureBytes();
  const metadata = fixtureMetadata(bytes);
  metadata.payload = `vnedict.${metadata.revision}.json`;
  let requested;
  const coordinator = createCoordinator({
    adapter: createAdapter(),
    fetchMetadata: async () => metadata,
    fetchDictionaryText: async (value) => {
      requested = value;
      return bytes;
    },
    digest: async () => metadata.revision,
  });
  const result = await coordinator.ensureReady();
  assert.equal(result.state, STATES.READY_REFRESHED);
  assert.equal(requested.payload, metadata.payload);
});

test('revision payload publication failure keeps the previous generation readable', () => {
  const { atomicWrite } = require('../scripts/lib/fsutil');
  const { publishDictionaryAndMetadata } = require('../scripts/build-extension-vnedict-json');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'zoopdog-failed-generation-'));
  try {
    const payload = path.join(dir, 'vnedict.json');
    const meta = path.join(dir, 'vnedict.meta.json');
    const old = fixtureBytes('dog');
    const next = fixtureBytes('cat');
    publishDictionaryAndMetadata(payload, old, meta, JSON.stringify(buildMetadata(old)));
    const metadataBefore = fs.readFileSync(meta, 'utf8');
    assert.throws(
      () =>
        publishDictionaryAndMetadata(payload, next, meta, JSON.stringify(buildMetadata(next)), {
          write(file, content) {
            if (file === meta) throw new Error('injected metadata failure');
            atomicWrite(file, content);
          },
        }),
      /injected/
    );
    assert.equal(fs.readFileSync(meta, 'utf8'), metadataBefore);
    const metadata = JSON.parse(metadataBefore);
    assert.equal(fs.readFileSync(path.join(dir, metadata.payload), 'utf8'), old);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('metadata rejects untrusted payload paths and revisions', () => {
  const metadata = fixtureMetadata();
  assert.throws(
    () => validateMetadata({ ...metadata, payload: '../escape.json' }),
    /Invalid runtime dictionary metadata/
  );
  assert.throws(
    () => validateMetadata({ ...metadata, payload: `vnedict.${'a'.repeat(64)}.json` }),
    /Invalid runtime dictionary metadata/
  );
});

test('website popup remembers its pin position without extension APIs', () => {
  const vm = require('node:vm');
  const source = fs.readFileSync(path.join(repoRoot, 'zd-extension/js/showframe.js'), 'utf8');
  const values = new Map();
  const storage = {
    getItem(key) {
      return values.get(key) || null;
    },
    setItem(key, value) {
      values.set(key, value);
    },
  };
  const makeFrame = () => ({
    style: {},
    addEventListener() {},
    setAttribute() {},
    getBoundingClientRect() {
      return { left: 123, top: 45, width: 80, height: 50 };
    },
  });
  const context = vm.createContext({
    document: { createElement: makeFrame },
    window: { localStorage: storage, innerWidth: 800, innerHeight: 600 },
  });
  vm.runInContext(source + '\nglobalThis.ResultFrame = ResultFrame;', context);
  const first = new context.ResultFrame('frame.html');
  first.savePinPosition();
  const second = new context.ResultFrame('frame.html');
  assert.equal(second.pinPosition.left, 123);
  assert.equal(second.pinPosition.top, 45);
});

test('popup pin adapter tolerates unavailable storage and supports injected legacy storage', () => {
  const vm = require('node:vm');
  const source = fs.readFileSync(path.join(repoRoot, 'zd-extension/js/showframe.js'), 'utf8');
  const context = vm.createContext({
    document: {
      createElement: () => ({
        style: {},
        addEventListener() {},
        setAttribute() {},
        getBoundingClientRect: () => ({ left: 10, top: 20 }),
      }),
    },
    window: {
      get localStorage() {
        throw new Error('denied');
      },
    },
  });
  vm.runInContext(source + '\nglobalThis.ResultFrame = ResultFrame;', context);
  assert.doesNotThrow(() => new context.ResultFrame('frame.html').savePinPosition());
  assert.throws(() => new context.ResultFrame(), /URL of its frame page/, 'no extension URL to fall back on');
  assert.doesNotMatch(source, /\bchrome\./, 'the removed extension APIs are not consulted');
  let saved;
  const adapter = {
    get(callback) {
      callback({ left: 3, top: 4 });
    },
    set(value) {
      saved = value;
    },
  };
  const frame = new context.ResultFrame('frame.html', adapter);
  assert.equal(frame.pinPosition.left, 3);
  frame.savePinPosition();
  assert.equal(saved.top, 20);
});

test('website demo cleans a paste once the browser has inserted it, not before', () => {
  const vm = require('node:vm');
  const source = fs.readFileSync(path.join(repoRoot, 'js/popupdict.js'), 'utf8');
  const start = source.indexOf('var stripHTML =');
  const end = source.indexOf("textField.addEventListener('keyup'", start);
  assert.ok(start > 0 && end > start);
  const listeners = {};
  const textField = {
    innerHTML: 'Hôm nay',
    addEventListener(type, fn) {
      (listeners[type] || (listeners[type] = [])).push(fn);
    },
  };
  const fire = (type, event) => (listeners[type] || []).forEach((fn) => fn.call(textField, { type, ...event }));
  const restored = [];
  const context = vm.createContext({
    textField,
    mySel: { start: 0, end: 0 },
    zdBrowserRuntime: require('../zd-extension/js/zd-browser-runtime.js'),
    saveSelection: () => ({ start: 7, end: 7 }),
    restoreSelection: (el, sel) => restored.push(sel),
  });
  vm.runInContext(source.slice(start, end), context);

  fire('paste', {}); // before the browser inserts anything
  textField.innerHTML = 'Hôm nay <span style="color:red">trời</span><div>đẹp</div>';
  fire('input', { inputType: 'insertFromPaste' });
  assert.equal(textField.innerHTML, 'Hôm nay trời<br>đẹp');
  assert.deepEqual(restored.at(-1), { start: 7, end: 7 }, 'the caret stays where the paste left it');

  textField.innerHTML = '<span>typed</span>';
  fire('input', { inputType: 'insertText' });
  assert.equal(textField.innerHTML, '<span>typed</span>', 'typing is left to the key-up handler');
});

test('website dictionary status renders success and stale states without assuming an error', () => {
  const vm = require('node:vm');
  const source = fs.readFileSync(path.join(repoRoot, 'js/popupdict.js'), 'utf8');
  const start = source.indexOf('const renderState =');
  const end = source.indexOf('const coordinator =', start);
  const status = { textContent: '', dataset: {} };
  const retry = { hidden: false };
  const context = vm.createContext({ status, retry });
  vm.runInContext(source.slice(start, end) + '\nglobalThis.renderState = renderState;', context);
  assert.doesNotThrow(() => context.renderState({ state: 'ready-refreshed', entryCount: 12 }));
  assert.equal(status.textContent, 'Dictionary refreshed (12 entries).');
  assert.equal(retry.hidden, true);
  context.renderState({ state: 'ready-stale', error: { remedy: 'Retry now.' } });
  assert.equal(status.textContent, 'Using the previous dictionary. Retry now.');
  assert.equal(retry.hidden, false);
  assert.equal(status.dataset.state, 'ready-stale', 'the state line is coloured by state (style.styl)');
});

test('reader retries a legacy metadata race when publication switches to an immutable generation', async () => {
  const oldBytes = fixtureBytes('old');
  const newBytes = fixtureBytes('new');
  const oldMetadata = fixtureMetadata(oldBytes);
  const newMetadata = { ...fixtureMetadata(newBytes), payload: `vnedict.${fixtureMetadata(newBytes).revision}.json` };
  const adapter = createAdapter();
  let metadataCalls = 0;
  const paths = [];
  const coordinator = createCoordinator({
    adapter,
    fetchMetadata: async () => (++metadataCalls === 1 ? oldMetadata : newMetadata),
    fetchDictionaryText: async (metadata) => {
      paths.push(metadata.payload || 'legacy');
      return newBytes;
    },
    digest: async (text) => crypto.createHash('sha256').update(text).digest('hex'),
  });
  const result = await coordinator.ensureReady();
  assert.equal(result.state, STATES.READY_REFRESHED);
  assert.equal(result.revision, newMetadata.revision);
  assert.deepEqual(paths, ['legacy', newMetadata.payload]);
  assert.equal(adapter.state.replacements, 1);
});

test('reader does not retry endlessly when legacy metadata remains unchanged', async () => {
  const oldBytes = fixtureBytes('old');
  const newBytes = fixtureBytes('new');
  const metadata = fixtureMetadata(oldBytes);
  let metadataCalls = 0,
    payloadCalls = 0;
  const adapter = createAdapter();
  const coordinator = createCoordinator({
    adapter,
    fetchMetadata: async () => {
      metadataCalls++;
      return metadata;
    },
    fetchDictionaryText: async () => {
      payloadCalls++;
      return newBytes;
    },
    digest: async (text) => crypto.createHash('sha256').update(text).digest('hex'),
  });
  const result = await coordinator.ensureReady();
  assert.equal(result.state, STATES.UNAVAILABLE);
  assert.equal(result.error.code, ERRORS.DIGEST_MISMATCH.code);
  assert.equal(metadataCalls, 2);
  assert.equal(payloadCalls, 1);
  assert.equal(adapter.state.replacements, 0);
});

test('HTTP reader recovers when a legacy deployment is upgraded during a fetch', async () => {
  const http = require('node:http');
  const os = require('node:os');
  const { atomicWrite } = require('../scripts/lib/fsutil');
  const { publishDictionaryAndMetadata } = require('../scripts/build-extension-vnedict-json');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zd-http-generation-'));
  const dictionary = path.join(dir, 'vnedict.json');
  const meta = path.join(dir, 'vnedict.meta.json');
  const oldBytes = fixtureBytes('old'),
    nextBytes = fixtureBytes('new');
  const legacy = fixtureMetadata(oldBytes),
    next = buildMetadata(nextBytes);
  atomicWrite(dictionary, oldBytes);
  atomicWrite(meta, JSON.stringify(legacy));
  const server = http.createServer((request, response) => {
    const name = request.url.slice(1);
    if (!/^vnedict(?:\.[a-f0-9]{64}|\.meta)?\.json$/.test(name)) {
      response.writeHead(404).end();
      return;
    }
    try {
      response.end(fs.readFileSync(path.join(dir, name)));
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}/`;
    let upgraded = false;
    const coordinator = createCoordinator({
      adapter: createAdapter(),
      fetchMetadata: async () => (await fetch(base + 'vnedict.meta.json')).json(),
      fetchDictionaryText: async (metadata) => {
        if (!upgraded) {
          upgraded = true;
          publishDictionaryAndMetadata(dictionary, nextBytes, meta, JSON.stringify(next));
        }
        const response = await fetch(base + (metadata.payload || 'vnedict.json'));
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.text();
      },
      digest: async (text) => crypto.createHash('sha256').update(text).digest('hex'),
    });
    const result = await coordinator.ensureReady();
    assert.equal(result.state, STATES.READY_REFRESHED);
    assert.equal(result.revision, next.revision);
    const thirdBytes = fixtureBytes('third'),
      third = buildMetadata(thirdBytes);
    publishDictionaryAndMetadata(dictionary, thirdBytes, meta, JSON.stringify(third));
    assert.equal(await (await fetch(base + next.payload)).text(), nextBytes);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('two dictionary coordinators cannot overwrite a concurrently installed generation', async () => {
  const oldBytes = fixtureBytes('old dog');
  const newerBytes = fixtureBytes('newer dog');
  const older = fixtureMetadata(oldBytes);
  const newer = fixtureMetadata(newerBytes);
  const db = createFakeDexie({ entries: [], metadata: null });
  let published = older;
  let startSlow;
  let resolveSlow;
  const staleFetchStarted = new Promise((resolve) => {
    startSlow = resolve;
  });
  const stalePayload = new Promise((resolve) => {
    resolveSlow = resolve;
  });
  const first = createCoordinator({
    adapter: createDexieAdapter(db),
    fetchMetadata: async () => published,
    fetchDictionaryText: async () => {
      startSlow();
      return stalePayload;
    },
    digest: async () => older.revision,
  });
  const second = createCoordinator({
    adapter: createDexieAdapter(db),
    fetchMetadata: async () => newer,
    fetchDictionaryText: async () => newerBytes,
    digest: async () => newer.revision,
  });
  const waiting = first.ensureReady();
  await staleFetchStarted;
  published = newer;
  assert.equal((await second.ensureReady()).state, STATES.READY_REFRESHED);
  resolveSlow(oldBytes);
  const result = await waiting;
  assert.equal(result.state, STATES.READY_CURRENT);
  assert.equal(result.revision, newer.revision);
  assert.deepEqual(db.snapshot(), { entries: JSON.parse(newerBytes), metadata: { ...newer, key: 'dictionary' } });
});

test('an obsolete HTTP pointer cannot roll back a newer installed dictionary', async () => {
  const oldBytes = fixtureBytes('old cached generation');
  const freshBytes = fixtureBytes('installed fresh generation');
  const obsolete = fixtureMetadata(oldBytes);
  const fresh = fixtureMetadata(freshBytes);
  const db = createFakeDexie({ entries: JSON.parse(freshBytes), metadata: { ...fresh, key: 'dictionary' } });
  let reads = 0;
  const payloadReads = [];
  const coordinator = createCoordinator({
    adapter: createDexieAdapter(db),
    fetchMetadata: async () => (++reads === 1 ? obsolete : fresh),
    fetchDictionaryText: async (pointer) => {
      payloadReads.push(pointer.revision);
      return oldBytes;
    },
    digest: async (text) => crypto.createHash('sha256').update(text).digest('hex'),
  });
  assert.equal((await coordinator.ensureReady()).state, STATES.READY_CURRENT);
  assert.equal(reads, 2);
  assert.deepEqual(payloadReads, [obsolete.revision]);
  assert.equal(db.snapshot().metadata.revision, fresh.revision);
});

test('lost dictionary CAS retries one fresh pointer and never replays the rejected payload', async () => {
  const bytes = ['first', 'between', 'latest'].map(fixtureBytes);
  const pointers = bytes.map(fixtureMetadata);
  const db = createFakeDexie({ entries: [], metadata: null });
  const adapter = createDexieAdapter(db);
  let pointer = pointers[0];
  const payloadReads = [];
  const coordinator = createCoordinator({
    adapter: {
      readState: adapter.readState,
      async replace(entries, metadata, expected) {
        if (metadata.revision === pointers[0].revision) {
          await adapter.replace(JSON.parse(bytes[1]), pointers[1]);
          pointer = pointers[2];
        }
        return adapter.replace(entries, metadata, expected);
      },
    },
    fetchMetadata: async () => pointer,
    fetchDictionaryText: async (metadata) => {
      payloadReads.push(metadata.revision);
      return bytes[pointers.findIndex((p) => p.revision === metadata.revision)];
    },
    digest: async (text) => crypto.createHash('sha256').update(text).digest('hex'),
  });
  const result = await coordinator.ensureReady();
  assert.equal(result.state, STATES.READY_REFRESHED);
  assert.equal(db.snapshot().metadata.revision, pointers[2].revision);
  assert.deepEqual(payloadReads, [pointers[0].revision, pointers[2].revision]);
});

test('a newer dictionary retries after losing to an older install with the same remote pointer', async () => {
  const a = fixtureBytes('older dictionary');
  const b = fixtureBytes('newest dictionary');
  const older = buildMetadata(a);
  const newest = buildMetadata(b);
  const db = createFakeDexie({ entries: [], metadata: null });
  const adapter = createDexieAdapter(db);
  const enteredOldReplace = Promise.withResolvers();
  const releaseOldReplace = Promise.withResolvers();
  const enteredNewFetch = Promise.withResolvers();
  const releaseNewFetch = Promise.withResolvers();
  let latest = older;
  let newFetches = 0;
  const digest = async (text) => crypto.createHash('sha256').update(text).digest('hex');
  const oldTab = createCoordinator({
    adapter: {
      ...adapter,
      async replace(...args) {
        enteredOldReplace.resolve();
        await releaseOldReplace.promise;
        return adapter.replace(...args);
      },
    },
    fetchMetadata: async () => latest,
    fetchDictionaryText: async () => a,
    digest,
  });
  const newTab = createCoordinator({
    adapter,
    fetchMetadata: async () => latest,
    fetchDictionaryText: async (pointer) => {
      assert.equal(pointer.revision, newest.revision);
      if (++newFetches === 1) {
        enteredNewFetch.resolve();
        await releaseNewFetch.promise;
      }
      return b;
    },
    digest,
  });
  const finishingOld = oldTab.ensureReady();
  await enteredOldReplace.promise;
  latest = newest;
  const finishingNew = newTab.ensureReady();
  await enteredNewFetch.promise;
  releaseOldReplace.resolve();
  assert.equal((await finishingOld).revision, older.revision);
  releaseNewFetch.resolve();
  const ready = await finishingNew;
  assert.equal(ready.state, STATES.READY_REFRESHED);
  assert.equal(ready.revision, newest.revision);
  assert.equal(newFetches, 2, 're-fetch the authoritative payload after the conflict');
  assert.deepEqual(db.snapshot().entries, JSON.parse(b));
});

test('an older tab paused after revalidation cannot overwrite a newer successful install', async () => {
  const olderBytes = fixtureBytes('older');
  const newestBytes = fixtureBytes('newest');
  const older = buildMetadata(olderBytes);
  const newest = buildMetadata(newestBytes);
  const db = createFakeDexie({ entries: [], metadata: null });
  const adapter = createDexieAdapter(db);
  const entered = Promise.withResolvers(),
    release = Promise.withResolvers();
  let latest = older;
  const oldPayloads = [];
  const digest = async (text) => crypto.createHash('sha256').update(text).digest('hex');
  const olderTab = createCoordinator({
    adapter: {
      ...adapter,
      async replace(...args) {
        entered.resolve();
        await release.promise;
        return adapter.replace(...args);
      },
    },
    fetchMetadata: async () => latest,
    fetchDictionaryText: async ({ revision }) => {
      oldPayloads.push(revision);
      return olderBytes;
    },
    digest,
  });
  const newerTab = createCoordinator({
    adapter,
    fetchMetadata: async () => latest,
    fetchDictionaryText: async () => newestBytes,
    digest,
  });
  const pending = olderTab.ensureReady();
  await entered.promise;
  latest = newest;
  assert.equal((await newerTab.ensureReady()).state, STATES.READY_REFRESHED);
  release.resolve();
  const result = await pending;
  assert.equal(result.state, STATES.READY_CURRENT);
  assert.equal(result.revision, newest.revision);
  assert.deepEqual(oldPayloads, [older.revision]);
  assert.deepEqual(db.snapshot().entries, JSON.parse(newestBytes));
});

test('repeated dictionary CAS conflicts stop after one fresh attempt and keep the installed dictionary', async () => {
  const currentBytes = fixtureBytes('current');
  const remoteBytes = fixtureBytes('most recent pointer');
  const newer = buildMetadata(remoteBytes);
  const adapter = createAdapter({ metadata: buildMetadata(currentBytes), entries: JSON.parse(currentBytes) });
  let attempts = 0,
    downloads = 0;
  const coordinator = createCoordinator({
    adapter: {
      ...adapter,
      replace: async () => {
        attempts++;
        return false;
      },
    },
    fetchMetadata: async () => newer,
    fetchDictionaryText: async () => {
      downloads++;
      return remoteBytes;
    },
    digest: async () => newer.revision,
  });
  const ready = await coordinator.ensureReady();
  assert.equal(ready.state, STATES.READY_STALE);
  assert.equal(ready.error.code, ERRORS.TRANSACTION_FAILED.code);
  assert.equal(ready.revision, adapter.state.metadata.revision);
  assert.equal(attempts, 2);
  assert.equal(downloads, 2);
});

for (const stage of ['metadata', 'bad metadata', 'payload', 'bad payload', 'digest', 'final pointer']) {
  test(`a first-run ${stage} failure rereads the database installed by another tab`, async () => {
    const bytes = fixtureBytes();
    const metadata = buildMetadata(bytes);
    const db = createFakeDexie({ entries: [], metadata: null });
    const adapter = createDexieAdapter(db);
    const blocked = Promise.withResolvers(),
      release = Promise.withResolvers();
    const wait = async () => {
      blocked.resolve();
      await release.promise;
    };
    let metadataReads = 0;
    const first = createCoordinator({
      adapter,
      async fetchMetadata() {
        metadataReads++;
        if (stage === 'metadata' || (stage === 'final pointer' && metadataReads === 2)) {
          await wait();
          throw new Error('offline');
        }
        if (stage === 'bad metadata') {
          await wait();
          return {};
        }
        return metadata;
      },
      async fetchDictionaryText() {
        if (stage === 'payload') {
          await wait();
          throw new Error('offline');
        }
        if (stage === 'bad payload') {
          await wait();
          return '{}';
        }
        return bytes;
      },
      async digest() {
        if (stage === 'digest') {
          await wait();
          return '0'.repeat(64);
        }
        return metadata.revision;
      },
    });
    const second = createCoordinator({
      adapter,
      fetchMetadata: async () => metadata,
      fetchDictionaryText: async () => bytes,
      digest: async () => metadata.revision,
    });
    const firstReady = first.ensureReady();
    await blocked.promise;
    assert.equal((await second.ensureReady()).state, STATES.READY_REFRESHED);
    release.resolve();
    const ready = await firstReady;
    assert.equal(ready.state, stage === 'payload' ? STATES.READY_CURRENT : STATES.READY_STALE);
    if (stage === 'payload') {
      assert.equal(ready.error, undefined);
      assert.equal(ready.verification, 'revision');
      assert.equal(metadataReads, 2, 'the peer install is confirmed by one authoritative recheck');
    }
    assert.equal(ready.revision, metadata.revision);
    assert.equal(ready.entryCount, 1);
  });
}

for (const scenario of [
  'different install',
  'new publication',
  'unreachable publication',
  'install changes during recheck',
  'empty database',
  'forced reload',
]) {
  test(`a failed dictionary download does not claim current after ${scenario}`, async () => {
    const desiredBytes = fixtureBytes('desired');
    const otherBytes = fixtureBytes('different');
    const desired = buildMetadata(desiredBytes);
    const other = buildMetadata(otherBytes);
    const db = createFakeDexie({ entries: [], metadata: null });
    const adapter = createDexieAdapter(db);
    const before = Promise.withResolvers(),
      release = Promise.withResolvers();
    let reads = 0;
    const sleeper = createCoordinator({
      adapter,
      async fetchMetadata() {
        if (++reads === 1) return desired;
        if (scenario === 'unreachable publication') throw new Error('pointer offline');
        if (scenario === 'install changes during recheck') {
          await adapter.replace(JSON.parse(otherBytes), other);
        }
        return scenario === 'new publication' ? other : desired;
      },
      async fetchDictionaryText() {
        before.resolve();
        await release.promise;
        throw new Error('payload offline');
      },
    });
    const install = async (bytes, metadata) => {
      const peer = createCoordinator({
        adapter,
        fetchMetadata: async () => metadata,
        fetchDictionaryText: async () => bytes,
        digest: async () => metadata.revision,
      });
      assert.equal((await peer.ensureReady()).state, STATES.READY_REFRESHED);
    };
    if (scenario === 'forced reload') await install(desiredBytes, desired);
    const pending = sleeper.ensureReady({ force: scenario === 'forced reload' });
    await before.promise;
    if (scenario === 'different install') await install(otherBytes, other);
    else if (scenario !== 'empty database' && scenario !== 'forced reload') await install(desiredBytes, desired);
    release.resolve();
    const result = await pending;
    const expected =
      scenario === 'different install' || scenario === 'install changes during recheck' ? other : desired;
    assert.equal(result.state, scenario === 'empty database' ? STATES.UNAVAILABLE : STATES.READY_STALE);
    assert.equal(result.revision, scenario === 'empty database' ? undefined : expected.revision);
    assert.equal(result.error.code, ERRORS.PAYLOAD_FETCH.code);
    assert.equal(reads, ['different install', 'empty database', 'forced reload'].includes(scenario) ? 1 : 2);
  });
}

test('a hung publication recheck returns the installed peer as stale after a bounded wait', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const bytes = fixtureBytes('a peer install');
  const metadata = buildMetadata(bytes);
  const adapter = createAdapter();
  const entered = Promise.withResolvers(),
    release = Promise.withResolvers(),
    recheck = Promise.withResolvers();
  let reads = 0;
  const sleeper = createCoordinator({
    adapter,
    async fetchMetadata() {
      if (++reads === 1) return metadata;
      recheck.resolve();
      return new Promise(() => {});
    },
    async fetchDictionaryText() {
      entered.resolve();
      await release.promise;
      throw new Error('payload offline');
    },
  });
  const pending = sleeper.ensureReady();
  await entered.promise;
  await adapter.replace(JSON.parse(bytes), metadata);
  release.resolve();
  await recheck.promise;
  t.mock.timers.tick(3000);
  const result = await pending;
  assert.equal(result.state, STATES.READY_STALE);
  assert.equal(result.revision, metadata.revision);
  assert.equal(result.error.code, ERRORS.PAYLOAD_FETCH.code);
  assert.equal(reads, 2);
});

test('stalled metadata or payload consumes one bounded refresh and cached data is offered first', async () => {
  const bytes = fixtureBytes();
  const current = fixtureMetadata(bytes);
  for (const stage of ['initial metadata', 'payload', 'verification metadata']) {
    const cached = fixtureMetadata(fixtureBytes('previous synthetic meaning'));
    const adapter = createAdapter({ metadata: cached, entries: JSON.parse(bytes) });
    const usedSignals = [];
    const states = [];
    const newMetadata = () => current;
    let metadataReads = 0,
      release;
    const hold = new Promise((resolve) => {
      release = resolve;
    });
    let offline = true;
    const c = createCoordinator({
      adapter,
      deadlineMs: 30,
      digest: async () => current.revision,
      onCached: (entry) => states.push(entry.revision),
      fetchMetadata: async (signal) => {
        metadataReads++;
        if (offline && (stage === 'initial metadata' || (stage === 'verification metadata' && metadataReads === 2))) {
          usedSignals.push(signal);
          return hold;
        }
        return newMetadata();
      },
      fetchDictionaryText: async (_metadata, signal) => {
        if (offline && stage === 'payload') {
          usedSignals.push(signal);
          await hold;
        }
        return bytes;
      },
    });
    const pending = c.ensureReady();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(states[0], cached.revision);
    const result = await pending;
    assert.equal(result.state, STATES.READY_STALE);
    assert.ok(usedSignals[0].aborted);
    assert.equal(adapter.state.replacements, 0);
    offline = false;
    release(current);
    assert.equal((await c.ensureReady()).state, STATES.READY_REFRESHED);
    assert.equal(adapter.state.replacements, 1, 'late reply cannot write');
  }
});

test('cold cache with stalled metadata becomes unavailable and can retry', async () => {
  const adapter = createAdapter();
  const bytes = fixtureBytes();
  const metadata = fixtureMetadata(bytes);
  let blocked = true;
  const c = createCoordinator({
    adapter,
    deadlineMs: 25,
    digest: async () => metadata.revision,
    fetchMetadata: async () => (blocked ? new Promise(() => {}) : metadata),
    fetchDictionaryText: async () => bytes,
  });
  assert.equal((await c.ensureReady()).state, STATES.UNAVAILABLE);
  blocked = false;
  assert.equal((await c.ensureReady({ force: true })).state, STATES.READY_REFRESHED);
});

test('a held IndexedDB read reaches a final status and Retry does not share the old lookup', async () => {
  const bytes = fixtureBytes(),
    metadata = fixtureMetadata(bytes);
  const holder = Promise.withResolvers();
  const adapter = createAdapter();
  const read = adapter.readState;
  let first = true,
    fetches = 0;
  adapter.readState = () => {
    if (!first) return read();
    first = false;
    return holder.promise;
  };
  const c = createCoordinator({
    adapter,
    deadlineMs: 30,
    digest: async () => metadata.revision,
    fetchMetadata: async () => {
      fetches++;
      return metadata;
    },
    fetchDictionaryText: async () => bytes,
  });
  const pending = c.ensureReady();
  const timedOut = await pending;
  assert.equal(timedOut.state, STATES.UNAVAILABLE);
  assert.equal(timedOut.error.code, ERRORS.STORAGE_READ.code);
  assert.equal(fetches, 0);
  const retry = c.ensureReady();
  assert.notEqual(retry, pending);
  holder.resolve(null);
  assert.equal((await retry).state, STATES.READY_REFRESHED);
});

test('a held failure observation does not outlive the refresh or discard previously observed cache', async () => {
  const bytes = fixtureBytes(),
    metadata = fixtureMetadata(bytes);
  const adapter = createAdapter({ metadata, entries: JSON.parse(bytes) });
  const read = adapter.readState;
  let first = true;
  adapter.readState = () => {
    if (!first) return new Promise(() => {});
    first = false;
    return read();
  };
  const c = createCoordinator({
    adapter,
    deadlineMs: 30,
    fetchMetadata: async () => {
      throw Error('offline');
    },
    fetchDictionaryText: () => assert.fail('must not download'),
  });
  const result = await c.ensureReady();
  assert.equal(result.state, STATES.READY_STALE);
  assert.equal(result.revision, metadata.revision);
  assert.equal(result.error.code, ERRORS.METADATA_FETCH.code);
});

test('the current shortcut rechecks the cache after a peer changes generation while metadata waits', async () => {
  const aBytes = fixtureBytes('old A'),
    bBytes = fixtureBytes('peer B');
  const a = fixtureMetadata(aBytes),
    b = fixtureMetadata(bBytes);
  const adapter = createAdapter({ metadata: a, entries: JSON.parse(aBytes) });
  const held = Promise.withResolvers(),
    started = Promise.withResolvers();
  let calls = 0;
  const c = createCoordinator({
    adapter,
    fetchMetadata: async () => {
      if (++calls > 1) return b;
      started.resolve();
      return held.promise;
    },
    fetchDictionaryText: () => assert.fail('do not download an outdated payload after peer install'),
  });
  const pending = c.ensureReady();
  await started.promise;
  await adapter.replace(JSON.parse(bBytes), b);
  held.resolve(a);
  const result = await pending;
  assert.equal(result.state, STATES.READY_CURRENT);
  assert.equal(result.revision, b.revision);
  assert.equal(adapter.state.replacements, 1);
});

test('a timed out write waiting to open cannot start on late DB readiness', async () => {
  const queued = Promise.withResolvers();
  let attempted = 0;
  const db = {
    entries: {},
    metadata: {
      get() {
        attempted++;
      },
    },
    transaction(_mode, _rows, _metadata, run) {
      return queued.promise.then(() => run({ abort() {} }));
    },
  };
  const controller = new AbortController();
  const pending = createDexieAdapter(db).replace([], fixtureMetadata(), null, controller.signal);
  controller.abort(new Error('deadline expired'));
  await assert.rejects(pending, /deadline expired/);
  queued.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(attempted, 0);
});

test('abort signals active storage exactly once and waits for actual rollback', async () => {
  const committed = Promise.withResolvers(),
    started = Promise.withResolvers();
  let aborts = 0,
    settled = false;
  const db = {
    entries: {},
    metadata: {
      get() {
        started.resolve();
        return new Promise(() => {});
      },
    },
    transaction(_mode, _rows, _metadata, run) {
      run({
        abort() {
          aborts++;
        },
      }).catch(() => {});
      return committed.promise;
    },
  };
  const controller = new AbortController();
  const write = createDexieAdapter(db).replace([], fixtureMetadata(), null, controller.signal);
  write.catch(() => {
    settled = true;
  });
  await started.promise;
  controller.abort();
  await Promise.resolve();
  assert.equal(aborts, 1);
  assert.equal(settled, false);
  committed.reject(new Error('ordered rollback'));
  await assert.rejects(write, /ordered rollback/);
});

test('healthy storage batches can finish after the publication budget without allowing stalled writes', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const bytes = fixtureBytes();
  const metadata = fixtureMetadata(bytes);
  for (const healthy of [true, false]) {
    const begun = Promise.withResolvers(),
      done = Promise.withResolvers();
    const c = createCoordinator({
      deadlineMs: 10,
      adapter: {
        readState: async () => null,
        replace(_rows, _meta, _prior, signal, progress) {
          signal.addEventListener('abort', () => done.reject(signal.reason), { once: true });
          begun.resolve({ signal, progress });
          return done.promise;
        },
      },
      fetchMetadata: async () => metadata,
      fetchDictionaryText: async () => bytes,
      digest: async () => metadata.revision,
    });
    const pending = c.ensureReady();
    const { signal, progress } = await begun.promise;
    t.mock.timers.tick(9);
    if (healthy) progress();
    t.mock.timers.tick(9);
    assert.equal(signal.aborted, !healthy);
    if (healthy) {
      progress();
      done.resolve(true);
      assert.equal((await pending).state, STATES.READY_REFRESHED);
    } else {
      const failure = await pending;
      assert.equal(failure.state, STATES.UNAVAILABLE);
      assert.match(failure.error.message, /storage stopped making progress/);
    }
  }
});

test('a terminal write can recover peer cache with one bounded read and no fresh network or write', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const bytes = fixtureBytes('peer cache'),
    metadata = fixtureMetadata(bytes);
  for (const stubborn of [false, true]) {
    const begun = Promise.withResolvers(),
      reading = Promise.withResolvers(),
      finishWriter = Promise.withResolvers();
    let reads = 0,
      fetches = 0,
      writes = 0;
    const c = createCoordinator({
      deadlineMs: 10,
      digest: async () => metadata.revision,
      adapter: {
        readState() {
          if (++reads === 1) return Promise.resolve(null);
          reading.resolve();
          return stubborn ? new Promise(() => {}) : Promise.resolve({ metadata, entryCount: 1 });
        },
        replace(_entries, _metadata, _expected, signal) {
          writes++;
          signal.addEventListener('abort', () => begun.resolve(signal.reason));
          return finishWriter.promise;
        },
      },
      fetchMetadata: async () => {
        fetches++;
        return metadata;
      },
      fetchDictionaryText: async () => bytes,
    });
    const pending = c.ensureReady();
    while (!writes) await Promise.resolve();
    t.mock.timers.tick(10);
    const error = await begun.promise;
    assert.equal(reads, 1, 'no recovery before the writer settles');
    finishWriter.reject(error);
    await reading.promise;
    if (stubborn) t.mock.timers.tick(10);
    const result = await pending;
    assert.equal(result.state, stubborn ? STATES.UNAVAILABLE : STATES.READY_STALE);
    if (!stubborn) assert.equal(result.revision, metadata.revision);
    assert.equal(reads, 2);
    assert.equal(fetches, 2);
    assert.equal(writes, 1);
  }
});

test('after CAS loss, delayed metadata is not used to attest a snapshot replaced before read-back', async () => {
  const source = fixtureBytes('publication B');
  const a = fixtureMetadata(fixtureBytes('previous A')),
    b = fixtureMetadata(source);
  const c = fixtureMetadata(fixtureBytes('peer C'));
  let installed = a,
    writes = 0,
    fetches = 0;
  const waiting = Promise.withResolvers(),
    deferred = Promise.withResolvers();
  const coordinator = createCoordinator({
    adapter: {
      readState: async () => ({ metadata: installed, entryCount: 1 }),
      replace: async () => {
        writes++;
        installed = b;
        return false;
      },
    },
    fetchMetadata: async () => {
      if (++fetches < 3) return b;
      waiting.resolve();
      return deferred.promise;
    },
    fetchDictionaryText: async () => source,
    digest: async () => b.revision,
  });
  const pending = coordinator.ensureReady();
  await waiting.promise;
  installed = c;
  deferred.resolve(b);
  const result = await pending;
  assert.equal(result.state, STATES.READY_STALE);
  assert.equal(result.revision, c.revision);
  assert.equal(fetches, 3);
  assert.equal(writes, 1, 'do not overwrite peer C with stale publication B');
});

// frame.js had only source-text checks. This runs the popup frame's real scripts inline, in
// frame.html's order (the canvas drawing stubbed: jsdom has no canvas), and drives it over its port.
test('the popup frame renders a populate message, ignores a rejected one, and toggles the lock icon', () => {
  const { JSDOM } = require('jsdom');
  const inline = (code) => `<script>${code}</script>`;
  const html = fs
    .readFileSync(path.join(repoRoot, 'zd-extension/frame.html'), 'utf8')
    .replace(/<script src="js\/([^"]+)"[^>]*><\/script>/gu, (tag, file) => {
      if (file === 'lib/chroma.min.js') return '';
      if (file === 'zd-pron-drawtones.js')
        return inline('window.drawn = 0; function drawTonesAndGradients() { window.drawn++; }');
      // Keep frame.js's port listener reachable: jsdom's MessageEvent takes only real MessagePorts.
      const capture =
        file === 'frame.js'
          ? inline(
              "window.messageListeners = []; const realAdd = window.addEventListener; window.addEventListener = function(type, listener, options) { if (type === 'message') window.messageListeners.push(listener); return realAdd.call(this, type, listener, options); };"
            )
          : '';
      return capture + inline(fs.readFileSync(path.join(repoRoot, 'zd-extension/js', file), 'utf8'));
    });
  const { window } = new JSDOM(html, { runScripts: 'dangerously' });
  const { PROTOCOL_VERSION } = window.zdPopupProtocol;
  const sent = [];
  const port = {
    postMessage(message) {
      sent.push(message);
    },
    onmessage: null,
  };
  assert.equal(window.messageListeners.length, 1);
  window.messageListeners[0]({
    source: window.parent,
    data: { type: 'zd:init', version: PROTOCOL_VERSION },
    ports: [port],
  });
  assert.equal(typeof port.onmessage, 'function');

  const results = [{ key: 'ba', headwords: ['ba'], en: [{ def: 'three', pos: 'num' }] }];
  const pronunciation = () => window.document.querySelector('.zd-pronunciation').innerHTML;
  port.onmessage({ data: { type: 'populate', dialect: 'saigon', results, version: PROTOCOL_VERSION } });
  assert.match(window.document.getElementById('zoopdog-popup-body').textContent, /three/u);
  const saigon = pronunciation();
  assert.match(saigon, /zoopdog-word/u);
  assert.equal(window.drawn, 1);
  assert.equal(sent.at(-1).type, 'resize');
  assert.equal(sent.at(-1).version, PROTOCOL_VERSION);

  port.onmessage({ data: { type: 'populate', dialect: 'hanoi', results, version: PROTOCOL_VERSION } });
  const hanoi = pronunciation();
  assert.notEqual(hanoi, saigon);
  // A message the protocol rejects (unknown dialect) changes nothing.
  port.onmessage({ data: { type: 'populate', dialect: 'hue', results, version: PROTOCOL_VERSION } });
  assert.equal(pronunciation(), hanoi);
  assert.equal(window.drawn, 2);

  // Change the card only over the bound port, without rendering or looking up the word again.
  port.onmessage({ data: { type: 'popup-style', style: 'flashcard', version: PROTOCOL_VERSION } });
  assert.equal(window.document.documentElement.dataset.zdPopupStyle, 'flashcard');
  assert.equal(window.drawn, 2);
  assert.equal(sent.at(-1).type, 'resize');
  port.onmessage({
    data: { type: 'popup-style', style: 'pocket', html: '<b>injected</b>', version: PROTOCOL_VERSION },
  });
  assert.equal(window.document.documentElement.dataset.zdPopupStyle, 'flashcard');

  const lockIcon = window.document.getElementById('zoopdog-popup-lock-icon');
  port.onmessage({ data: { type: 'lock', version: PROTOCOL_VERSION } });
  assert.equal(lockIcon.style.visibility, 'visible');
  port.onmessage({ data: { type: 'unlock', version: PROTOCOL_VERSION } });
  assert.equal(lockIcon.style.visibility, 'hidden');

  // A width-zero sandbox still requests enough space for a multi-sense Mosaic. Styling never rerenders data.
  const mosaicResults = [
    {
      key: 'ba',
      headwords: ['ba'],
      en: [
        { def: 'three', pos: 'num' },
        { def: 'father', pos: 'n' },
      ],
    },
  ];
  port.onmessage({ data: { type: 'populate', dialect: 'hanoi', results: mosaicResults, version: PROTOCOL_VERSION } });
  const beforeMosaic = window.document.getElementById('zoopdog-popup-body').innerHTML;
  port.onmessage({ data: { type: 'popup-style', style: 'sense-mosaic', version: PROTOCOL_VERSION } });
  assert.equal(window.document.documentElement.dataset.zdPopupStyle, 'sense-mosaic');
  assert.equal(sent.at(-1).dimensions.width, 304);
  assert.equal(window.document.getElementById('zoopdog-popup-body').innerHTML, beforeMosaic);
  port.onmessage({ data: { type: 'view', view: 'peek', version: PROTOCOL_VERSION } });
  assert.equal(sent.at(-1).dimensions.width, 0, 'Peek does not request Mosaic width');
  window.close();
});

// The website demo end to end, with the page, Dexie and the frame stubbed: a hover waits for the
// dictionary, asks the store for the word and the phrases after it, and shows the longest match.
// The website demo (js/popupdict.js) in a vm with its page stubbed; resolves once it has started.
async function startWebsiteDemo(options = {}) {
  const vm = require('node:vm');
  const source = fs.readFileSync(path.join(repoRoot, 'js/popupdict.js'), 'utf8');
  const listeners = {};
  const on = (owner) => (type, fn) => {
    (listeners[owner + ':' + type] || (listeners[owner + ':' + type] = [])).push(fn);
  };
  const element = (owner) => ({
    style: {},
    dataset: {},
    hidden: false,
    disabled: false,
    value: 'hanoi',
    addEventListener: on(owner),
  });
  const styleMenu = { ...element('style'), ownerDocument: { createElement: () => ({}) }, replaceChildren() {} };
  const elements = {
    textfield: element('field'),
    'dictionary-status': element('status'),
    'popup-style-menu': styleMenu,
    'dictionary-retry': element('retry'),
    'dialect-menu': element('menu'),
    'loading-message': element('loading'),
    instructions: element('instructions'),
  };
  const textNode = { nodeType: 3 };
  const shown = [];
  const hidden = [];
  const highlighted = [];
  const queries = [];
  const rows = (options.words || ['con chó', 'con']).map((key) => ({ key, headwords: [key], en: [] }));
  class Dexie {
    constructor() {
      this.entries = {
        where: () => ({
          startsWithIgnoreCase: (prefix) => ({
            uniqueKeys: async () => {
              queries.push(prefix);
              return ['con chó'];
            },
          }),
          anyOfIgnoreCase: (candidates) => ({
            distinct: () => ({
              toArray: async () => {
                queries.push(candidates);
                return options.words
                  ? rows.filter((row) => candidates.some((candidate) => candidate.toLowerCase() === row.key))
                  : rows.slice();
              },
            }),
          }),
        }),
      };
    }
    version() {
      return { stores() {} };
    }
  }
  const context = vm.createContext({
    console,
    setTimeout() {},
    Array,
    Promise,
    TextEncoder,
    alert() {},
    document: {
      readyState: 'complete',
      getElementById: (id) => elements[id],
      getElementsByClassName: () => [],
      addEventListener() {},
      elementFromPoint: () => ({ childNodes: options.nodes || [textNode] }),
      body: { append() {} },
      createElement: () => ({ classList: { add() {} } }),
    },
    navigator: { userAgent: 'Chrome' },
    location: { protocol: 'https:' },
    Pace: { on() {} },
    Dexie,
    zdBrowserRuntime: require('../zd-extension/js/zd-browser-runtime.js'),
    zdDictionaryRuntime: {
      STATES,
      createDexieAdapter: () => ({}),
      createCoordinator: () => ({ ensureReady: async () => ({ state: 'ready-current', entryCount: 2 }) }),
    },
    Highlighter: class {
      constructor() {
        this.highlights = [];
      }
      off() {}
      on(node, begin, words, toDash) {
        highlighted.push({ node, begin, words, toDash });
        this.highlights = [{ words }];
      }
    },
    ResultFrame: class {
      async inject() {}
      hide() {
        hidden.push(true);
      }
      async populate(results) {
        shown.push(results.map((row) => row.key));
      }
      async show(rect) {
        shown.push(rect);
      }
    },
    getWordAndContext: options.originAt || (() => ({ word: 'Con', context: 'Con chó chạy', node: textNode, begin: 0 })),
    generateCandidates: options.words
      ? zdWords.generateCandidates
      : (context, words) => ['con chó', 'con'].slice(0, words),
    zdDashFallback: zdWords.zdDashFallback,
    zdMostWords: (keys) => keys.length + 1,
    mouseInRects: () => false,
  });
  context.window = context;
  context.window.addEventListener = on('window');
  if (options.requestAnimationFrame) context.window.requestAnimationFrame = options.requestAnimationFrame;
  vm.runInContext(fs.readFileSync(path.join(repoRoot, 'zd-extension/js/zd-looks.js'), 'utf8'), context);
  vm.runInContext(source, context);
  await new Promise((resolve) => setImmediate(resolve));
  return { listeners, queries, shown, elements, highlighted, hidden };
}

test('website demo: a hover over the text field shows the longest stored match', async () => {
  const { listeners, queries, shown, elements } = await startWebsiteDemo();
  listeners['field:mousemove'].forEach((fn) => fn({ clientX: 5, clientY: 5 }));
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(queries, ['Con ', ['con chó', 'con']]);
  assert.deepEqual(shown, [['con chó', 'con'], { words: 2 }], 'the two-word match is highlighted and shown');
  assert.equal(elements['dictionary-status'].textContent, 'Dictionary ready (2 entries).');
});

test('website demo: a word behind a dash is looked up by itself when the whole has no entry', async () => {
  const node = {};
  const part = { word: 'Huế', context: 'Huế', begin: 7 };
  const demo = await startWebsiteDemo({
    nodes: [node],
    words: ['hà nội', 'hà', 'huế'],
    originAt: (point) =>
      point.x === 1
        ? { word: 'Hà', context: 'Hà Nội-Huế', node, begin: 0, part: null }
        : { word: 'Nội-Huế', context: 'Nội-Huế', node, begin: 3, part },
  });
  for (const x of [1, 2]) {
    demo.listeners['field:mousemove'][0]({ clientX: x, clientY: 5 });
    for (let i = 0; i < 12; i++) await new Promise((resolve) => setImmediate(resolve));
  }
  assert.deepEqual(
    demo.shown.filter((one) => Array.isArray(one)),
    [['hà nội', 'hà'], ['huế']]
  );
  assert.deepEqual(demo.highlighted, [
    { node, begin: 0, words: 2, toDash: true },
    { node, begin: 7, words: 1, toDash: true },
  ]);
});

// Touch screens have no hover (docs/2026-12-14-visual-review.md, /popupdict.html P1): a tap on the
// text looks the word up the same way; a mouse's pointerup leaves it to mousemove.
test('website demo: a tap on the text field shows the word, a mouse click adds nothing', async () => {
  const demo = await startWebsiteDemo();
  (demo.listeners['field:pointerup'] || []).forEach((fn) => fn({ pointerType: 'mouse', clientX: 5, clientY: 5 }));
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(demo.shown, []);
  assert.ok(demo.listeners['field:pointerup'], 'the text field listens for taps');
  demo.listeners['field:pointerup'].forEach((fn) => fn({ pointerType: 'touch', clientX: 5, clientY: 5 }));
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(demo.shown, [['con chó', 'con'], { words: 2 }]);
});

test('website demo: touch supersedes an older queued mouse move', async () => {
  const nodes = [{}, {}];
  let frame;
  const demo = await startWebsiteDemo({
    nodes,
    requestAnimationFrame: (fn) => {
      frame = fn;
      return 1;
    },
    originAt: (point) => ({
      word: point.x === 1 ? 'Old' : 'Con',
      context: 'Con chó chạy',
      node: nodes[point.x === 1 ? 0 : 1],
      begin: 0,
    }),
  });
  demo.listeners['field:mousemove'][0]({ clientX: 1, clientY: 5 });
  demo.listeners['field:pointerup'][0]({ pointerType: 'touch', clientX: 2, clientY: 5 });
  frame();
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(demo.queries[0], 'Con ');
  assert.equal(demo.highlighted.at(-1).node, nodes[1]);
});

test('website demo: the same word at a different text offset is looked up again', async () => {
  const node = {};
  const demo = await startWebsiteDemo({
    nodes: [node],
    originAt: (point) => ({ word: 'Con', context: 'Con chó chạy', node, begin: point.x }),
  });
  demo.listeners['field:mousemove'][0]({ clientX: 1, clientY: 5 });
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
  demo.listeners['field:mousemove'][0]({ clientX: 2, clientY: 5 });
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(
    demo.highlighted.map((item) => item.begin),
    [1, 2]
  );
});

test('website demo: the same word in another node is looked up and repeated moves retain its popup', async () => {
  const nodes = [{}, {}];
  const demo = await startWebsiteDemo({
    nodes,
    originAt: (point) => ({ word: 'Con', context: 'Con chó chạy', node: nodes[point.x - 1], begin: 0 }),
  });
  const move = (x) => demo.listeners['field:mousemove'][0]({ clientX: x, clientY: 5 });
  const settle = async () => {
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
  };
  move(1);
  await settle();
  move(2);
  await settle();
  assert.deepEqual(
    demo.highlighted.map((item) => item.node),
    nodes
  );
  const hides = demo.hidden.length;
  move(2);
  await settle();
  assert.equal(demo.hidden.length, hides, 'a repeated move must not hide the visible result');
});

test('popup view messages only accept the three known views and a bare dismiss acknowledgement', () => {
  for (const view of ['classic', 'peek', 'deep-dive']) {
    const message = { type: 'view', view, version: PROTOCOL_VERSION };
    assert.equal(validateParentMessage(message), true);
    assert.equal(validateFrameMessage(message), true);
    assert.equal(validateFrameMessage({ ...message, extra: 'unexpected' }), false);
    assert.equal(validateParentMessage({ ...message, version: 0 }), false);
  }
  assert.equal(validateParentMessage({ type: 'view', view: 'unregistered', version: PROTOCOL_VERSION }), false);
  assert.equal(validateFrameMessage({ type: 'dismiss', version: PROTOCOL_VERSION }), true);
  assert.equal(validateFrameMessage({ type: 'dismiss', move: true, version: PROTOCOL_VERSION }), false);
  assert.equal(validateParentMessage({ type: 'dismiss', version: PROTOCOL_VERSION }), false);
});
