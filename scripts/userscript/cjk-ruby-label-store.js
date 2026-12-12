    // A fragment of cjk-ruby.runtime.js, moved out of it verbatim (no renames, no body changes).
    // scripts/build-cjk-ruby-userscript.js inlines it where it used to sit, inside the one IIFE of
    // cjk-ruby.runtime.js, so it shares that scope; nothing is exported.
    // Holds: the label state (queue, labels, retryState, inflight, solo, textMode), the persistent
    // label cache (storageRead/Write, loadCache, saveCache, remember) and applying a label to its rts.
    // Relies on shared-IIFE names declared elsewhere: scheduleVerify (cjk-ruby.runtime.js) and
    // noteError (cjk-ruby-transport.js).

    // ----- state ---------------------------------------------------------------------------------
    // Three kinds of label: english (katakana word), reading (kanji word, in katakana), jyutping.

    var queue = new Map();        // "kind:phrase" -> {kind, phrase, rts:Set<rt>} still waiting for a label
    var labels = new Map();       // "kind:phrase" -> label text
    var retryState = new Map();   // "kind:phrase" -> {attempts, notBefore}
    var inflight = new Set();     // "kind:phrase"
    var solo = new Set();         // english keys whose batch answer was empty: asked again one by one
    var textMode = false;         // CSS ::before unusable: write the label as real text

    // ----- persistent cache ----------------------------------------------------------------------
    // Readings and English come from the network and never change for a phrase, so they are kept between
    // page loads (and shared by every site): labels appear at once and Google is asked far less often.
    // Jyutping is computed locally and not stored. Empty and fallback labels are never stored.

    var CACHE_KEY = 'zoopdogCjkLabels:v1';
    var CACHE_MAX = 5000;
    var CACHE_SAVE_DELAY_MS = 3000;
    var persisted = new Map(); // key -> label, oldest first
    var cacheDirty = false;
    var cacheTimer = 0;

    function storageRead(key) {
        key = key || CACHE_KEY;
        try {
            if (typeof GM_getValue === 'function') {
                var value = GM_getValue(key, '');
                if (value) return String(value);
            }
        } catch (ignored) { /* try the page storage */ }
        try { return window.localStorage.getItem(key) || ''; } catch (ignored) { return ''; }
    }

    function storageWrite(text, key) {
        key = key || CACHE_KEY;
        try {
            if (typeof GM_setValue === 'function') { GM_setValue(key, text); return; }
        } catch (ignored) { /* try the page storage */ }
        try { window.localStorage.setItem(key, text); } catch (ignored) { /* full or blocked: no cache */ }
    }

    function cacheable(key) {
        return key.indexOf('english:') === 0 || key.indexOf('reading:') === 0;
    }

    function loadCache() {
        try {
            var entries = JSON.parse(storageRead() || '[]');
            if (!Array.isArray(entries)) return;
            entries.forEach(function (entry) {
                if (Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'string' &&
                    entry[1] && cacheable(entry[0])) {
                    persisted.set(entry[0], entry[1]);
                    labels.set(entry[0], entry[1]);
                }
            });
        } catch (error) {
            noteError('cache-load', error);
        }
    }

    function saveCache() {
        cacheTimer = 0;
        if (!cacheDirty) return;
        cacheDirty = false;
        try {
            while (persisted.size > CACHE_MAX) persisted.delete(persisted.keys().next().value);
            storageWrite(JSON.stringify(Array.from(persisted)));
        } catch (error) {
            noteError('cache-save', error);
        }
    }

    function remember(key, label) {
        if (!label || !cacheable(key)) return;
        persisted.delete(key);
        persisted.set(key, label);
        cacheDirty = true;
        if (!cacheTimer) cacheTimer = setTimeout(saveCache, CACHE_SAVE_DELAY_MS);
    }

    function keyOf(kind, phrase) {
        return kind + ':' + phrase;
    }

    function applyLabel(rt, text) {
        if (typeof rt.setLabel === 'function') { rt.setLabel(text); return; } // overlay sink
        rt.dataset.rt = text;
        if (textMode) rt.textContent = text;
    }

    function flushEntry(key) {
        var entry = queue.get(key);
        if (!entry || !labels.has(key)) return;
        var text = labels.get(key);
        entry.rts.forEach(function (rt) { applyLabel(rt, text); });
        queue.delete(key);
        scheduleVerify();
    }
