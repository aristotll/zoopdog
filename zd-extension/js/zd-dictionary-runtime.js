'use strict';

// Bumped from 1 -> 2 when the runtime dictionary moved from one row per source headword
// ({vn, en}) to one grouped row per normalized lookup key ({key, headwords, en}); see
// openspec/changes/normalize-dictionary-entry-identity. A schema-version mismatch makes
// `installedStateIsUsable` treat the installed rows as unusable, so the coordinator always
// performs a full `adapter.replace()` rather than mixing old and new row shapes.
const ZD_DICTIONARY_METADATA_SCHEMA_VERSION = 2;

/** @typedef {{schemaVersion: number, revision: string, entryCount: number, payload?: string}} DictionaryMetadata */
/** @typedef {{state: string, revision?: string, entryCount?: number, verification?: string, error?: {code: string, message: string, remedy: string}}} DictionaryReadiness */
/** @typedef {{code: string, remedy: string}} ErrorDefinition */

const STATES = Object.freeze({
  READY_CURRENT: 'ready-current',
  READY_REFRESHED: 'ready-refreshed',
  READY_STALE: 'ready-stale',
  UNAVAILABLE: 'unavailable'
});

const ERRORS = Object.freeze({
  METADATA_FETCH: Object.freeze({
    code: 'metadata-fetch',
    remedy: 'Retry loading the dictionary metadata.'
  }),
  METADATA_INVALID: Object.freeze({
    code: 'metadata-invalid',
    remedy: 'Rebuild the runtime dictionary metadata and retry.'
  }),
  PAYLOAD_FETCH: Object.freeze({
    code: 'payload-fetch',
    remedy: 'Retry loading the dictionary data.'
  }),
  PAYLOAD_INVALID: Object.freeze({
    code: 'payload-invalid',
    remedy: 'Rebuild the runtime dictionary and retry.'
  }),
  DIGEST_MISMATCH: Object.freeze({
    code: 'digest-mismatch',
    remedy: 'Rebuild the dictionary and metadata together, then retry.'
  }),
  DIGEST_UNAVAILABLE: Object.freeze({
    code: 'digest-unavailable',
    remedy: 'Use a secure context or update the dictionary to revision-specific metadata, then retry.'
  }),
  TRANSACTION_FAILED: Object.freeze({
    code: 'transaction-failed',
    remedy: 'Retry the dictionary update; the previous dictionary was preserved.'
  })
});

class RuntimeError extends Error {
  /** @param {ErrorDefinition} definition @param {string} [message] @param {unknown} [cause] */
  constructor(definition, message, cause) {
    super(message || definition.code, cause ? {cause} : undefined);
    this.name = 'RuntimeError';
    this.code = definition.code;
    this.remedy = definition.remedy;
  }
}

/** @param {ErrorDefinition} definition @param {string} [message] @param {unknown} [cause] */
function runtimeError(definition, message, cause) {
  return new RuntimeError(definition, message, cause);
}

/** @param {any} metadata @returns {DictionaryMetadata} */
function validateMetadata(metadata) {
  const valid = metadata
    && typeof metadata === 'object'
    && !Array.isArray(metadata)
    && metadata.schemaVersion === ZD_DICTIONARY_METADATA_SCHEMA_VERSION
    && typeof metadata.revision === 'string'
    && /^[a-f0-9]{64}$/u.test(metadata.revision)
    && (metadata.payload === undefined || metadata.payload === `vnedict.${metadata.revision}.json`)
    && Number.isSafeInteger(metadata.entryCount)
    && metadata.entryCount >= 0;
  if (!valid) {
    throw runtimeError(ERRORS.METADATA_INVALID, 'Invalid runtime dictionary metadata');
  }
  return metadata;
}

// Grouped-row shape ({key, headwords, en}) -- see scripts/lib/dictionary-identity.js, the
// single definition of this schema shared between the Node build tooling and this browser
// runtime. A row still carrying the old per-headword `{vn, en}` shape (no `key`/`headwords`)
// is rejected here rather than silently accepted, so old and new schemas can never mix.
/** @param {any} entry @param {number} index */
function validateDictionaryEntry(entry, index) {
  const valid = entry
    && typeof entry === 'object'
    && !Array.isArray(entry)
    && typeof entry.key === 'string'
    && entry.key.length > 0
    && Array.isArray(entry.headwords)
    && entry.headwords.length > 0
    && entry.headwords.every((/** @type {any} */ headword) => typeof headword === 'string' && headword.length > 0)
    && Array.isArray(entry.en)
    && entry.en.every((/** @type {any} */ sense) => sense
      && typeof sense === 'object'
      && typeof sense.def === 'string'
      && typeof sense.pos === 'string'
      && (sense.headword === undefined || typeof sense.headword === 'string')
      && Object.keys(sense).every((/** @type {string} */ prop) => prop === 'def' || prop === 'pos' || prop === 'headword'));
  if (!valid) {
    throw runtimeError(
      ERRORS.PAYLOAD_INVALID,
      `Invalid runtime dictionary entry at index ${index}`
    );
  }
}

/** @param {string} dictionaryText @param {any} metadata */
function parseDictionary(dictionaryText, metadata) {
  validateMetadata(metadata);
  let entries;
  try {
    entries = JSON.parse(dictionaryText);
  } catch (cause) {
    throw runtimeError(ERRORS.PAYLOAD_INVALID, 'Runtime dictionary is not valid JSON', cause);
  }
  if (!Array.isArray(entries) || entries.length !== metadata.entryCount) {
    throw runtimeError(ERRORS.PAYLOAD_INVALID, 'Runtime dictionary entry count does not match metadata');
  }
  entries.forEach(validateDictionaryEntry);
  return entries;
}

/** @param {{entryCount: number, metadata?: any} | null | undefined} installed */
function installedStateIsUsable(installed) {
  if (!installed || installed.entryCount < 0) return false;
  try {
    const metadata = validateMetadata(installed.metadata);
    return metadata.entryCount === installed.entryCount;
  } catch (_error) {
    return false;
  }
}

/**
 * @param {string} state
 * @param {DictionaryMetadata | null | undefined} metadata
 * @param {string | null} [verification]
 * @param {{code: string, message: string, remedy: string} | null} [error]
 */
function resultFor(state, metadata, verification, error) {
  /** @type {DictionaryReadiness} */
  const result = {state};
  if (metadata) {
    result.revision = metadata.revision;
    result.entryCount = metadata.entryCount;
  }
  if (verification) result.verification = verification;
  if (error) {
    result.error = {code: error.code, message: error.message, remedy: error.remedy};
  }
  return result;
}

/** @param {any} error @param {ErrorDefinition} definition */
function classifyFailure(error, definition) {
  if (error instanceof RuntimeError) return error;
  return runtimeError(definition, error && error.message ? error.message : definition.code, error);
}

/**
 * Where a coordinator gets and keeps the dictionary (see `createCoordinator`).
 * @typedef {object} DictionarySource
 * @property {any} adapter
 * @property {() => Promise<any>} fetchMetadata
 * @property {(metadata: DictionaryMetadata) => Promise<string>} fetchDictionaryText
 * @property {((text: string) => Promise<string>) | undefined} [digest]
 * @property {(state: DictionaryReadiness) => void} onState
 */

// A failed step leaves the installed dictionary in use when it is still whole, else nothing.
/** @param {any} installed @param {RuntimeError} failure */
function fallbackResult(installed, failure) {
  const state = installedStateIsUsable(installed) ? STATES.READY_STALE : STATES.UNAVAILABLE;
  return resultFor(state, installed && installed.metadata, null, failure);
}

// Fetches and checks the dictionary the metadata names, verifying its digest; throws a RuntimeError.
/** @param {DictionarySource} source @param {DictionaryMetadata} metadata @param {string} dictionaryText */
async function verifiedEntries({digest}, metadata, dictionaryText) {
  const entries = parseDictionary(dictionaryText, metadata);
  if (!metadata.payload && typeof digest !== 'function') {
    throw runtimeError(ERRORS.DIGEST_UNAVAILABLE, 'Cannot verify a mutable legacy dictionary without SHA-256');
  }
  if (typeof digest === 'function') {
    const actualRevision = await digest(dictionaryText);
    if (actualRevision !== metadata.revision) {
      throw runtimeError(ERRORS.DIGEST_MISMATCH, 'Runtime dictionary digest does not match metadata');
    }
    return {entries, verification: 'sha256'};
  }
  return {entries, verification: 'shape-and-count'};
}

// One refresh: compare the installed revision with the published one and replace the rows when they
// differ (or when forced). Every outcome is reported to `onState` and returned; nothing throws.
/**
 * @param {DictionarySource} source @param {boolean} force @param {any} [metadataOverride] @param {boolean} [retriedLegacy]
 * @returns {Promise<DictionaryReadiness>}
 */
async function refreshDictionary(source, force, metadataOverride, retriedLegacy = false) {
  const {adapter, fetchMetadata, fetchDictionaryText, onState} = source;
  const report = (/** @type {DictionaryReadiness} */ result) => {
    onState(result);
    return result;
  };
  let installed = null;
  try {
    installed = await adapter.readState();
  } catch (_error) {
    installed = null;
  }

  let metadata;
  try {
    metadata = validateMetadata(metadataOverride || await fetchMetadata());
  } catch (error) {
    return report(fallbackResult(installed, classifyFailure(error, ERRORS.METADATA_FETCH)));
  }

  if (!force && installedStateIsUsable(installed)
      && installed.metadata.revision === metadata.revision
      && installed.metadata.schemaVersion === metadata.schemaVersion) {
    return report(resultFor(STATES.READY_CURRENT, metadata, 'revision'));
  }

  let dictionaryText;
  try {
    dictionaryText = await fetchDictionaryText(metadata);
  } catch (error) {
    return report(fallbackResult(installed, classifyFailure(error, ERRORS.PAYLOAD_FETCH)));
  }

  let verified;
  try {
    verified = await verifiedEntries(source, metadata, dictionaryText);
  } catch (error) {
    // Legacy metadata names a mutable payload. If publication switched generations
    // between the two reads, retry once only after observing a different pointer.
    if (!metadata.payload && !retriedLegacy) {
      try {
        const latest = validateMetadata(await fetchMetadata());
        if (latest.revision !== metadata.revision) return refreshDictionary(source, force, latest, true);
      } catch (_retryError) { /* retain the original validation failure */ }
    }
    return report(fallbackResult(installed, classifyFailure(error, ERRORS.PAYLOAD_INVALID)));
  }

  try {
    await adapter.replace(verified.entries, metadata);
  } catch (error) {
    return report(fallbackResult(installed, classifyFailure(error, ERRORS.TRANSACTION_FAILED)));
  }

  return report(resultFor(STATES.READY_REFRESHED, metadata, verified.verification));
}

/**
 * @param {object} options
 * @param {any} options.adapter
 * @param {() => Promise<any>} options.fetchMetadata
 * @param {(metadata: DictionaryMetadata) => Promise<string>} options.fetchDictionaryText
 * @param {((text: string) => Promise<string>) | undefined} [options.digest]
 * @param {(state: DictionaryReadiness) => void} [options.onState]
 */
function createCoordinator({adapter, fetchMetadata, fetchDictionaryText, digest, onState = () => {}}) {
  if (!adapter || typeof adapter.readState !== 'function' || typeof adapter.replace !== 'function') {
    throw new TypeError('Dictionary coordinator requires a database adapter');
  }
  /** @type {DictionarySource} */
  const source = {adapter, fetchMetadata, fetchDictionaryText, digest, onState};
  /** @type {{promise: Promise<DictionaryReadiness>, forced: boolean} | null} */
  let current = null;
  /** @type {Promise<DictionaryReadiness> | null} */
  let queuedForce = null;

  /** @param {boolean} force */
  function startRun(force) {
    const promise = refreshDictionary(source, force);
    current = {promise, forced: force};
    promise.finally(() => {
      if (current && current.promise === promise) current = null;
    });
    return promise;
  }

  // A force request that arrives while an ordinary (non-forced) run is already in flight
  // cannot join it -- that run may resolve to `ready-current` and skip the replacement the
  // caller asked for. Queue exactly one forced follow-up run instead of starting a second one
  // in parallel, and coalesce any further force requests into that same queued follow-up.
  function ensureReady({force = false} = {}) {
    if (!current) return startRun(force);
    if (!force || current.forced) return current.promise;
    if (queuedForce) return queuedForce;
    queuedForce = current.promise.catch(() => {}).then(() => startRun(true));
    queuedForce.finally(() => {
      queuedForce = null;
    });
    return queuedForce;
  }

  return {ensureReady};
}

/** @param {any} db */
function createDexieAdapter(db) {
  return {
    async readState() {
      const [metadata, entryCount] = await Promise.all([
        db.metadata.get('dictionary'),
        db.entries.count()
      ]);
      return {metadata, entryCount};
    },
    /** @param {any[]} entries @param {DictionaryMetadata} metadata */
    replace(entries, metadata) {
      return db.transaction('rw', db.entries, db.metadata, async () => {
        await db.entries.clear();
        await db.entries.bulkAdd(entries);
        await db.metadata.put({...metadata, key: 'dictionary'});
        const actualCount = await db.entries.count();
        if (actualCount !== metadata.entryCount) {
          throw runtimeError(ERRORS.TRANSACTION_FAILED, 'IndexedDB row count does not match metadata');
        }
      });
    }
  };
}

const zdDictionaryRuntime = {
  ERRORS,
  STATES,
  RuntimeError,
  createCoordinator,
  createDexieAdapter,
  installedStateIsUsable,
  parseDictionary,
  validateDictionaryEntry,
  validateMetadata
};

if (typeof globalThis !== 'undefined') {
  /** @type {any} */ (globalThis).zdDictionaryRuntime = zdDictionaryRuntime;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = zdDictionaryRuntime;
}
