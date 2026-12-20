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
  UNAVAILABLE: 'unavailable',
});

const ERRORS = Object.freeze({
  STORAGE_READ: Object.freeze({
    code: 'storage-read',
    remedy: 'Retry reading the saved dictionary.',
  }),
  METADATA_FETCH: Object.freeze({
    code: 'metadata-fetch',
    remedy: 'Retry loading the dictionary metadata.',
  }),
  METADATA_INVALID: Object.freeze({
    code: 'metadata-invalid',
    remedy: 'Rebuild the runtime dictionary metadata and retry.',
  }),
  PAYLOAD_FETCH: Object.freeze({
    code: 'payload-fetch',
    remedy: 'Retry loading the dictionary data.',
  }),
  PAYLOAD_INVALID: Object.freeze({
    code: 'payload-invalid',
    remedy: 'Rebuild the runtime dictionary and retry.',
  }),
  DIGEST_MISMATCH: Object.freeze({
    code: 'digest-mismatch',
    remedy: 'Rebuild the dictionary and metadata together, then retry.',
  }),
  DIGEST_UNAVAILABLE: Object.freeze({
    code: 'digest-unavailable',
    remedy: 'Use a secure context or update the dictionary to revision-specific metadata, then retry.',
  }),
  TRANSACTION_FAILED: Object.freeze({
    code: 'transaction-failed',
    remedy: 'Retry the dictionary update; the previous dictionary was preserved.',
  }),
});

class RuntimeError extends Error {
  /** @param {ErrorDefinition} definition @param {string} [message] @param {unknown} [cause] */
  constructor(definition, message, cause) {
    super(message || definition.code, cause ? { cause } : undefined);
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
  const valid =
    metadata &&
    typeof metadata === 'object' &&
    !Array.isArray(metadata) &&
    metadata.schemaVersion === ZD_DICTIONARY_METADATA_SCHEMA_VERSION &&
    typeof metadata.revision === 'string' &&
    /^[a-f0-9]{64}$/u.test(metadata.revision) &&
    (metadata.payload === undefined || metadata.payload === `vnedict.${metadata.revision}.json`) &&
    Number.isSafeInteger(metadata.entryCount) &&
    metadata.entryCount >= 0;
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
  const valid =
    entry &&
    typeof entry === 'object' &&
    !Array.isArray(entry) &&
    typeof entry.key === 'string' &&
    entry.key.length > 0 &&
    Array.isArray(entry.headwords) &&
    entry.headwords.length > 0 &&
    entry.headwords.every((/** @type {any} */ headword) => typeof headword === 'string' && headword.length > 0) &&
    Array.isArray(entry.en) &&
    entry.en.every(
      (/** @type {any} */ sense) =>
        sense &&
        typeof sense === 'object' &&
        typeof sense.def === 'string' &&
        typeof sense.pos === 'string' &&
        (sense.headword === undefined || typeof sense.headword === 'string') &&
        Object.keys(sense).every(
          (/** @type {string} */ prop) => prop === 'def' || prop === 'pos' || prop === 'headword'
        )
    );
  if (!valid) {
    throw runtimeError(ERRORS.PAYLOAD_INVALID, `Invalid runtime dictionary entry at index ${index}`);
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
  const result = { state };
  if (metadata) {
    result.revision = metadata.revision;
    result.entryCount = metadata.entryCount;
  }
  if (verification) result.verification = verification;
  if (error) {
    result.error = { code: error.code, message: error.message, remedy: error.remedy };
  }
  return result;
}

/** @param {any} error @param {ErrorDefinition} definition */
function classifyFailure(error, definition) {
  if (error instanceof RuntimeError) return error;
  return runtimeError(definition, error && error.message ? error.message : definition.code, error);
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
    signal.addEventListener('abort', abort, { once: true });
    Promise.resolve()
      .then(() => {
        signal.throwIfAborted();
        return operation();
      })
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', abort));
  });
}

// Checks the dictionary the metadata names, verifying its digest; throws a RuntimeError.
/** @param {AbortSignal} signal @param {((text: string) => Promise<string>) | undefined} digest @param {DictionaryMetadata} metadata @param {string} dictionaryText */
async function verifiedEntries(signal, digest, metadata, dictionaryText) {
  const entries = parseDictionary(dictionaryText, metadata);
  if (!metadata.payload && typeof digest !== 'function') {
    throw runtimeError(ERRORS.DIGEST_UNAVAILABLE, 'Cannot verify a mutable legacy dictionary without SHA-256');
  }
  if (typeof digest === 'function') {
    const actualRevision = await withinBudget(signal, () => digest(dictionaryText));
    if (actualRevision !== metadata.revision) {
      throw runtimeError(ERRORS.DIGEST_MISMATCH, 'Runtime dictionary digest does not match metadata');
    }
    return { entries, verification: 'sha256' };
  }
  return { entries, verification: 'shape-and-count' };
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
function createCoordinator({
  adapter,
  fetchMetadata,
  fetchDictionaryText,
  digest,
  onState = () => {},
  onCached = () => {},
  deadlineMs = 12000,
}) {
  if (!adapter || typeof adapter.readState !== 'function' || typeof adapter.replace !== 'function') {
    throw new TypeError('Dictionary coordinator requires a database adapter');
  }
  /** @type {{promise: Promise<DictionaryReadiness>, forced: boolean} | null} */
  let current = null;
  /** @type {Promise<DictionaryReadiness> | null} */
  let queuedForce = null;

  /** @param {AbortSignal} signal @param {any} fallback */
  async function readInstalled(signal, fallback) {
    try {
      return await withinBudget(signal, () => adapter.readState());
    } catch (_error) {
      return fallback;
    }
  }

  /**
   * Reconcile the live DB after awaiting an authoritative pointer.
   * @param {AbortSignal} signal @param {DictionaryMetadata} pointer @param {symbol} readFailed
   */
  async function observeCurrent(signal, pointer, readFailed) {
    const observed = await readInstalled(signal, readFailed);
    return { observed, current: installedStateIsUsable(observed) && samePointer(observed.metadata, pointer) };
  }

  /** @param {symbol} readFailed */
  async function recoverAfterWrite(readFailed) {
    // Only called after the writer's terminal result. This never refreshes
    // publication metadata, authorizes a write, or turns a cache into current.
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new Error('Dictionary recovery read timed out')),
      Math.min(300, deadlineMs)
    );
    try {
      return await readInstalled(controller.signal, readFailed);
    } finally {
      clearTimeout(timer);
    }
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
   * @param {boolean} [writeTerminal] A terminal write outcome can get one bounded read-only recovery.
   */
  async function fail(signal, failure, previous, verifiedPointer, recheckPointer = false, writeTerminal = false) {
    // A failed network or storage operation may have overlapped another tab's commit.
    const readFailed = Symbol('failed to read dictionary state');
    let observed = await readInstalled(signal, readFailed);
    if (observed === readFailed && signal.aborted && writeTerminal) {
      observed = await recoverAfterWrite(readFailed);
      verifiedPointer = undefined;
    }
    let installed = observed === readFailed ? previous : observed;
    if (
      observed !== readFailed &&
      installedStateIsUsable(observed) &&
      verifiedPointer &&
      samePointer(observed.metadata, verifiedPointer)
    ) {
      if (!recheckPointer) return report(resultFor(STATES.READY_CURRENT, verifiedPointer, 'revision'));
      // Do not disguise a failed forced reload of the already installed payload.
      if (!installedStateIsUsable(previous) || !samePointer(previous.metadata, verifiedPointer)) {
        const latest = await recheckPublication(signal);
        // The installation may have changed again while the publication check was in flight.
        observed = await readInstalled(signal, readFailed);
        if (observed !== readFailed) installed = observed;
        if (
          latest &&
          samePointer(latest, verifiedPointer) &&
          observed !== readFailed &&
          installedStateIsUsable(observed) &&
          samePointer(observed.metadata, latest)
        ) {
          return report(resultFor(STATES.READY_CURRENT, latest, 'revision'));
        }
      }
    }
    const usable = installedStateIsUsable(installed);
    return report(
      resultFor(usable ? STATES.READY_STALE : STATES.UNAVAILABLE, usable ? installed.metadata : null, null, failure)
    );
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
    const readFailed = Symbol('dictionary read failed');
    const installed = snapshot === undefined ? await readInstalled(signal, readFailed) : snapshot;
    if (installed === readFailed) {
      return report(resultFor(STATES.UNAVAILABLE, null, null, classifyFailure(signal.reason, ERRORS.STORAGE_READ)));
    }

    if (installedStateIsUsable(installed)) onCached(installed.metadata);

    let metadata;
    try {
      metadata = validatedPointer || validateMetadata(await withinBudget(signal, () => fetchMetadata(signal)));
    } catch (error) {
      return fail(signal, classifyFailure(error, ERRORS.METADATA_FETCH), installed);
    }

    if (!force && installedStateIsUsable(installed) && samePointer(installed.metadata, metadata)) {
      // The tab may have observed A before a peer installed B during the metadata request.
      const { observed, current } = await observeCurrent(signal, metadata, readFailed);
      if (current) {
        return report(resultFor(STATES.READY_CURRENT, metadata, 'revision'));
      }
      const usable = installedStateIsUsable(observed);
      if (usable) {
        try {
          const latest = validateMetadata(await withinBudget(signal, () => fetchMetadata(signal)));
          const { observed: readBack, current: verified } = await observeCurrent(signal, latest, readFailed);
          if (verified) {
            return report(resultFor(STATES.READY_CURRENT, latest, 'revision'));
          }
          if (readBack !== readFailed) {
            const available = installedStateIsUsable(readBack);
            return report(
              resultFor(
                available ? STATES.READY_STALE : STATES.UNAVAILABLE,
                available ? readBack.metadata : null,
                null,
                runtimeError(ERRORS.TRANSACTION_FAILED, 'Dictionary changed during the current check')
              )
            );
          }
        } catch (_error) {
          /* keep the most recent observed cache */
        }
      }
      const cached = usable ? observed : observed === readFailed ? installed : null;
      return report(
        resultFor(
          cached ? STATES.READY_STALE : STATES.UNAVAILABLE,
          cached?.metadata,
          null,
          runtimeError(ERRORS.STORAGE_READ, 'Could not confirm the current dictionary')
        )
      );
    }

    let dictionaryText;
    try {
      dictionaryText = await withinBudget(signal, () => fetchDictionaryText(metadata, signal));
    } catch (error) {
      return fail(signal, classifyFailure(error, ERRORS.PAYLOAD_FETCH), installed, metadata, !signal.aborted);
    }

    let entries, verification;
    try {
      ({ entries, verification } = await verifiedEntries(signal, digest, metadata, dictionaryText));
    } catch (error) {
      // Legacy metadata names a mutable payload. Recheck the pointer before retrying.
      if (!metadata.payload && retries > 0) {
        try {
          const latest = validateMetadata(await withinBudget(signal, () => fetchMetadata(signal)));
          if (!samePointer(latest, metadata)) return run(signal, force, latest, retries - 1);
        } catch (_retryError) {
          /* retain the original validation failure */
        }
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

    let writeAttempted = false;
    try {
      signal.throwIfAborted();
      // Publication I/O is bounded by the original deadline. Installation has
      // a separate inactivity watchdog: a large dictionary may need several
      // seconds of continuous durable-store work after the download finishes.
      const writer = new AbortController();
      /** @type {ReturnType<typeof setTimeout>|undefined} */
      let writeTimer;
      const madeProgress = () => {
        clearTimeout(writeTimer);
        if (!writer.signal.aborted) {
          writeTimer = setTimeout(
            () => writer.abort(new Error('Dictionary storage stopped making progress')),
            deadlineMs
          );
        }
      };
      madeProgress();
      try {
        writeAttempted = true;
        const wrote = await adapter.replace(
          entries,
          metadata,
          installed?.metadata || null,
          writer.signal,
          madeProgress
        );
        if (wrote !== false) return report(resultFor(STATES.READY_REFRESHED, metadata, verification));
      } finally {
        clearTimeout(writeTimer);
      }
    } catch (error) {
      return fail(
        signal,
        classifyFailure(error, ERRORS.TRANSACTION_FAILED),
        installed,
        undefined,
        false,
        writeAttempted
      );
    }

    // Another tab won the CAS. Starting from that installation, we can retry even
    // when the authoritative pointer stayed the same: the other tab may have
    // installed an older generation while we were fetching. Refetch and reverify
    // under the fresh snapshot; never replay the rejected entries against it.
    const afterConflict = await readInstalled(signal, readFailed);
    try {
      latest = validateMetadata(await withinBudget(signal, () => fetchMetadata(signal)));
    } catch (error) {
      return fail(
        signal,
        classifyFailure(error, ERRORS.METADATA_FETCH),
        afterConflict === readFailed ? installed : afterConflict,
        undefined,
        false,
        true
      );
    }
    const { observed, current } = await observeCurrent(signal, latest, readFailed);
    if (current) return report(resultFor(STATES.READY_CURRENT, latest, 'revision'));

    const beforeUsable = installedStateIsUsable(afterConflict),
      afterUsable = installedStateIsUsable(observed);
    const changed =
      beforeUsable !== afterUsable ||
      (beforeUsable && afterUsable && !samePointer(afterConflict.metadata, observed.metadata));
    // Do not download against a pointer that may have gone stale while a peer
    // installed a third generation. Finish degraded and let a new check retry.
    if (!changed && afterConflict !== readFailed && observed !== readFailed && retries > 0) {
      return run(signal, false, latest, retries - 1, observed);
    }
    const fallback = observed !== readFailed ? observed : afterConflict !== readFailed ? afterConflict : installed;
    return fail(signal, conflict, fallback, undefined, false, true);
  }

  /** @param {boolean} force */
  function startRun(force) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Dictionary refresh timed out')), deadlineMs);
    const promise = run(controller.signal, force).finally(() => clearTimeout(timer));
    current = { promise, forced: force };
    promise.finally(() => {
      if (current && current.promise === promise) current = null;
    });
    return promise;
  }

  // A force request that arrives while an ordinary (non-forced) run is already in flight
  // cannot join it -- that run may resolve to `ready-current` and skip the replacement the
  // caller asked for. Queue exactly one forced follow-up run instead of starting a second one
  // in parallel, and coalesce any further force requests into that same queued follow-up.
  function ensureReady({ force = false } = {}) {
    if (!current) return startRun(force);
    if (!force || current.forced) return current.promise;
    if (queuedForce) return queuedForce;
    queuedForce = current.promise.catch(() => {}).then(() => startRun(true));
    queuedForce.finally(() => {
      queuedForce = null;
    });
    return queuedForce;
  }

  return { ensureReady };
}

/** @param {DictionaryMetadata} first @param {DictionaryMetadata} second */
function samePointer(first, second) {
  return (
    first.revision === second.revision &&
    first.schemaVersion === second.schemaVersion &&
    first.payload === second.payload &&
    first.entryCount === second.entryCount
  );
}

/**
 * Use the same native transaction for the CAS and every write. The vendored
 * Dexie does not reliably maintain implied transactional scope across awaits.
 * @param {any} db @param {any[]} entries @param {DictionaryMetadata} metadata
 * @param {DictionaryMetadata|null|undefined} expected @param {AbortSignal} [signal]
 * @param {() => void} [madeProgress]
 * @returns {Promise<boolean>}
 */
function replaceNativeDictionary(db, entries, metadata, expected, signal, madeProgress) {
  return new Promise((resolve, reject) => {
    /** @type {IDBTransaction|undefined} */
    let transaction;
    /** @type {unknown} */
    let failure;
    const cleanup = () => signal?.removeEventListener('abort', cancel);
    const cancel = () => {
      failure = signal?.reason;
      if (!transaction) {
        cleanup();
        return reject(failure);
      }
      try {
        transaction.abort();
      } catch (_error) {
        /* already committed or completed */
      }
    };
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) return cancel();
    Promise.resolve()
      .then(() => (db.isOpen() ? db : db.open()))
      .then(() => {
        if (signal?.aborted) return;
        /** @type {IDBTransaction} */
        const tx = db.backendDB().transaction(['entries', 'metadata'], 'readwrite');
        transaction = tx;
        madeProgress?.();
        let wrote = false;
        tx.oncomplete = () => {
          cleanup();
          resolve(wrote);
        };
        tx.onabort = () => {
          cleanup();
          reject(failure || tx.error || runtimeError(ERRORS.TRANSACTION_FAILED, 'Dictionary transaction aborted'));
        };
        tx.onerror = (event) => {
          failure ||= /** @type {IDBRequest} */ (event.target)?.error;
        };
        function failWrite(/** @type {unknown} */ error) {
          failure ||= error;
          // A signal listener may already have aborted this transaction during
          // the same request's success event. Only the terminal event settles.
          try {
            tx.abort();
          } catch (_error) {
            /* transaction is already finishing */
          }
        }
        try {
          const rows = tx.objectStore('entries');
          const records = tx.objectStore('metadata');
          const before = records.get('dictionary');
          before.onsuccess = () => {
            try {
              signal?.throwIfAborted();
              const current = before.result;
              const matches = current && expected ? samePointer(current, expected) : !current && !expected;
              if (expected !== undefined && !matches) return;
              madeProgress?.();
              rows.clear();
              let offset = 0;
              const nextBatch = () => {
                try {
                  signal?.throwIfAborted();
                  if (offset < entries.length) {
                    const end = Math.min(offset + 256, entries.length);
                    /** @type {IDBRequest|undefined} */
                    let tail;
                    while (offset < end) tail = rows.add(entries[offset++]);
                    if (tail)
                      tail.onsuccess = () => {
                        madeProgress?.();
                        nextBatch();
                      };
                    return;
                  }
                  records.put({ ...metadata, key: 'dictionary' });
                  const count = rows.count();
                  count.onsuccess = () => {
                    if (count.result !== metadata.entryCount) {
                      failWrite(runtimeError(ERRORS.TRANSACTION_FAILED, 'IndexedDB row count does not match metadata'));
                    } else {
                      wrote = true;
                    }
                  };
                } catch (error) {
                  failWrite(error);
                }
              };
              nextBatch();
            } catch (error) {
              failWrite(error);
            }
          };
        } catch (error) {
          failWrite(error);
        }
      })
      .catch((error) => {
        cleanup();
        reject(error);
      });
  });
}

/** @param {any} db */
function createDexieAdapter(db) {
  return {
    async readState() {
      return db.transaction('r', db.entries, db.metadata, (/** @type {any} */ transaction) => {
        const entries = transaction?.table ? transaction.table('entries') : db.entries;
        const metadata = transaction?.table ? transaction.table('metadata') : db.metadata;
        return Promise.all([metadata.get('dictionary'), entries.count()]).then(([stored, entryCount]) => ({
          metadata: stored,
          entryCount,
        }));
      });
    },
    /**
     * Do not settle an active write until the actual IndexedDB transaction completes/aborts.
     * If the DB has not even opened by the deadline, a late start must never write.
     * @param {any[]} entries @param {DictionaryMetadata} metadata
     * @param {DictionaryMetadata | null} [expected] @param {AbortSignal} [signal]
     * @param {() => void} [madeProgress]
     */
    async replace(entries, metadata, expected, signal, madeProgress) {
      if (typeof db.backendDB === 'function')
        return replaceNativeDictionary(db, entries, metadata, expected, signal, madeProgress);
      /** @type {any} */
      let activeTransaction;
      let started = false;
      const pending = db.transaction('rw', db.entries, db.metadata, (/** @type {any} */ transaction) => {
        signal?.throwIfAborted();
        started = true;
        activeTransaction = transaction;
        // Bind tables explicitly; implicit Dexie zones are not stable over native
        // async/await in the site's vendored Dexie version.
        const rows = transaction?.table ? transaction.table('entries') : db.entries;
        const records = transaction?.table ? transaction.table('metadata') : db.metadata;
        return records.get('dictionary').then((/** @type {any} */ current) => {
          signal?.throwIfAborted();
          const matches = current && expected ? samePointer(current, expected) : !current && !expected;
          if (expected !== undefined && !matches) return false;
          return rows
            .clear()
            .then(() => {
              signal?.throwIfAborted();
              return rows.bulkAdd(entries);
            })
            .then(() => {
              signal?.throwIfAborted();
              return records.put({ ...metadata, key: 'dictionary' });
            })
            .then(() => rows.count())
            .then((/** @type {number} */ actualCount) => {
              signal?.throwIfAborted();
              if (actualCount !== metadata.entryCount) {
                throw runtimeError(ERRORS.TRANSACTION_FAILED, 'IndexedDB row count does not match metadata');
              }
              return true;
            });
        });
      });
      if (!signal) return pending;
      return new Promise((resolve, reject) => {
        const abort = () => {
          if (!started) return reject(signal.reason);
          // Once begun, let the transaction promise report its actual commit/abort outcome.
          try {
            activeTransaction?.abort();
          } catch (_error) {
            /* already completed */
          }
        };
        signal.addEventListener('abort', abort, { once: true });
        if (signal.aborted) abort();
        Promise.resolve(pending)
          .then(resolve, reject)
          .finally(() => signal.removeEventListener('abort', abort));
      });
    },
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
  validateMetadata,
};

if (typeof globalThis !== 'undefined') {
  /** @type {any} */ (globalThis).zdDictionaryRuntime = zdDictionaryRuntime;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = zdDictionaryRuntime;
}
