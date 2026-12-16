// A fragment of the -local popup build, moved out of popupdict-local.runtime.js verbatim.
// scripts/build-popupdict-userscript.js concatenates it (LOCAL_RUNTIME_SOURCES) inside the one IIFE of
// popupdict.runtime.js, so it shares that scope; nothing here is exported or imported.
// Holds: the local reader-server settings (ZOO_LOCAL_*), the GM_xmlhttpRequest transport instance
// (zooHttpRequest, zooGetJSON, zooPost; its circuit breaker and request timings) and zooProbeLocalMode,
// which turns local mode on.
// Relies on shared-IIFE globals declared elsewhere:
// createZooLocalTransport (local-transport.js), zooStartAiSearchHandoff, zooInstallMetaSoSourceBridge
// (local-ai-search.js, local-metaso-sources.js), zooStartExploredHighlight (local-explored-highlight.js),
// zooOnLocalHealthChange (local-selection-bar.js) and zooReportOnce (popup-report.js).

  // ---------------------------------------------------------------------
  // Local mode
  //
  // Talks to the book-translator reader server (scripts/reader/tts_server.py
  // in the book-translator repo) running on the user's own machine, so
  // "Add Ch\u1EEF N\u00F4m entry" / "Set Ch\u1EEF N\u00F4m order" write to the very same
  // user_nom_entries/ shards / user_nom_order.jsonc the reader itself edits.
  // Every piece below mirrors the reader's own modals (reader_nom.js,
  // reader_nom_order.js, and the shared shared/entry_forms.js,
  // shared/suggest.js, shared/modal.js, reader_entry_diff.js) field for
  // field -- same suggestion lookups, same notes re-translate, same
  // preview -> confirm diff -- just re-hosted against GM_xmlhttpRequest
  // instead of same-origin fetch, since this popup runs on arbitrary
  // third-party pages. `book` is never sent: both endpoints already treat a
  // missing book as "the shared dictionary", which is the only thing that
  // makes sense from a page that isn't the reader.
  // ---------------------------------------------------------------------

  var ZOO_LOCAL_BASE = 'http://127.0.0.1:8770';
  var ZOO_LOCAL_AVAILABLE = false;
  var ZOO_LOCAL_REQUEST_TIMEOUT = 8000;
  // One "Refresh all" channel can legitimately take far longer than 8 s (tab-driven engines, slow web
  // engines); the server cuts a channel off at 60 s (`_NOTES_ALL_DEADLINE_SECONDS` in routes_suggest.py),
  // so a channel request waits that long plus a margin before the client calls it failed.
  var ZOO_NOTES_ALL_TIMEOUT = 75000;

  var zooHttpRequest = createZooLocalTransport({
    baseUrl: ZOO_LOCAL_BASE,
    getTimeout: function() { return ZOO_LOCAL_REQUEST_TIMEOUT; },
    send: function(details) {
      if (typeof GM_xmlhttpRequest !== 'function') throw new Error('GM_xmlhttpRequest unavailable');
      GM_xmlhttpRequest(details);
    },
    // The breaker's state (ok / slow / down) is shown by the selection bar and a toast (local-selection-bar.js).
    onHealthChange: function(health) { zooOnLocalHealthChange(health); }
  });

  /** @param {string} path @param {Record<string, any> | null} [params] @param {number} [timeout] */
  function zooGetJSON(path, params, timeout) { return zooHttpRequest('GET', path, params, undefined, timeout); }
  /** @param {string} path @param {Record<string, any> | null} [params] */
  function zooPost(path, params) { return zooHttpRequest('POST', path, params, undefined); }

  // The -local popup's dictionary lives on the reader server (GET /v1/zoopdog/lookup), not in this
  // script. `done(found)` gets `{key, wordCount, results}` or null (no match, or the server is down).
  // A failure is said once in the console (zooReportOnce): a 503 there carries the server's own
  // reason, typically that `make rebuild-local-userscripts` has not written the dictionary yet, which
  // a hover that shows nothing would otherwise never tell.
  /** @param {unknown} context @param {(found: ZooServerLookupResult | null) => void} done */
  function zooServerLookup(context, done) {
    zooGetJSON('/v1/zoopdog/lookup', {context: zooLookupContext(context)}).then(function(found) {
      done(found && found.results ? found : null);
    }, function(error) {
      zooReportOnce('reader-server lookup', error);
      done(null);
    });
  }

  // The server reads the first ZOO_LOOKUP_CONTEXT_CHARS characters of `context` (MAX_CONTEXT_CHARS in
  // book-translator's scripts/reader/popup_lookup.py), and the clause under the pointer has no length
  // bound of its own, so the rest is not sent. The cut never splits a surrogate pair (encodeURIComponent
  // throws on half of one).
  var ZOO_LOOKUP_CONTEXT_CHARS = 2000;
  /** @param {unknown} context @returns {string} */
  function zooLookupContext(context) {
    var text = String(context || '');
    if (text.length <= ZOO_LOOKUP_CONTEXT_CHARS) return text;
    var end = ZOO_LOOKUP_CONTEXT_CHARS;
    var last = text.charCodeAt(end - 1);
    if (last >= 0xD800 && last <= 0xDBFF) end -= 1;
    return text.slice(0, end);
  }

  // The -local build only ever ships to a machine that is actively running
  // the book-translator reader server for local-mode development -- unlike
  // the github-hosted build, nobody installs it without that server. A
  // /healthz round trip before showing "+ Add Chữ Nôm" / "Set order" bought
  // nothing but startup latency and a permanent false negative if that one
  // probe was slow/unlucky (see git history), so this build assumes the
  // server is up rather than asking first. A real request that fails still
  // reports its own error normally (zooHttpRequest's onerror/ontimeout).
  function zooProbeLocalMode() {
    // For bug reports: `__zoopdogLocalStats` in the console gives the breaker's state, the last 20
    // requests' timings (paths only, never the words looked up) and the failures zooReportOnce counted. With a manager that runs the script in
    // its own sandbox, it is that sandbox's window, chosen in the console's context menu.
    Object.defineProperty(window, '__zoopdogLocalStats', {
      configurable: true,
      get: function() { return Object.assign(zooHttpRequest.stats(), {errors: Object.assign({}, zooReportedErrors)}); }
    });
    zooStartAiSearchHandoff();
    zooInstallMetaSoSourceBridge();
    ZOO_LOCAL_AVAILABLE = true;
    zooStartExploredHighlight();
  }
