    // A fragment of cjk-ruby.runtime.js, moved out of it verbatim (no renames; JSDoc and request's watchdog added since).
    // scripts/build-cjk-ruby-userscript.js inlines it where it used to sit, inside the one IIFE of
    // cjk-ruby.runtime.js, so it shares that scope; nothing is exported.
    // Holds: request (GM_xmlhttpRequest with a fetch fallback), the noteError beacon on <html>,
    // buildQueryString and trimEnd.
    // Relies on shared-IIFE names declared elsewhere: doc and REQUEST_TIMEOUT_MS (cjk-ruby.runtime.js).

    // ----- transport -----------------------------------------------------------------------------

    // How long past its own deadline a userscript-manager request may stay silent before request() gives up on it.
    var GM_WATCHDOG_GRACE_MS = 1500;

    // GM_xmlhttpRequest first (it ignores the page's CSP); when it is missing or fails (a denied @connect, a
    // manager that errors, or one that never answers), fetch() is tried as well, so one broken transport does not
    // silence the script.
    /**
     * @param {string} url
     * @param {number} [timeoutMs]
     * @param {string} [body] JSON to POST; absent for a GET
     * @returns {Promise<string>} the response text
     */
    function request(url, timeoutMs, body) {
        var deadline = timeoutMs || REQUEST_TIMEOUT_MS;
        var post = typeof body === 'string';
        function viaFetch() {
            return /** @type {Promise<string>} */ (new Promise(function (resolve, reject) {
                var timer = setTimeout(function () { reject(new Error('timeout')); }, deadline);
                fetch(url, post ? { method: 'POST', body: body, headers: { 'Content-Type': 'application/json' } } : undefined).then(function (response) {
                    if (!response.ok) throw new Error('HTTP ' + response.status);
                    return response.text();
                }).then(function (text) { clearTimeout(timer); resolve(text); },
                    function (error) { clearTimeout(timer); reject(error); });
            }));
        }
        return /** @type {Promise<string>} */ (new Promise(function (resolve, reject) {
            var gm = typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest
                : (typeof GM === 'object' && GM && typeof GM.xmlHttpRequest === 'function' ? GM.xmlHttpRequest : null);
            if (!gm) { viaFetch().then(resolve, reject); return; }
            // The manager's request ends in exactly one of: onload, onerror, ontimeout, this watchdog. Stay (iOS
            // Safari) calls back only for a 200: an HTTP error, a cut connection or its own timeout reach no
            // callback at all, so without the watchdog the promise never settled and the fetch fallback never ran.
            var settled = false;
            var watchdog = setTimeout(function () { failed(new Error('timeout (no answer from the userscript manager)')); },
                deadline + GM_WATCHDOG_GRACE_MS);
            /** @param {string} text */
            var succeeded = function (text) {
                if (settled) return;
                settled = true;
                clearTimeout(watchdog);
                resolve(text);
            };
            /** @param {any} error */
            var failed = function (error) {
                if (settled) return;
                settled = true;
                clearTimeout(watchdog);
                viaFetch().then(resolve, function (fetchError) {
                    reject(new Error(String(error && error.message) + '; fetch: ' + String(fetchError && fetchError.message)));
                });
            };
            try {
                gm({
                    method: post ? 'POST' : 'GET',
                    url: url,
                    data: post ? body : undefined,
                    headers: post ? { 'Content-Type': 'application/json' } : undefined,
                    timeout: deadline,
                    onload: function (response) {
                        if (response.status >= 200 && response.status < 300) succeeded(response.responseText);
                        else failed(new Error('HTTP ' + response.status));
                    },
                    onerror: function () { failed(new Error('network error')); },
                    ontimeout: function () { failed(new Error('timeout')); }
                });
            } catch (error) {
                failed(error);
            }
        }));
    }

    // Last problems, readable from the page: <html data-zoopdog-cjk-error="stage: message (count)">.
    var errorCount = 0;
    /** @param {string} stage @param {any} error an Error, or anything thrown */
    function noteError(stage, error) {
        try {
            var message = String(error && error.message || error);
            if (/backing off/.test(message)) return; // a consequence, not a cause: keep the real error visible
            errorCount++;
            doc.documentElement.dataset.zoopdogCjkError = stage + ': ' + message.slice(0, 160) + ' (' + errorCount + ')';
            // One attribute per stage, so a later failure does not hide the first cause.
            var key = 'zoopdogCjkError' + stage.replace(/[^a-z]/gi, '');
            if (!(key in doc.documentElement.dataset)) doc.documentElement.dataset[key] = message.slice(0, 200);
        } catch (ignored) { /* the beacon is best effort */ }
    }

    /** @param {Record<string, string>} params */
    function buildQueryString(params) {
        return '?' + Object.keys(params).map(function (k) {
            return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]);
        }).join('&');
    }

    /** @param {unknown} s */
    function trimEnd(s) {
        return String(s).replace(/\s+$/, '');
    }
