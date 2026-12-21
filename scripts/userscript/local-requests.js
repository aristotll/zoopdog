// A fragment of the -local popup build, moved out of popupdict-local.runtime.js verbatim.
// scripts/build-popupdict-userscript.js concatenates it (LOCAL_RUNTIME_SOURCES) inside the one IIFE of
// popupdict.runtime.js, so it shares that scope; nothing here is exported or imported.
// Holds: debounce and race-guard helpers, the suggestion / form / notes-refresh fetchers, the Google
// search opener and the "Refresh all" notes streaming requests.
// Relies on shared-IIFE globals declared elsewhere:
// ZOO_LOCAL_BASE, ZOO_NOTES_ALL_TIMEOUT, zooGetJSON and zooPost (local-server.js), zooNoteAiSearchRequest
// (local-ai-search.js).

// -- suggestion / debounce / edit-tracking plumbing (mirrors shared/suggest.js) --

// Typed by the whole function and written with `arguments`: no rest parameter or spread, in the code or in
// this JSDoc, because Stay (iOS Safari) reads three dots before a name anywhere in a script as a reason to run all of it in
// the page instead of its content world (docs/stay-safari.md; test/stay-compat.test.js).
/**
 * @template {Function} F
 * @param {F} fn @param {number} wait
 * @returns {F & {cancel: () => void}}
 */
function zooDebounce(fn, wait) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  var timer;
  var wrapped = Object.assign(
    /** @type {F} */ (
      /** @type {unknown} */ (
        function () {
          var args = arguments;
          clearTimeout(timer);
          timer = setTimeout(function () {
            fn.apply(null, args);
          }, wait);
        }
      )
    ),
    {
      cancel: function () {
        clearTimeout(timer);
      },
    }
  );
  return wrapped;
}

function zooCreateRaceGuard() {
  var latest = 0;
  return {
    begin: function () {
      var token = ++latest;
      return function () {
        return token === latest;
      };
    },
  };
}

// `nom-notes` is a live machine-translation call that can take longer than the shared 8 s limit. A request
// with its own timeout never counts toward the breaker, so a slow draft cannot open it and lock out the
// cheap /v1/nom/form request that fills the Chu Nom suggestions.
var ZOO_SUGGEST_TIMEOUT = 30000;
/** @param {string} kind @param {string} text @returns {Promise<string[]>} */
function zooFetchSuggestions(kind, text) {
  if (!text) return Promise.resolve([]);
  return zooGetJSON('/v1/suggest', { kind: kind, text: text }, ZOO_SUGGEST_TIMEOUT).then(function (data) {
    return data.candidates || [];
  });
}

// Everything the Ch\u1EEF N\u00F4m modal shows for a term, decided by the server
// (`/v1/nom/form`): candidates in the requested order, the prior entry, the modal title and
// info text, and `next_order` -- the order the refresh button asks for next, so the toggle
// between zoopdog order and the default ranking lives there and not here.
// Error tolerance: the answer is cheap (milliseconds) so a failure is a hiccup, not a verdict.
// A failed ask is retried (ZOO_NOM_FORM_DELAYS_MS, which also outlasts a server restart and a breaker
// cooldown that other requests opened), it has its own timeout so it never trips the breaker itself,
// and the last good answer per (term, order) is kept in memory: when every retry fails the form
// shows that one (`stale: true`) instead of an empty suggestion list.
var ZOO_NOM_FORM_TIMEOUT = 15000;
var ZOO_NOM_FORM_DELAYS_MS = [400, 1500, 4000];
var ZOO_NOM_FORM_EMPTY_RETRIES = 2;
/** @type {Record<string, ZooNomForm>} */
var zooNomFormCache = {};
/** @param {string} text @param {string} [order] @returns {Promise<ZooNomForm>} */
function zooFetchNomForm(text, order) {
  /** @type {Record<string, string>} */
  var params = { vi: text };
  if (order) params.order = order;
  var key = (order || '') + '\n' + text;
  /** @param {number} attempt @returns {Promise<ZooNomForm>} */
  function attemptAsk(attempt) {
    return zooGetJSON('/v1/nom/form', params, ZOO_NOM_FORM_TIMEOUT)
      .then(function (form) {
        if (!form || !Array.isArray(form.candidates)) throw new Error('bad /v1/nom/form answer');
        if (form.candidates.length) {
          zooNomFormCache[key] = form;
          return form;
        }
        // Not filled: an empty list is retried a couple of times (the server may still be loading its
        // data, or restarting); after that it is a genuine "no candidates" and is returned as it is.
        if (attempt >= ZOO_NOM_FORM_EMPTY_RETRIES) return form;
        return new Promise(function (resolve) {
          setTimeout(resolve, ZOO_NOM_FORM_DELAYS_MS[attempt]);
        })
          .then(function () {
            return attemptAsk(attempt + 1);
          })
          .then(function (again) {
            return again.candidates.length ? again : form;
          });
      })
      .catch(function (error) {
        // An answered refusal (a 4xx such as "vi is required") is a verdict, not a hiccup.
        if (error && typeof error.status === 'number' && error.status < 500) throw error;
        if (attempt >= ZOO_NOM_FORM_DELAYS_MS.length) {
          var kept = zooNomFormCache[key];
          if (kept) return Object.assign({}, kept, { stale: true });
          throw error;
        }
        return new Promise(function (resolve) {
          setTimeout(resolve, ZOO_NOM_FORM_DELAYS_MS[attempt]);
        }).then(function () {
          return attemptAsk(attempt + 1);
        });
      });
  }
  return attemptAsk(0);
}

/**
 * @param {string} kind @param {string} text @param {number} [engineIndex]
 * @returns {Promise<{candidates: string[], engine: string}>}
 */
function zooFetchNotesRefresh(kind, text, engineIndex) {
  if (!text) return Promise.resolve({ candidates: [], engine: '' });
  /** @type {Record<string, string>} */
  var params = { kind: kind, text: text, refresh: '1' };
  if (typeof engineIndex === 'number' && isFinite(engineIndex)) params.engine = String(engineIndex);
  return zooGetJSON('/v1/suggest', params).then(function (data) {
    return { candidates: data.candidates || [], engine: data.engine || '' };
  });
}

// Asks every refresh engine at once (`refresh=all`). The server answers with the
// finished `rows` ({engines, label, text[, skipped][, unsupported]}), already grouped and folded; an
// engine with no answer is in a trailing row with empty text, and engines that do not offer the pair
// are one `unsupported` row whose `label` already says "pair not supported: ...".
// The search icon opens every engine enabled on the server's /control page. The SERVER opens the tabs
// through CDP in the Chrome profile of this page (`from`), so no popup blocker is involved; only when it
// could not (`opened` 0) does the userscript open the server's finished `urls` itself.
// Idempotent: a click on the same term while its open is in flight (or a double click) shares that one request;
// the guard lets go after 15 s whatever the server does, so the button is never stuck.
/** @type {Record<string, Promise<void> | undefined>} */
var zooSearchInFlight = {};
// Only web links are opened: a javascript: or data: URL would run in a tab that inherits this
// page's origin, whatever sent it.
/** @param {unknown} value */
function zooWebUrl(value) {
  try {
    var parsed = new URL(String(value));
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
  } catch (error) {
    return null;
  }
}
/** @param {string} term @returns {Promise<void>} */
function zooOpenGoogleSearch(term) {
  if (!term) return Promise.resolve();
  var key = term + '\n' + window.location.href;
  var inFlight = zooSearchInFlight[key];
  if (inFlight) return inFlight;
  // Only this run's own entry: a timer of an earlier run that settled sooner must not free a newer one.
  var release = function () {
    if (zooSearchInFlight[key] === run) delete zooSearchInFlight[key];
  };
  zooNoteAiSearchRequest(term);
  var run = zooPost('/v1/web-search/open', { q: term, from: window.location.href })
    .then(
      function (data) {
        return data && data.opened ? [] : (data && data.urls) || [];
      },
      function () {
        return [];
      }
    )
    .then(function (/** @type {{url?: unknown}[]} */ urls) {
      urls.forEach(function (row) {
        var url = zooWebUrl(row && row.url);
        if (url) window.open(url, '_blank', 'noopener');
      });
    });
  run.then(release, release);
  setTimeout(release, 15000);
  zooSearchInFlight[key] = run;
  return run;
}

// Each channel is asked in its own request, so a failing channel is retried alone
// (ZOO_NOTES_ALL_RETRIES times, sleeping 1 s, 2 s, 4 s) and the channels that answered still show. The
// server keeps the answers per `session` and returns the finished `rows` over all channels with every
// reply; a channel that failed every retry is reported to the server (`error=1`) and becomes an "error"
// row of its own. `onRows(rows)`, if given, sees each reply, so the list shows answers as they arrive. If not even the channel list can be had,
// one row says the server was unreachable.
var ZOO_NOTES_ALL_RETRIES = 3;
var ZOO_NOTES_ALL_BASE_DELAY_MS = 1000;
var ZOO_NOTES_ALL_CONCURRENCY = 5;
var ZOO_NOTES_ALL_REDRAW_MS = 2000;
/** @param {ZooNotesRow[]} rows */
function zooNotesAllWaiting(rows) {
  return rows.reduce(function (n, row) {
    return n + (row.pending ? row.engines.length : 0);
  }, 0);
}
// One connection for every channel (`GET /v1/suggest/stream`, NDJSON: a line per finished channel, then
// `{"done": true}`; book-translator scripts/reader/notes_stream.py). Resolves true when the stream ended with `done`;
// false (no GM_xmlhttpRequest, HTTP error, cut connection) sends the caller to the per-channel requests below.
// `onprogress` shows lines as they arrive; `onload` carries the whole text, so a manager that never reports progress
// still gets every line, just at the end.
// `control` ({cancelled, abort}) is how the box that shows the answers cancels the ask when it is closed: `abort()` drops the
// connection (the server sees the closed socket and stops asking the channels it has not started) and the stream resolves
// true so the caller does not fall back to per-channel requests. An abort nobody asked for resolves false (a cut connection).
/**
 * @param {string} kind @param {string} text @param {(reply: ZooNotesReply) => void} take
 * @param {ZooNotesControl} [control] @returns {Promise<boolean>}
 */
function zooStreamNotesAll(kind, text, take, control) {
  return new Promise(function (settle) {
    // Stay (iOS/macOS Safari) calls back only for a 200: an HTTP error, a cut connection or its timeout reach no
    // callback, so a watchdog past the request's own timeout resolves false (a cut connection) instead.
    /** @type {ReturnType<typeof setTimeout> | null} */
    var watchdog = null;
    /** @param {boolean} value */
    function resolve(value) {
      if (watchdog !== null) clearTimeout(watchdog);
      watchdog = null;
      settle(value);
    }
    if (typeof GM_xmlhttpRequest !== 'function') {
      resolve(false);
      return;
    }
    var seen = 0;
    var finished = false;
    /** @param {string} responseText */
    function consume(responseText) {
      var end = responseText.lastIndexOf('\n');
      if (end < seen) return;
      responseText
        .slice(seen, end)
        .split('\n')
        .forEach(function (line) {
          if (!line) return;
          var data = JSON.parse(line);
          if (data.done) finished = true;
          else take(data);
        });
      seen = end + 1;
    }
    try {
      var request = GM_xmlhttpRequest({
        method: 'GET',
        url:
          ZOO_LOCAL_BASE +
          '/v1/suggest/stream?kind=' +
          encodeURIComponent(kind) +
          '&text=' +
          encodeURIComponent(text) +
          '&picks=1',
        timeout: ZOO_NOTES_ALL_TIMEOUT,
        onprogress: function (response) {
          try {
            consume(response.responseText || '');
          } catch (e) {
            /* the final onload re-reads */
          }
        },
        onload: function (response) {
          try {
            if (response.status !== 200) {
              resolve(false);
              return;
            }
            consume(response.responseText || '');
            resolve(finished);
          } catch (e) {
            resolve(false);
          }
        },
        onerror: function () {
          resolve(control && control.cancelled ? true : false);
        },
        ontimeout: function () {
          resolve(false);
        },
        // Only the user's cancel ends the ask; an abort by the manager (page unload, its own cut-off) is a cut
        // connection, so the caller falls back to the per-channel requests (review 2026-11-25, finding 14).
        onabort: function () {
          resolve(Boolean(control && control.cancelled));
        },
      });
      watchdog = setTimeout(function () {
        watchdog = null;
        resolve(false);
      }, ZOO_NOTES_ALL_TIMEOUT + 5000);
      if (control) {
        control.abort = function () {
          if (request && typeof request.abort === 'function') request.abort();
          resolve(true);
        };
        if (control.cancelled) control.abort();
      }
    } catch (e) {
      resolve(false);
    }
  });
}

/**
 * @param {string} kind @param {string} text @param {((rows: ZooNotesRow[]) => void) | null} [onRows]
 * @param {ZooNotesControl} [control] @returns {Promise<ZooNotesRow[]>}
 */
function zooFetchNotesAll(kind, text, onRows, control) {
  if (!text) return Promise.resolve([]);
  /** @type {ZooNotesRow[]} */
  var streamedRows = [];
  /** @param {ZooNotesReply} reply */
  function takeStreamed(reply) {
    if (
      !reply ||
      !reply.rows ||
      (streamedRows.length && zooNotesAllWaiting(reply.rows) > zooNotesAllWaiting(streamedRows))
    )
      return;
    streamedRows = reply.rows;
    if (onRows) onRows(streamedRows);
  }
  return zooStreamNotesAll(kind, text, takeStreamed, control).then(function (done) {
    return done || (control && control.cancelled)
      ? streamedRows
      : zooFetchNotesAllPerChannel(kind, text, onRows, control);
  });
}

/**
 * @param {string} kind @param {string} text @param {((rows: ZooNotesRow[]) => void) | null} [onRows]
 * @param {ZooNotesControl} [control] @returns {Promise<ZooNotesRow[]>}
 */
function zooFetchNotesAllPerChannel(kind, text, onRows, control) {
  function cancelled() {
    return Boolean(control && control.cancelled);
  }
  /** @param {Record<string, string>} params @param {number} n @returns {Promise<any>} */
  function withRetry(params, n) {
    return zooGetJSON('/v1/suggest', params, params.engine === undefined ? undefined : ZOO_NOTES_ALL_TIMEOUT).catch(
      function (error) {
        if (cancelled() || n >= ZOO_NOTES_ALL_RETRIES) throw error;
        return new Promise(function (resolve) {
          setTimeout(resolve, ZOO_NOTES_ALL_BASE_DELAY_MS * Math.pow(2, n));
        }).then(function () {
          return withRetry(params, n + 1);
        });
      }
    );
  }
  /** @returns {Record<string, string>} */
  function base() {
    return { kind: kind, text: text, refresh: 'all', picks: '1' };
  }
  var listParams = base();
  listParams.engines = '1';
  return withRetry(listParams, 0).then(
    function (data) {
      var engines = data.engines || [];
      var session = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      /** @type {ZooNotesRow[]} */
      var rows = [];
      /** @param {ZooNotesReply} reply */
      function take(reply) {
        // A reply of a channel that was already in flight when the box closed is not drawn.
        if (cancelled()) return;
        // Replies can arrive out of order; each is cumulative, so the one with fewest channels waiting is newest.
        if (!reply || !reply.rows || (rows.length && zooNotesAllWaiting(reply.rows) > zooNotesAllWaiting(rows))) return;
        rows = reply.rows;
        if (onRows) onRows(rows);
      }
      // Fallback only (no stream): at most ZOO_NOTES_ALL_CONCURRENCY channels in flight: a browser keeps 6 connections per host, and all of
      // them busy for 27 s (70 channels, measured 2026-11-07) made the quick fields of the modal show last.
      var nextChannel = 0;
      /** @returns {Promise<void>} */
      function askNext() {
        if (nextChannel >= engines.length || cancelled()) return Promise.resolve();
        var index = nextChannel++;
        var params = base();
        params.engine = String(index);
        params.session = session;
        return withRetry(params, 0)
          .then(take, function () {
            if (cancelled()) return;
            var report = base();
            report.engine = String(index);
            report.session = session;
            report.error = '1';
            // the server is unreachable: this channel simply stays in the waiting row
            return zooGetJSON('/v1/suggest', report).then(take, function () {});
          })
          .then(askNext);
      }
      var workers = [];
      for (var w = 0; w < Math.min(ZOO_NOTES_ALL_CONCURRENCY, engines.length); w++) workers.push(askNext());
      return Promise.all(workers).then(function () {
        return rows;
      });
    },
    function () {
      return [{ engines: [], text: '', message: '(server unreachable after 3 retries)' }];
    }
  );
}
