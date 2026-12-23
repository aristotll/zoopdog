// A fragment of cjk-ruby.runtime.js, moved out of it verbatim (no renames; JSDoc and the library's hash check added since).
// scripts/build-cjk-ruby-userscript.js inlines it where it used to sit, inside the one IIFE of
// cjk-ruby.runtime.js, so it shares that scope; nothing is exported.
// Holds: the to-jyutping converter (the @require'd library, else a checked download run in a Worker, else
// the same download on the main thread, retried with back-off), its Trusted Types policy, and convertText.
// Relies on shared-IIFE names declared elsewhere: REQUEST_TIMEOUT_MS (cjk-ruby.runtime.js) and
// request, noteError (cjk-ruby-transport.js).

// The same published file from three hosts. Without a path jsDelivr serves its own re-minified copy, whose bytes
// (and hash) are not the package's, so the path is always written out.
var LIB_URLS = [
  'https://cdn.jsdelivr.net/npm/to-jyutping@3.1.1/dist/index.js',
  'https://unpkg.com/to-jyutping@3.1.1/dist/index.js',
  'https://fastly.jsdelivr.net/npm/to-jyutping@3.1.1/dist/index.js',
];
// SHA-256 of that file; the @require in cjk-ruby.runtime.js carries the same one (a test compares them).
var LIB_SHA256 = 'c79b54f417e696dcf155fb1d60bc599731e9fbcafaa8574650cd861ddf14ad09';
var WORKER_READY_TIMEOUT_MS = 20000;
var CONVERTER_RETRY_DELAYS_MS = [2000, 5000, 15000, 30000, 60000];

// ----- Jyutping converter: Worker first, main thread second, retried with back-off -----------

// Pages that enforce Trusted Types (Gemini) refuse strings reaching Worker(url) and eval/Function. A policy of
// our own turns them into trusted values; if the page forbids creating one, the plain string is used as before.
/** @type {CjkTrustedTypePolicy | null | undefined} undefined until first asked, null when none can be made */
var ttPolicy;
function trustedPolicy() {
  if (ttPolicy !== undefined) return ttPolicy;
  ttPolicy = null;
  try {
    // Through a variable that holds window: see popup-render.js (Stay's page-world guess).
    var host = window;
    var trustedTypes = host.trustedTypes;
    if (trustedTypes && typeof trustedTypes.createPolicy === 'function') {
      ttPolicy = trustedTypes.createPolicy('zoopdog-cjk-ruby', {
        createScript: function (value) {
          return value;
        },
        createScriptURL: function (value) {
          return value;
        },
      });
    }
  } catch (error) {
    noteError('trusted-types', error);
  }
  return ttPolicy;
}
/** @param {string} url */
function trustedScriptUrl(url) {
  var policy = trustedPolicy();
  return policy ? policy.createScriptURL(url) : url;
}
// Runs library source that defines `exports` / `module` / a global, returns the function wrapper's result.
/**
 * @param {string} code @param {object} exported @param {{exports: object}} holder
 * @returns {unknown}
 */
function runLibrary(code, exported, holder) {
  var body =
    '(function (exports, module) {' + code + '\n;return typeof ToJyutping !== "undefined" ? ToJyutping : undefined;})';
  var policy = trustedPolicy();
  var fn = (0, eval)(policy ? policy.createScript(body) : body);
  return fn(exported, holder);
}

/** @param {string} text @returns {Promise<string>} lower-case hex */
function sha256Hex(text) {
  // http: pages have no crypto.subtle: nothing can be checked there, so nothing downloaded is run.
  if (typeof crypto === 'undefined' || !crypto.subtle)
    return Promise.reject(new Error('no crypto.subtle to check it with'));
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function (digest) {
    return Array.prototype.map
      .call(new Uint8Array(digest), function (/** @type {number} */ byte) {
        return ('0' + byte.toString(16)).slice(-2);
      })
      .join('');
  });
}

/** @type {Promise<string> | null} the checked library source; a failed download is not kept */
var libraryCode = null;
// The library's source from the first host that serves exactly the published file. It is downloaded here and not
// by the Worker's importScripts, which runs whatever the address answers with no way to look at it first.
/** @returns {Promise<string>} */
function downloadLibrary() {
  if (libraryCode) return libraryCode;
  var index = 0;
  /** @returns {Promise<string>} */
  function next() {
    if (index >= LIB_URLS.length) return Promise.reject(new Error('library unavailable'));
    var url = LIB_URLS[index++];
    return request(url)
      .then(function (code) {
        return sha256Hex(code).then(function (hash) {
          if (hash !== LIB_SHA256) throw new Error('not the published file (sha256 ' + hash.slice(0, 12) + ')');
          return code;
        });
      })
      .catch(function (error) {
        noteError('library ' + url.split('/')[2], error);
        return next();
      });
  }
  var started = next();
  libraryCode = started;
  started.catch(function () {
    libraryCode = null;
  });
  return started;
}

/** @param {string} code the checked library source */
function workerSource(code) {
  return (
    code +
    '\n;(' +
    function () {
      postMessage({ ready: typeof ToJyutping !== 'undefined', error: 'the library defined no ToJyutping' });
      onmessage = function (event) {
        var data = event.data;
        try {
          postMessage({ id: data.id, result: ToJyutping.getJyutpingList(data.text) });
        } catch (error) {
          postMessage({ id: data.id, error: String(error) });
        }
      };
    } +
    ')()'
  );
}

/**
 * @template T
 * @param {Promise<T>} promise @param {number} ms @param {string} what
 * @returns {Promise<T>}
 */
function withDeadline(promise, ms, what) {
  return new Promise(function (resolve, reject) {
    var timer = setTimeout(function () {
      reject(new Error(what + ' timed out'));
    }, ms);
    promise.then(
      function (value) {
        clearTimeout(timer);
        resolve(value);
      },
      function (/** @type {unknown} */ error) {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

// Resolves to a function (text) => Promise<[char, jyutping|null][]>, or rejects.
/** @param {string} code @returns {Promise<CjkConvert>} */
function startWorkerConverter(code) {
  return new Promise(function (resolve, reject) {
    /** @type {Worker} */
    var worker;
    try {
      worker = new Worker(
        trustedScriptUrl(URL.createObjectURL(new Blob([workerSource(code)], { type: 'text/javascript' })))
      );
    } catch (error) {
      reject(error);
      return;
    }
    var nextId = 0;
    /** @type {Map<number, {resolve: (result: Array<[string, string | null]>) => void, reject: (error: Error) => void}>} */
    var pending = new Map();
    var settled = false;
    var readyTimer = setTimeout(function () {
      fail(new Error('worker not ready'));
    }, WORKER_READY_TIMEOUT_MS);

    /** @param {Error} error */
    function failAll(error) {
      pending.forEach(function (entry) {
        entry.reject(error);
      });
      pending.clear();
    }
    /** @param {Error} error */
    function fail(error) {
      clearTimeout(readyTimer);
      try {
        worker.terminate();
      } catch (ignored) {
        /* already gone */
      }
      failAll(error);
      if (!settled) {
        settled = true;
        reject(error);
      }
    }

    worker.addEventListener('error', function (event) {
      fail(new Error('worker error: ' + (event && event.message)));
    });
    worker.addEventListener('message', function (event) {
      var data = event.data;
      if (!data || typeof data !== 'object') return;
      if ('ready' in data) {
        clearTimeout(readyTimer);
        if (!data.ready) {
          fail(new Error('worker could not load the library: ' + data.error));
          return;
        }
        settled = true;
        resolve(function (/** @type {string} */ text) {
          // A per-request deadline: a request the worker never answers must not hang forever.
          return withDeadline(
            new Promise(function (res, rej) {
              var id = ++nextId;
              pending.set(id, { resolve: res, reject: rej });
              worker.postMessage({ id: id, text: text });
            }),
            REQUEST_TIMEOUT_MS,
            'conversion'
          ).catch(function (error) {
            if (/timed out/.test(error.message)) fail(error);
            throw error;
          });
        });
        return;
      }
      var entry = pending.get(data.id);
      if (!entry) return;
      pending.delete(data.id);
      if (data.error) entry.reject(new Error(data.error));
      else entry.resolve(data.result);
    });
  });
}

/** @param {string} code @returns {CjkConvert} */
function startMainThreadConverter(code) {
  var exported = {};
  var holder = { exports: exported };
  var global = runLibrary(code, exported, holder);
  var lib = /** @type {CjkJyutpingLibrary | undefined} */ (
    [holder.exports, exported, global].filter(function (/** @type {any} */ candidate) {
      return candidate && typeof candidate.getJyutpingList === 'function';
    })[0]
  );
  if (!lib) throw new Error('unexpected library shape');
  return function (/** @type {string} */ text) {
    return Promise.resolve(/** @type {CjkJyutpingLibrary} */ (lib).getJyutpingList(text));
  };
}

var converterStage = 'idle'; // idle | worker | library | ready | failed (beacon only)
/** @type {Promise<CjkConvert> | null} */
var converter = null; // Promise<function> while usable
var converterFailures = 0;
var retryNotBefore = 0;

// The library pulled in by `@require` lives in the userscript manager's own scope: no page CSP, Trusted Types,
// worker or network is involved, so it works where a Worker / eval of downloaded code is refused (X, Gemini).
function requiredLibrary() {
  var lib = null;
  try {
    lib = typeof ToJyutping !== 'undefined' ? ToJyutping : null;
  } catch (ignored) {
    /* not defined */
  }
  if (!lib) lib = (typeof globalThis !== 'undefined' && globalThis.ToJyutping) || null;
  return lib && typeof lib.getJyutpingList === 'function' ? lib : null;
}

// The library's per-character answers as one label, okurigana skipped.
/** @param {Array<[string, string | null]>} items */
function joinJyutping(items) {
  return items
    .map(function (item) {
      return item[1];
    })
    .filter(Boolean)
    .join(' ');
}

// The label at once when the required library is there (it always answers on the spot), else ''.
/** @param {string} phrase */
function jyutpingNow(phrase) {
  var lib = requiredLibrary();
  if (!lib) return '';
  try {
    converterStage = 'ready';
    return joinJyutping(lib.getJyutpingList(phrase));
  } catch (error) {
    noteError('phrase', error);
    return '';
  }
}

function getConverter() {
  if (converter) return converter;
  var required = requiredLibrary();
  if (required) {
    converterStage = 'ready';
    converter = Promise.resolve(function (/** @type {string} */ text) {
      return Promise.resolve(/** @type {CjkJyutpingLibrary} */ (required).getJyutpingList(text));
    });
    return converter;
  }
  if (Date.now() < retryNotBefore) return null;
  converterStage = 'worker';
  var started = downloadLibrary().then(function (code) {
    return startWorkerConverter(code).catch(function (workerError) {
      noteError('worker', workerError);
      converterStage = 'library';
      return startMainThreadConverter(code);
    });
  });
  converter = started.then(
    function (convert) {
      converterStage = 'ready';
      converterFailures = 0;
      return convert;
    },
    function (error) {
      converter = null;
      retryNotBefore =
        Date.now() + CONVERTER_RETRY_DELAYS_MS[Math.min(converterFailures, CONVERTER_RETRY_DELAYS_MS.length - 1)];
      converterFailures++;
      converterStage = 'failed';
      noteError('converter', error);
      console.warn('[Zoopdog CJK Ruby] converter unavailable, retrying later:', error && error.message);
      throw error;
    }
  );
  converter.catch(function () {
    /* reported above; callers handle their own copy */
  });
  return converter;
}

/** @param {string} text */
function convertText(text) {
  var ready = getConverter();
  if (!ready) return Promise.reject(new Error('converter backing off'));
  return ready
    .then(function (convert) {
      return convert(text);
    })
    .catch(function (error) {
      // A converter that timed out or died is dropped so the next sweep starts a fresh one.
      if (converter === ready) converter = null;
      throw error;
    });
}
