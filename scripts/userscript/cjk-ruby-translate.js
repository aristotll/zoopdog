    // A fragment of cjk-ruby.runtime.js, moved out of it verbatim (no renames, no body changes; JSDoc added since).
    // scripts/build-cjk-ruby-userscript.js inlines it where it used to sit, inside the one IIFE of
    // cjk-ruby.runtime.js, so it shares that scope; nothing is exported.
    // Holds: getting labels for queued phrases: endpoint choice, the request limiter, the project's own
    // katakana English (built in, and the (Local) server with its learn queue), batching, splitting,
    // retry back-off and the romaji fallback (translatePending is the entry point).
    // Relies on shared-IIFE names declared elsewhere: doc, CHUNK_SIZES, ENDPOINT_COOLDOWN_MS,
    // RETRY_DELAYS_MS, scheduleVerify (cjk-ruby.runtime.js); request, noteError, buildQueryString
    // (cjk-ruby-transport.js); ENDPOINTS, endpointDownUntil, katakanaToRomaji (cjk-ruby-endpoints.js);
    // converterStage, convertText (cjk-ruby-jyutping.js); and the label state and cache helpers
    // (cjk-ruby-label-store.js). Its loanword placeholder (JA_LOANWORDS_JSON) is filled after inlining.

    // ----- translating ---------------------------------------------------------------------------

    /** @param {'english' | 'reading'} kind */
    function pickEndpoints(kind) {
        var now = Date.now();
        var list = ENDPOINTS[kind];
        var healthy = list.filter(function (endpoint) { return (endpointDownUntil[endpoint.id] || 0) <= now; });
        // Everything cooling down: try them all anyway rather than going silent.
        return healthy.length ? healthy : list;
    }

    // At most a few requests in flight: on a phone a page with hundreds of katakana words used to fire all of
    // its chunks (and every solo retry) at once, which times out on a slow link or is throttled by Google.
    // Chunks waiting here are already in `inflight`, so the scan timer does not dispatch them twice.
    var MAX_CONCURRENT_REQUESTS = 3;
    var activeRequests = 0;
    /** @type {Array<() => void>} */
    var waitingRequests = [];
    /**
     * @template T
     * @param {() => Promise<T>} task
     * @returns {Promise<T>}
     */
    function limited(task) {
        return new Promise(function (resolve, reject) {
            function run() {
                activeRequests++;
                /** @type {Promise<T>} */
                var promise;
                try { promise = task(); } catch (error) { promise = Promise.reject(error); }
                promise.then(resolve, reject).then(function () {
                    activeRequests--;
                    var next = waitingRequests.shift();
                    if (next) next();
                });
            }
            if (activeRequests < MAX_CONCURRENT_REQUESTS) run(); else waitingRequests.push(run);
        });
    }

    // ----- the project's own katakana English (the (Local) build only) -----------------------------
    // book-translator keeps the English of the katakana words it has met (JMdict loanwords, JMnedict names, what
    // the furigana, Jisho and the danmaku learned: memory/japanese_loanword_learned.csv) and serves it on
    // :8770. It is asked FIRST; only the words it does not know go on to Google, which is not stable. The
    // release build has no @connect for 127.0.0.1 and never asks. A server that is down costs one short
    // request, then the build leaves it alone for a minute.
    var LOCAL_LOANWORD_URL = 'http://127.0.0.1:8770/v1/zoopdog/ja-loanword';
    var LOCAL_TIMEOUT_MS = 3000;
    var LOCAL_COOLDOWN_MS = 60000;
    var localDownUntil = 0;
    function isLocalBuild() {
        if (BUILT_AS_LOCAL) return true;
        try { return typeof GM_info === 'object' && /\(Local\)/.test(GM_info.script.name); } catch (ignored) { return false; }
    }

    // Resolves to {phrase: english} (empty when the server is off, unreachable or knows none of them).
    /** @param {string[]} phrases @returns {Promise<Record<string, string>>} */
    function localEnglish(phrases) {
        if (!phrases.length || !isLocalBuild() || localDownUntil > Date.now()) return Promise.resolve({});
        return request(LOCAL_LOANWORD_URL + buildQueryString({ words: JSON.stringify(phrases) }), LOCAL_TIMEOUT_MS)
            .then(function (text) {
                var known = JSON.parse(text).english || {};
                /** @type {Record<string, string>} */
                var out = {};
                phrases.forEach(function (phrase) {
                    if (typeof known[phrase] === 'string' && known[phrase]) out[phrase] = known[phrase];
                });
                return out;
            }, function () {
                localDownUntil = Date.now() + LOCAL_COOLDOWN_MS;
                return {};
            });
    }

    // ----- the list built into this script ---------------------------------------------------------
    // book-translator's japanese_loanword_learned.csv as it was when this script was built (scripts/
    // build-cjk-ruby-userscript.js reads the one copy in book-translator): every build has it, no server needed.
    var JA_LOANWORDS_JSON = __ZOOPDOG_JA_LOANWORDS__;
    /** @type {Record<string, unknown> | null} */
    var embeddedWords = null;
    /** @param {string} phrase */
    function embeddedEnglish(phrase) {
        if (!embeddedWords) {
            try { embeddedWords = JSON.parse(JA_LOANWORDS_JSON); } catch (ignored) { embeddedWords = {}; }
        }
        return Object.prototype.hasOwnProperty.call(embeddedWords, phrase) ? String(/** @type {Record<string, unknown>} */ (embeddedWords)[phrase]) : '';
    }

    // ----- Google's English for words the project does not know: submitted to be saved (the (Local) build only) -----
    // Kept in the manager's storage so it survives pages and a server that is off, and sent in batches to
    // POST /v1/zoopdog/ja-loanword/learn, which saves it in japanese_loanword_learned.csv with src "google" (the
    // column is for review; it is not part of this script).
    var LEARN_KEY = 'zoopdogCjkLearn:v1';
    var LOCAL_LEARN_URL = 'http://127.0.0.1:8770/v1/zoopdog/ja-loanword/learn';
    var LEARN_BATCH = 100;
    var LEARN_DELAY_MS = 2000;
    /** @type {ReturnType<typeof setTimeout> | 0} */
    var learnTimer = 0;
    /** @returns {Record<string, string>} phrase -> Google's English, waiting to be submitted */
    function readLearn() {
        try {
            var map = JSON.parse(storageRead(LEARN_KEY) || '{}');
            return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
        } catch (ignored) { return {}; }
    }
    /** @param {number} delay */
    function scheduleLearn(delay) {
        if (!learnTimer) learnTimer = setTimeout(flushLearn, delay);
    }
    /** @param {string} phrase @param {string} english */
    function queueLearn(phrase, english) {
        if (!isLocalBuild() || english === phrase) return;
        var pending = readLearn();
        if (pending[phrase]) return;
        pending[phrase] = english;
        storageWrite(JSON.stringify(pending), LEARN_KEY);
        scheduleLearn(LEARN_DELAY_MS);
    }
    function flushLearn() {
        learnTimer = 0;
        var pending = readLearn();
        var words = Object.keys(pending).slice(0, LEARN_BATCH);
        if (!words.length) return;
        if (localDownUntil > Date.now()) { scheduleLearn(LOCAL_COOLDOWN_MS); return; }
        /** @type {Record<string, string>} */
        var batch = {};
        words.forEach(function (word) { batch[word] = pending[word]; });
        request(LOCAL_LEARN_URL, LOCAL_TIMEOUT_MS, JSON.stringify({ items: batch })).then(function () {
            var rest = readLearn();
            words.forEach(function (word) { delete rest[word]; });
            storageWrite(JSON.stringify(rest), LEARN_KEY);
            if (Object.keys(rest).length) scheduleLearn(LEARN_DELAY_MS);
        }, function () {
            localDownUntil = Date.now() + LOCAL_COOLDOWN_MS;
            scheduleLearn(LOCAL_COOLDOWN_MS); // still stored: submitted when the server is back
        });
    }

    /** @param {'english' | 'reading'} kind @param {string[]} phrases */
    function fetchLabels(kind, phrases) {
        return limited(function () { return fetchLabelsNow(kind, phrases); });
    }

    // Bumped whenever the tab is hidden or the phone goes offline. A request that failed across such a
    // moment (or while it lasts) says nothing about the endpoint or the phrase: it earns no endpoint
    // cool-down, and its retry back-off is "soft", cleared when the tab returns or the phone is back
    // online. Back-off earned by a real answer (429, 5xx, a bad body) while online and visible is kept
    // (review 2026-11-25, finding 7: every tab switch used to wipe it and resend every pending chunk).
    var interruptions = 0;
    /** @param {number} epoch the value of `interruptions` when the work started */
    function interruptedSince(epoch) {
        var offline = typeof navigator === 'object' && navigator && navigator.onLine === false;
        return offline || !!doc.hidden || epoch !== interruptions;
    }

    /** @param {'english' | 'reading'} kind @param {string[]} phrases @returns {Promise<string[]>} */
    function fetchLabelsNow(kind, phrases) {
        var endpoints = pickEndpoints(kind);
        var lastError = new Error('no endpoint');
        /** @param {number} index @returns {Promise<string[]>} */
        function attempt(index) {
            if (index >= endpoints.length) return Promise.reject(lastError);
            var endpoint = endpoints[index];
            var epoch = interruptions;
            return request(endpoint.url(phrases)).then(function (text) {
                var json = JSON.parse(text.replace("'", '\u2019'));
                return endpoint.parse(phrases, json);
            }).then(function (result) {
                delete endpointDownUntil[endpoint.id];
                return result;
            }, function (error) {
                lastError = error;
                // A bad answer, being offline or a hidden tab says nothing about the endpoint: no cool-down for those.
                if (!/cannot align/.test(error.message) && !interruptedSince(epoch)) {
                    endpointDownUntil[endpoint.id] = Date.now() + ENDPOINT_COOLDOWN_MS;
                }
                return attempt(index + 1);
            });
        }
        return attempt(0);
    }

    // Jyutping of each phrase: the library's per-character answers joined, okurigana skipped.
    /** @param {string[]} phrases */
    function jyutpingLabels(phrases) {
        return Promise.all(phrases.map(function (phrase) {
            return convertText(phrase).then(function (items) {
                return items.map(function (item) { return item[1]; }).filter(Boolean).join(' ');
            }, function (error) {
                // One phrase the library chokes on must not fail its whole batch of 50: it gets no label.
                // A converter that is missing, backing off or timed out still fails the batch (retried later).
                if (/backing off|unavailable|library|worker|timed out/.test(String(error && error.message))) throw error;
                noteError('phrase', error);
                return '';
            });
        }));
    }

    // English could not be fetched: show the local romaji of the katakana meanwhile. The queue entry and the
    // retry stay, so the real English replaces it as soon as a request succeeds.
    /** @param {string} key @param {string} phrase */
    function showFallback(key, phrase) {
        var entry = queue.get(key);
        var text = katakanaToRomaji(phrase);
        if (!entry || !text || labels.has(key)) return;
        entry.rts.forEach(function (rt) { applyLabel(rt, text); });
        scheduleVerify();
    }

    /** @param {string} key @param {boolean} [soft] */
    function noteFailure(key, soft) {
        var state = retryState.get(key) || { attempts: 0, notBefore: 0 };
        state.soft = !!soft;
        state.notBefore = Date.now() + RETRY_DELAYS_MS[Math.min(state.attempts, RETRY_DELAYS_MS.length - 1)];
        state.attempts++;
        retryState.set(key, state);
    }

    // The project's own English is settled first and for good, so a Google that is down or throttled (the reason
    // for these lists) never holds it back. 1) The list built into this script (every build, no network); 2) the
    // server's list (the (Local) build); 3) what is left goes to Google, and in the (Local) build Google's answers
    // are submitted to the server to be saved.
    /** @param {CjkLabelKind} kind @param {string[]} phrases @returns {Promise<unknown>} */
    function translateChunk(kind, phrases) {
        if (kind !== 'english') return translateRemote(kind, phrases);
        phrases.forEach(function (phrase) { inflight.add(keyOf(kind, phrase)); });
        /** @type {Record<string, string>} */
        var known = {};
        phrases.forEach(function (phrase) {
            var english = embeddedEnglish(phrase);
            if (english) known[phrase] = english;
        });
        var unknown = phrases.filter(function (phrase) { return !known[phrase]; });
        return localEnglish(unknown).then(function (local) {
            Object.keys(local).forEach(function (phrase) { known[phrase] = local[phrase]; });
            phrases.forEach(function (phrase) {
                var key = keyOf(kind, phrase);
                if (!known[phrase]) { inflight.delete(key); return; }
                inflight.delete(key);
                retryState.delete(key);
                labels.set(key, known[phrase]);
                remember(key, known[phrase]);
                flushEntry(key);
            });
            var rest = phrases.filter(function (phrase) { return !known[phrase]; });
            return rest.length ? translateRemote(kind, rest) : undefined;
        });
    }

    /** @param {CjkLabelKind} kind @param {string[]} phrases @returns {Promise<unknown>} */
    function translateRemote(kind, phrases) {
        var epoch = interruptions;
        phrases.forEach(function (phrase) { inflight.add(keyOf(kind, phrase)); });
        // Show the local romaji right away: a slow phone link can take a minute to fail over every endpoint, and
        // the word should not stay bare meanwhile. The real English replaces it when it arrives.
        if (kind === 'english') phrases.forEach(function (phrase) { showFallback(keyOf(kind, phrase), phrase); });
        var work = kind === 'jyutping' ? jyutpingLabels(phrases) : fetchLabels(kind, phrases);
        return work.then(function (labelsForPhrases) {
            phrases.forEach(function (phrase, index) {
                var key = keyOf(kind, phrase);
                var label = labelsForPhrases[index] || '';
                inflight.delete(key);
                // English that is empty, or just the katakana again, is asked once more on its own before
                // the word is given up on: a batch answer is the least reliable one.
                if (kind === 'english' && (!label || label === phrase) && !solo.has(key)) {
                    solo.add(key);
                    retryState.delete(key);
                    return;
                }
                retryState.delete(key);
                if (kind === 'english' && label === phrase) label = '';
                labels.set(key, label); // '' = nothing to say; never ask again
                remember(key, label);
                if (kind === 'english' && label) queueLearn(phrase, label);
                flushEntry(key);
            });
        }, function (error) {
            phrases.forEach(function (phrase) { inflight.delete(keyOf(kind, phrase)); });
            if (phrases.length > 1 && /cannot align/.test(error.message)) {
                // Split in halves: a single phrase always aligns with its own answer.
                var middle = Math.ceil(phrases.length / 2);
                return Promise.all([
                    translateRemote(kind, phrases.slice(0, middle)),
                    translateRemote(kind, phrases.slice(middle))
                ]);
            }
            noteError(kind, error);
            console.warn('Zoopdog CJK Ruby: ' + kind + ' request failed, will retry later:', error && error.message);
            var soft = interruptedSince(epoch);
            phrases.forEach(function (phrase) {
                var key = keyOf(kind, phrase);
                noteFailure(key, soft);
                if (kind === 'english') showFallback(key, phrase);
            });
        });
    }

    var learnKicked = false;
    function translatePending() {
        // Words queued on an earlier page (or while the server was off) are submitted now.
        if (!learnKicked) { learnKicked = true; if (isLocalBuild() && Object.keys(readLearn()).length) scheduleLearn(LEARN_DELAY_MS); }
        try {
            doc.documentElement.dataset.zoopdogCjkStatus = 'build=diag2 converter=' + converterStage +
                ' queued=' + queue.size + ' inflight=' + inflight.size + ' labels=' + labels.size;
        } catch (ignored) { /* best effort */ }
        var now = Date.now();
        /** @type {Record<CjkLabelKind, string[]>} */
        var pending = { english: [], reading: [], jyutping: [] };

        queue.forEach(function (entry, key) {
            if (labels.has(key)) {
                flushEntry(key);
                return;
            }
            if (inflight.has(key)) return;
            var state = retryState.get(key);
            if (state && state.notBefore > now) return;
            pending[entry.kind].push(entry.phrase);
        });

        /** @type {CjkLabelKind[]} */ (Object.keys(pending)).forEach(function (kind) {
            var size = CHUNK_SIZES[kind];
            var phrases = pending[kind];
            if (kind === 'english') {
                var alone = phrases.filter(function (phrase) { return solo.has(keyOf(kind, phrase)); });
                phrases = phrases.filter(function (phrase) { return !solo.has(keyOf(kind, phrase)); });
                alone.forEach(function (phrase) { translateChunk(kind, [phrase]); });
            }
            for (var i = 0; i < phrases.length; i += size) {
                translateChunk(kind, phrases.slice(i, i + size));
            }
        });
    }
