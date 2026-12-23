// A fragment of cjk-ruby.runtime.js, moved out of it verbatim (no renames, no body changes; JSDoc and
// the two-tab cache merge in saveCache added since).
// scripts/build-cjk-ruby-userscript.js inlines it where it used to sit, inside the one IIFE of
// cjk-ruby.runtime.js, so it shares that scope; nothing is exported.
// Holds: the label state (queue, labels, retryState, inflight, solo, textMode), the persistent
// label cache (storageRead/Write, readStoredCache, loadCache, saveCache, remember) and applying a
// label to its rts.
// Relies on shared-IIFE names declared elsewhere: scheduleVerify (cjk-ruby.runtime.js),
// jyutpingNow (cjk-ruby-jyutping.js) and
// noteError (cjk-ruby-transport.js).

// ----- state ---------------------------------------------------------------------------------
// Three kinds of label: english (katakana word), reading (kanji word, in katakana), jyutping.

/** @type {Map<string, CjkQueueEntry>} */
var queue = new Map(); // "kind:phrase" -> {kind, phrase, rts:Set<rt>} still waiting for a label
/** @type {Map<string, string>} */
var labels = new Map(); // "kind:phrase" -> label text
/** @type {Map<string, CjkRetryState>} */
var retryState = new Map(); // "kind:phrase" -> {attempts, notBefore}
/** @type {Set<string>} */
var inflight = new Set(); // "kind:phrase"
/** @type {Set<string>} */
var solo = new Set(); // english keys whose batch answer was empty: asked again one by one
var textMode = false; // CSS ::before unusable: write the label as real text

// ----- persistent cache ----------------------------------------------------------------------
// Readings and English come from the network and never change for a phrase, so they are kept between
// page loads (and shared by every site): labels appear at once and Google is asked far less often.
// Jyutping is computed locally and not stored. Empty and fallback labels are never stored.

var CACHE_KEY = 'zoopdogCjkLabels:v1';
var CACHE_MAX = 5000;
var CACHE_SAVE_DELAY_MS = 3000;
/** @type {Map<string, string>} */
var persisted = new Map(); // key -> label, oldest first
var cacheDirty = false;
/** @type {Set<string>} */
var fresh = new Set(); // keys remembered since the last save: the newest on the next write
/** @type {ReturnType<typeof setTimeout> | 0} */
var cacheTimer = 0;

/** @param {string} [key] */
function storageRead(key) {
  key = key || CACHE_KEY;
  try {
    if (typeof GM_getValue === 'function') {
      var value = GM_getValue(key, '');
      if (value) return String(value);
    }
  } catch (ignored) {
    /* try the page storage */
  }
  try {
    return window.localStorage.getItem(key) || '';
  } catch (ignored) {
    return '';
  }
}

/** @param {string} text @param {string} [key] */
function storageWrite(text, key) {
  key = key || CACHE_KEY;
  try {
    if (typeof GM_setValue === 'function') {
      GM_setValue(key, text);
      return;
    }
  } catch (ignored) {
    /* try the page storage */
  }
  try {
    window.localStorage.setItem(key, text);
  } catch (ignored) {
    /* full or blocked: no cache */
  }
}

/** @param {string} key */
function cacheable(key) {
  return key.indexOf('english:') === 0 || key.indexOf('reading:') === 0;
}

// The stored cache as a key -> label map, oldest first; null when it cannot be read.
/** @returns {Map<string, string> | null} */
function readStoredCache() {
  var entries = JSON.parse(storageRead() || '[]');
  if (!Array.isArray(entries)) return null;
  /** @type {Map<string, string>} */
  var stored = new Map();
  entries.forEach(function (entry) {
    if (
      Array.isArray(entry) &&
      typeof entry[0] === 'string' &&
      typeof entry[1] === 'string' &&
      entry[1] &&
      cacheable(entry[0])
    ) {
      stored.set(entry[0], entry[1]);
    }
  });
  return stored;
}

function loadCache() {
  try {
    var stored = readStoredCache();
    if (!stored) return;
    stored.forEach(function (label, key) {
      persisted.set(key, label);
      labels.set(key, label);
    });
  } catch (error) {
    noteError('cache-load', error);
  }
}

// Every open tab keeps its own copy, so the write starts from what is stored now: labels another
// tab saved since this one loaded are kept, and this tab's new labels go last (newest).
function saveCache() {
  cacheTimer = 0;
  if (!cacheDirty) return;
  cacheDirty = false;
  try {
    /** @type {Map<string, string> | null} */
    var stored = null;
    try {
      stored = readStoredCache();
    } catch (error) {
      noteError('cache-merge', error); // unreadable: this tab's copy replaces it
    }
    if (stored) {
      var merged = stored;
      persisted.forEach(function (label, key) {
        if (fresh.has(key) || !merged.has(key)) {
          merged.delete(key);
          merged.set(key, label);
        }
      });
      persisted = merged;
    }
    fresh.clear();
    while (persisted.size > CACHE_MAX) persisted.delete(/** @type {string} */ (persisted.keys().next().value));
    storageWrite(JSON.stringify(Array.from(persisted)));
  } catch (error) {
    noteError('cache-save', error);
  }
}

/** @param {string} key @param {string} label */
function remember(key, label) {
  if (!label || !cacheable(key)) return;
  persisted.delete(key);
  persisted.set(key, label);
  fresh.add(key);
  cacheDirty = true;
  if (!cacheTimer) cacheTimer = setTimeout(saveCache, CACHE_SAVE_DELAY_MS);
}

/** @param {CjkLabelKind} kind @param {string} phrase */
function keyOf(kind, phrase) {
  return kind + ':' + phrase;
}

/** @type {WeakMap<object, {kind: CjkLabelKind, phrase: string}>} what each <rt> or overlay sink still waits for (the romaji shown meanwhile does not count) */
var wantedLabel = new WeakMap();
/** @param {CjkLabelKind} kind @param {string} phrase @param {CjkLabelSink} sink */
function waitForLabel(kind, phrase, sink) {
  var key = keyOf(kind, phrase);
  if (!sink.setLabel) {
    // A label that is known, or computed here, goes into the <rt> before the page gets it: no second layout, and
    // no attribute record per word for every observer on the page.
    var known = labels.get(key) || (kind === 'jyutping' ? jyutpingNow(phrase) : '');
    if (known) {
      labels.set(key, known);
      applyLabel(sink, known);
      scheduleVerify();
      return;
    }
  }
  var entry = queue.get(key);
  if (!entry) {
    entry = { kind: kind, phrase: phrase, rts: new Set() };
    queue.set(key, entry);
  }
  entry.rts.add(sink);
  wantedLabel.set(sink, { kind: kind, phrase: phrase });
}

// A page that scrolls through thousands of posts while labels cannot be fetched kept every <rt> it had
// dropped, and asked for their words for ever. An <rt> that is off the page is let go when its word is about to be
// asked for; `resumeLabels` takes it back should the page put that part in again (a cached view).
var labelsLetGo = false;
/** @param {CjkQueueEntry} entry @returns {boolean} whether anything still waits for it */
function stillWanted(entry) {
  entry.rts.forEach(function (rt) {
    if (!rt.setLabel && !(/** @type {HTMLElement} */ (rt).isConnected)) {
      entry.rts.delete(rt);
      labelsLetGo = true;
    }
  });
  return entry.rts.size > 0;
}
/** @param {Node} node a node the page has just put in */
function resumeLabels(node) {
  if (!labelsLetGo || node.nodeType !== Node.ELEMENT_NODE) return;
  /** @type {Element} */ (node).querySelectorAll('.zd-cjk-rt').forEach(function (rt) {
    var wanted = wantedLabel.get(rt);
    if (wanted) waitForLabel(wanted.kind, wanted.phrase, /** @type {HTMLElement & {setLabel?: undefined}} */ (rt));
  });
}

/** @param {CjkLabelSink} rt @param {string} text */
function applyLabel(rt, text) {
  if (typeof rt.setLabel === 'function') {
    rt.setLabel(text);
    return;
  } // overlay sink
  rt.dataset.rt = text;
  if (textMode) rt.textContent = text;
}

/** @param {string} key */
function flushEntry(key) {
  var entry = queue.get(key);
  if (!entry || !labels.has(key)) return;
  var text = /** @type {string} */ (labels.get(key));
  entry.rts.forEach(function (rt) {
    applyLabel(rt, text);
    wantedLabel.delete(rt);
  });
  queue.delete(key);
  scheduleVerify();
}
