'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { atomicWrite } = require('./lib/fsutil');
const { absolute } = require('./lib/paths');
const { normalizeTerm } = require('./lib/text');
const { definitionKey } = require('./lib/sources');
const { readUserNomEntries } = require('./user-nom-entries');
const { readUserViWords, toSourceEntries } = require('./lib/user-vi-words');
const { ownerLeads, joinToneTwins } = require('./lib/tone-twins');
const { loadChunomLayer } = require('./chunom-standard-layer');
const { indexEntriesByKey } = require('./lib/nom-merge');
const { buildNomOrderIndex, hoistPreferredRows } = require('./user-nom-order');
const {
  groupEntries,
  validateGroupedEntries,
  buildCollisionReport,
  formatCollisionDiagnostics,
} = require('./lib/dictionary-identity');

// Bumped from 1 -> 2 with the move from one row per source headword to one grouped row per
// normalized lookup key (see openspec/changes/normalize-dictionary-entry-identity). The runtime
// coordinator treats a schema-version mismatch as "not usable," so browsers holding the old
// per-headword rows always get a full replace rather than a mix of old and new row shapes.
const METADATA_SCHEMA_VERSION = 2;

/** @typedef {import('./lib/nom-merge').NomEntry} NomEntry */
/** @typedef {import('./user-nom-entries').UserNomEntry} UserNomEntry */
/** @typedef {import('./user-nom-order').NomOrderEntry} NomOrderEntry */
/** @typedef {(target: string, content: string | NodeJS.ArrayBufferView) => void} WriteFile */

/** @param {any} entry @param {number} index */
function validateEntry(entry, index) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    throw new TypeError(`Dictionary entry ${index} must be an object`);
  }
  if (typeof entry.vn !== 'string' || !entry.vn) {
    throw new TypeError(`Dictionary entry ${index} must have a Vietnamese headword`);
  }
  if (!Array.isArray(entry.en)) {
    throw new TypeError(`Dictionary entry ${index} definitions must be an array`);
  }
  for (const [definitionIndex, definition] of entry.en.entries()) {
    if (
      !definition ||
      typeof definition !== 'object' ||
      typeof definition.def !== 'string' ||
      typeof definition.pos !== 'string'
    ) {
      throw new TypeError(`Dictionary entry ${index} definition ${definitionIndex} must contain string def and pos`);
    }
  }
}

// The extension renders an entry's definitions in the order they are stored, and its
// Chu Nom renderings are definitions like any other -- so the display order the reader
// chose is applied here, to `en`, rather than to a candidate list the extension never
// builds. Every entry sharing a normalized headword is reordered; a headword with no
// entry at all is skipped, since adding terms is the `user_nom_entries/` shard store's job.
/** @param {NomEntry[]} entries @param {NomOrderEntry[]} orderEntries @returns {number} entries reordered */
function applyUserNomOrderToEntries(entries, orderEntries) {
  const index = buildNomOrderIndex(orderEntries);
  if (!index.size) {
    return 0;
  }

  let reordered = 0;
  for (const entry of entries) {
    const preferred = index.get(normalizeTerm(entry.vn));
    if (!preferred) {
      continue;
    }
    entry.en = hoistPreferredRows(
      entry.en || [],
      preferred,
      (definition) => definition.def,
      (value) => ({ def: value, pos: '' })
    );
    reordered += 1;
  }
  return reordered;
}

// `user_nom_entries/` is the sole authority on whether a term already has a hand-made
// Chu Nom rendering, and both userscript builders already fold it into their embedded data.
// The extension reads this generated dictionary instead, so the same fold has to happen here
// or a hand-maintained entry is simply invisible in the extension popup.
//
// Renderings lead the entry, the way every other Chu Nom row in this dictionary does, and the
// explanations follow the glosses vnedict2.json already carried; the order file runs after
// this, so it still has the final say over which rendering comes first.
/** @param {NomEntry[]} entries @param {UserNomEntry[]} userEntries @returns {number} entries added or changed */
function mergeUserNomEntriesIntoEntries(entries, userEntries) {
  if (!userEntries.length) {
    return 0;
  }

  const byKey = indexEntriesByKey(entries);

  let merged = 0;
  for (const userEntry of userEntries) {
    const matches = byKey.get(userEntry.key);

    if (!matches) {
      const created = {
        vn: userEntry.vi,
        en: [
          ...userEntry.nom.map((nom) => ({ def: nom, pos: '' })),
          ...userEntry.explain.map((explain) => ({ def: explain, pos: '' })),
        ],
      };
      entries.push(created);
      byKey.set(userEntry.key, [created]);
      merged += 1;
      continue;
    }

    for (const existing of matches) {
      existing.en = existing.en || [];
      const before = JSON.stringify(existing.en);
      const seen = new Set(existing.en.map((item) => definitionKey(item.def, item.pos)));
      const unseen = (/** @type {string[]} */ values) =>
        values
          .map((value) => ({ def: value, pos: '' }))
          .filter((row) => {
            const key = definitionKey(row.def, row.pos);
            if (seen.has(key)) {
              return false;
            }
            seen.add(key);
            return true;
          });

      const nomRows = unseen(userEntry.nom);
      const explainRows = unseen(userEntry.explain);
      existing.en = hoistPreferredRows(
        [...nomRows, ...existing.en, ...explainRows],
        userEntry.nom,
        (definition) => definition.def,
        (value) => ({ def: value, pos: '' })
      );
      if (JSON.stringify(existing.en) !== before) {
        merged += 1;
      }
    }
  }

  return merged;
}

// "hoà bình" and "hòa bình" say the same (scripts/lib/tone-twins.js): changed rows stay in place, new spellings follow at the end.
/** @param {import('./lib/dictionary-identity').GroupedEntry[]} groups @param {import('./lib/tone-twins').OwnerLeads} leads */
function withToneTwins(groups, leads) {
  const byKey = new Map(groups.map((group) => [group.key, group]));
  joinToneTwins([...byKey.keys()], (key) => byKey.get(key), leads).forEach((group, key) => byKey.set(key, group));
  return [...byKey.values()];
}

// `entries` here are already grouped rows ({key, headwords, en}), produced by
// `scripts/lib/dictionary-identity.js`. Kept as a separate step from grouping so callers that
// already have grouped rows (tests, other tooling) can serialize them directly.
/** @param {import('./lib/dictionary-identity').GroupedEntry[]} entries */
function serializeRuntimeDictionary(entries) {
  validateGroupedEntries(entries);
  return JSON.stringify(entries);
}

/** @param {string | Buffer} dictionaryBytes */
function buildMetadata(dictionaryBytes) {
  const entries = JSON.parse(String(dictionaryBytes));
  if (!Array.isArray(entries)) {
    throw new TypeError('Runtime dictionary bytes must encode an array');
  }
  const revision = crypto.createHash('sha256').update(dictionaryBytes).digest('hex');
  return {
    schemaVersion: METADATA_SCHEMA_VERSION,
    revision,
    entryCount: entries.length,
    payload: `vnedict.${revision}.json`,
  };
}

const REVISION_PAYLOAD = /^vnedict\.[0-9a-f]{64}\.json$/;

/** @param {string} metadataPath @returns {string | null} the payload the metadata on disk names, if any */
function readPublishedPayload(metadataPath) {
  try {
    const payload = JSON.parse(fs.readFileSync(metadataPath, 'utf8')).payload;
    return typeof payload === 'string' && REVISION_PAYLOAD.test(payload) ? payload : null;
  } catch {
    return null; // no metadata yet, or a legacy/corrupt one: it names nothing to keep
  }
}

// The generation before `current`: the payload the previous metadata named, or, when that names
// nothing or `current` itself (a rebuild that changed nothing), the newest other payload on disk.
/** @param {string} directory @param {string} current @param {string | null} previousPayload @returns {string | null} */
function previousGeneration(directory, current, previousPayload) {
  if (previousPayload && previousPayload !== current) return previousPayload;
  let newest = null,
    newestTime = -Infinity;
  for (const name of fs.readdirSync(directory)) {
    if (name === current || !REVISION_PAYLOAD.test(name)) continue;
    const time = fs.statSync(path.join(directory, name)).mtimeMs;
    if (time > newestTime) {
      newest = name;
      newestTime = time;
    }
  }
  return newest;
}

// Every revision leaves a ~10 MB immutable payload; without pruning they pile up in each checkout.
// Keeps the payload just published and the generation before it (previousGeneration: a client that
// read the old pointer may still be fetching it); every other `vnedict.<64 hex>.json` beside the
// metadata goes. Runs only after the new metadata is in place.
/**
 * @param {string} directory @param {string[]} keep payload file names
 * @returns {{removed: string[], kept: string[], keptBytes: number}}
 */
function pruneRevisionPayloads(directory, keep) {
  /** @type {string[]} */
  const removed = [];
  /** @type {string[]} */
  const kept = [];
  let keptBytes = 0;
  for (const name of fs
    .readdirSync(directory)
    .filter((file) => REVISION_PAYLOAD.test(file))
    .sort()) {
    const file = path.join(directory, name);
    if (keep.includes(name)) {
      kept.push(name);
      keptBytes += fs.statSync(file).size;
    } else {
      fs.rmSync(file, { force: true });
      removed.push(name);
    }
  }
  return { removed, kept, keptBytes };
}

// Write immutable revision-addressed bytes before switching metadata. New readers follow that
// pointer; the legacy mutable dictionary remains for old clients, with rollback on metadata
// write failure. Old clients can still observe the mutable file between the two renames.
// `prune` (the local build sets it; a static deployment does not) then removes older payloads.
/**
 * @param {string} dictionaryPath @param {string | Buffer} dictionaryBytes @param {string} metadataPath @param {string | Buffer} metadataBytes
 * @param {{write?: WriteFile, prune?: boolean}} [options]
 * @returns {ReturnType<typeof pruneRevisionPayloads> | null} what pruning removed and kept, when it ran
 */
function publishDictionaryAndMetadata(
  dictionaryPath,
  dictionaryBytes,
  metadataPath,
  metadataBytes,
  { write = atomicWrite, prune = false } = {}
) {
  const metadata = JSON.parse(String(metadataBytes));
  const previousPayload = prune ? readPublishedPayload(metadataPath) : null;
  if (metadata.payload !== undefined) {
    const revision = crypto.createHash('sha256').update(dictionaryBytes).digest('hex');
    if (metadata.revision !== revision || metadata.payload !== `vnedict.${revision}.json`) {
      throw new Error('Invalid revision-specific dictionary payload');
    }
    const immutablePath = path.join(path.dirname(metadataPath), metadata.payload);
    if (fs.existsSync(immutablePath)) {
      if (!fs.readFileSync(immutablePath).equals(Buffer.from(dictionaryBytes))) {
        throw new Error(`Existing immutable payload differs: ${immutablePath}`);
      }
    } else write(immutablePath, dictionaryBytes);
  }
  const previousDictionary = fs.existsSync(dictionaryPath) ? fs.readFileSync(dictionaryPath) : null;
  write(dictionaryPath, dictionaryBytes);
  try {
    write(metadataPath, metadataBytes);
  } catch (error) {
    if (previousDictionary === null) {
      fs.rmSync(dictionaryPath, { force: true });
    } else {
      write(dictionaryPath, previousDictionary);
    }
    throw error;
  }
  if (!prune || metadata.payload === undefined) {
    return null;
  }
  const directory = path.dirname(metadataPath);
  const previous = previousGeneration(directory, metadata.payload, previousPayload);
  return pruneRevisionPayloads(directory, [metadata.payload, ...(previous ? [previous] : [])]);
}

/**
 * @param {{sourcePath?: string, dictionaryPath?: string, metadataPath?: string, collisionsPath?: string,
 *   orderPath?: string, userNomPath?: string, userViWordsPath?: string, chunomPath?: string, write?: WriteFile}} [options]
 */
function buildRuntimeDictionary({
  sourcePath = absolute.dictionary,
  dictionaryPath = absolute.runtimeDictionary,
  metadataPath = absolute.runtimeDictionaryMetadata,
  collisionsPath = absolute.runtimeDictionaryCollisions,
  orderPath = absolute.userNomOrder,
  userNomPath = absolute.userNomEntries,
  userViWordsPath = path.join(path.dirname(sourcePath), path.basename(absolute.userViWords)),
  chunomPath = absolute.chunomStandard,
  write,
} = {}) {
  // The owner's own meaning of a word comes before the dictionary's.
  const userViWords = readUserViWords(userViWordsPath);
  const entries = toSourceEntries(userViWords).concat(JSON.parse(fs.readFileSync(sourcePath, 'utf8')));
  const userEntries = readUserNomEntries(userNomPath);
  const chunom = loadChunomLayer({ chunomPath, orderPath, userEntries });
  chunom.fold(entries); // in memory, behind the dictionary's own Nom forms
  const merged = mergeUserNomEntriesIntoEntries(entries, userEntries);
  const reordered = applyUserNomOrderToEntries(entries, chunom.orderRows);
  // Grouping (scripts/lib/dictionary-identity.js) runs last, once per build, after every
  // source row (base dictionary + hand-maintained Chu Nom + display order) has settled into
  // its final `{vn, en}` shape -- so a normalized-key collision is resolved exactly once, on
  // the fully-merged data, rather than per source.
  const groups = withToneTwins(groupEntries(entries), ownerLeads(chunom.userOrderRows, userEntries, userViWords));
  const report = buildCollisionReport(groups);
  const dictionaryBytes = serializeRuntimeDictionary(groups);
  const metadata = buildMetadata(dictionaryBytes);
  const pruned = publishDictionaryAndMetadata(
    dictionaryPath,
    dictionaryBytes,
    metadataPath,
    `${JSON.stringify(metadata, null, 2)}\n`,
    write ? { write, prune: true } : { prune: true }
  );
  (write || atomicWrite)(collisionsPath, `${JSON.stringify(report, null, 2)}\n`);
  return { dictionaryPath, metadataPath, collisionsPath, metadata, report, merged, reordered, pruned };
}

function main() {
  const result = buildRuntimeDictionary();
  console.log(`Built ${result.dictionaryPath}`);
  console.log(`Built ${result.metadataPath}`);
  console.log(`Built ${result.collisionsPath}`);
  console.log(`Revision ${result.metadata.revision} (${result.metadata.entryCount} entries)`);
  if (result.pruned) {
    const { kept, keptBytes, removed } = result.pruned;
    const megabytes = (keptBytes / 1e6).toFixed(1);
    console.log(`Revision payloads kept: ${kept.length} (${megabytes} MB); removed ${removed.length} older`);
  }
  if (result.merged) {
    console.log(`Merged ${result.merged} hand-maintained Chu Nom entries`);
  }
  if (result.reordered) {
    console.log(`Applied Chu Nom display order to ${result.reordered} entries`);
  }
  if (result.report.collisionCount) {
    console.log(`${result.report.collisionCount} normalized-key collisions (key=headwordCount/senseCount):`);
    formatCollisionDiagnostics(result.report).forEach((line) => console.log(`  ${line}`));
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  METADATA_SCHEMA_VERSION,
  applyUserNomOrderToEntries,
  buildMetadata,
  buildRuntimeDictionary,
  mergeUserNomEntriesIntoEntries,
  publishDictionaryAndMetadata,
  serializeRuntimeDictionary,
  validateEntry,
};

// Re-exported so callers that only need the grouping step (e.g. the popup-userscript builder,
// tests) do not have to import scripts/lib/dictionary-identity.js separately.
module.exports.groupEntries = groupEntries;
module.exports.buildCollisionReport = buildCollisionReport;
module.exports.formatCollisionDiagnostics = formatCollisionDiagnostics;
