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
 * @param {object} options
 * @param {any} options.adapter
 * @param {(signal?: AbortSignal) => Promise<any>} options.fetchMetadata
 * @param {(metadata: DictionaryMetadata, signal?: AbortSignal) => Promise<string>} options.fetchDictionaryText
 * @param {((text: string) => Promise<string>) | undefined} [options.digest]
 * @param {(state: DictionaryReadiness) => void} [options.onState]
 * @param {(metadata: DictionaryMetadata) => void} [options.onCached]
 * @param {number} [options.deadlineMs]
 */
function createCoordinator({adapter, fetchMetadata, fetchDictionaryText, digest, onState = () => {}, onCached = () => {}, deadlineMs = 12000}) {
  if (!adapter || typeof adapter.readState !== 'function' || typeof adapter.replace !== 'function') {
    throw new TypeError('Dictionary coordinator requires a database adapter');
  }
  /** @type {{promise: Promise<DictionaryReadiness>, forced: boolean} | null} */
  let current = null;
  /** @type {Promise<DictionaryReadiness> | null} */
  let queuedForce = null;

  /** @param {any} [fallback] */
  async function readInstalled(fallback = null) {
    try { return await adapter.readState(); } catch (_error) { return fallback; }
  }

  /** @param {DictionaryReadiness} result */
  function report(result) {
    onState(result);
    return result;
  }

  /** @param {AbortSignal} signal */
  async function recheckPublication(signal) {
    const controller = new AbortController();
    const combined = AbortSignal.any([signal, controller.signal]);
    const timer = setTimeout(() => controller.abort(new Error('Publication recovery timed out')), 3000);
    try {
      return validateMetadata(await withinBudget(combined, () => fetchMetadata(combined)));
    } catch (_error) {
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * @param {AbortSignal} signal
   * @param {RuntimeError} failure
   * @param {any} previous
   * @param {DictionaryMetadata} [verifiedPointer]
   * @param {boolean} [recheckPointer] A payload failure's starting pointer is not proof of current publication.
   */
  async function fail(signal, failure, previous, verifiedPointer, recheckPointer = false) {
    // A failed network or storage operation may have overlapped another tab's commit.
    const readFailed = Symbol('failed to read dictionary state');
    let observed = await readInstalled(readFailed);
    let installed = observed === readFailed ? previous : observed;
    if (observed !== readFailed && installedStateIsUsable(observed) && verifiedPointer &&
        samePointer(observed.metadata, verifiedPointer)) {
      if (!recheckPointer) return report(resultFor(STATES.READY_CURRENT, verifiedPointer, 'revision'));
      // Do not disguise a failed forced reload of the already installed payload.
      if (!installedStateIsUsable(previous) || !samePointer(previous.metadata, verifiedPointer)) {
        const latest = await recheckPublication(signal);
        // The installation may have changed again while the publication check was in flight.
        observed = await readInstalled(readFailed);
        if (observed !== readFailed) installed = observed;
        if (latest && samePointer(latest, verifiedPointer) && observed !== readFailed &&
            installedStateIsUsable(observed) && samePointer(observed.metadata, latest)) {
          return report(resultFor(STATES.READY_CURRENT, latest, 'revision'));
        }
      }
    }
    const usable = installedStateIsUsable(installed);
    return report(resultFor(usable ? STATES.READY_STALE : STATES.UNAVAILABLE,
      usable ? installed.metadata : null, null, failure));
  }

  /**
   * Observe an abort even when the underlying I/O does not implement AbortSignal.
   * @template T
   * @param {AbortSignal} signal
   * @param {() => Promise<T>} operation
   * @returns {Promise<T>}
   */
  function withinBudget(signal, operation) {
    return new Promise((resolve, reject) => {
      const abort = () => reject(signal.reason);
      if (signal.aborted) return abort();
      signal.addEventListener('abort', abort, {once: true});
      Promise.resolve().then(() => {
        signal.throwIfAborted();
        return operation();
      }).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
    });
  }

  /**
   * @param {AbortSignal} signal
   * @param {boolean} force
   * @param {DictionaryMetadata} [validatedPointer]
   * @param {number} [retries] One budget shared by pointer changes and transaction conflicts.
   * @param {any} [snapshot] Fresh state read after losing a transaction, possibly null.
   * @returns {Promise<DictionaryReadiness>}
   */
  async function run(signal, force, validatedPointer, retries = 1, snapshot) {
    const installed = snapshot === undefined ? await readInstalled() : snapshot;

    if (installedStateIsUsable(installed)) onCached(installed.metadata);

    let metadata;
    try {
      metadata = validatedPointer || validateMetadata(await withinBudget(signal, () => fetchMetadata(signal)));
    } catch (error) {
      return fail(signal, classifyFailure(error, ERRORS.METADATA_FETCH), installed);
    }

    if (!force && installedStateIsUsable(installed) && samePointer(installed.metadata, metadata)) {
      return report(resultFor(STATES.READY_CURRENT, metadata, 'revision'));
    }

    let dictionaryText;
    try {
      dictionaryText = await withinBudget(signal, () => fetchDictionaryText(metadata, signal));
    } catch (error) {
      return fail(signal, classifyFailure(error, ERRORS.PAYLOAD_FETCH), installed, metadata, !signal.aborted);
    }

    let entries;
    let verification = 'shape-and-count';
    try {
      entries = parseDictionary(dictionaryText, metadata);
      if (!metadata.payload && typeof digest !== 'function') {
        throw runtimeError(ERRORS.DIGEST_UNAVAILABLE, 'Cannot verify a mutable legacy dictionary without SHA-256');
      }
      if (typeof digest === 'function') {
        const actualRevision = await withinBudget(signal, () => digest(dictionaryText));
        if (actualRevision !== metadata.revision) {
          throw runtimeError(ERRORS.DIGEST_MISMATCH, 'Runtime dictionary digest does not match metadata');
        }
        verification = 'sha256';
      }
    } catch (error) {
      // Legacy metadata names a mutable payload. Recheck the pointer before retrying.
      if (!metadata.payload && retries > 0) {
        try {
          const latest = validateMetadata(await withinBudget(signal, () => fetchMetadata(signal)));
          if (!samePointer(latest, metadata)) return run(signal, force, latest, retries - 1);
        } catch (_retryError) { /* retain the original validation failure */ }
      }
      return fail(signal, classifyFailure(error, ERRORS.PAYLOAD_INVALID), installed);
    }

    // A content hash is not an ordering token. Re-read the uncached publication pointer
    // before the transaction, rather than guessing which hash is newer.
    let latest;
    try {
      latest = validateMetadata(await withinBudget(signal, () => fetchMetadata(signal)));
    } catch (error) {
      return fail(signal, classifyFailure(error, ERRORS.METADATA_FETCH), installed);
    }
    const conflict = runtimeError(ERRORS.TRANSACTION_FAILED, 'Dictionary changed during the refresh');
    if (!samePointer(latest, metadata)) {
      if (retries > 0) return run(signal, force, latest, retries - 1);
      return fail(signal, conflict, installed, latest);
    }

    try {
      signal.throwIfAborted();
      const wrote = await adapter.replace(entries, metadata, installed?.metadata || null);
      if (wrote !== false) return report(resultFor(STATES.READY_REFRESHED, metadata, verification));
    } catch (error) {
      return fail(signal, classifyFailure(error, ERRORS.TRANSACTION_FAILED), installed);
    }

    // Another tab won the CAS. Starting from that installation, we can retry even
    // when the authoritative pointer stayed the same: the other tab may have
    // installed an older generation while we were fetching. Refetch and reverify
    // under the fresh snapshot; never replay the rejected entries against it.
    const afterConflict = await readInstalled(installed);
    try {
      latest = validateMetadata(await withinBudget(signal, () => fetchMetadata(signal)));
    } catch (error) {
      return fail(signal, classifyFailure(error, ERRORS.METADATA_FETCH), afterConflict);
    }
    if (installedStateIsUsable(afterConflict) && samePointer(afterConflict.metadata, latest)) {
      return report(resultFor(STATES.READY_CURRENT, latest, 'revision'));
    }
    if (retries > 0) return run(signal, false, latest, retries - 1, afterConflict);
    return fail(signal, conflict, afterConflict, latest);
  }

  /** @param {boolean} force */
  function startRun(force) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Dictionary refresh timed out')), deadlineMs);
    const promise = run(controller.signal, force).finally(() => clearTimeout(timer));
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

/** @param {DictionaryMetadata} first @param {DictionaryMetadata} second */
function samePointer(first, second) {
  return first.revision === second.revision && first.schemaVersion === second.schemaVersion &&
    first.payload === second.payload && first.entryCount === second.entryCount;
}

/** @param {any} db */
function createDexieAdapter(db) {
  return {
    async readState() {
      return db.transaction('r', db.entries, db.metadata, async () => {
        const [metadata, entryCount] = await Promise.all([
          db.metadata.get('dictionary'),
          db.entries.count()
        ]);
        return {metadata, entryCount};
      });
    },
    /** @param {any[]} entries @param {DictionaryMetadata} metadata @param {DictionaryMetadata | null} [expected] */
    replace(entries, metadata, expected) {
      return db.transaction('rw', db.entries, db.metadata, async () => {
        const current = await db.metadata.get('dictionary');
        const matches = current && expected ? samePointer(current, expected) : !current && !expected;
        if (expected !== undefined && !matches) return false;
        await db.entries.clear();
        await db.entries.bulkAdd(entries);
        await db.metadata.put({...metadata, key: 'dictionary'});
        const actualCount = await db.entries.count();
        if (actualCount !== metadata.entryCount) {
          throw runtimeError(ERRORS.TRANSACTION_FAILED, 'IndexedDB row count does not match metadata');
        }
        return true;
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
