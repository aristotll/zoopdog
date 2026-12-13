    // A fragment of cjk-ruby.runtime.js, moved out of it verbatim (no renames, no body changes; JSDoc added since).
    // scripts/build-cjk-ruby-userscript.js inlines it where it used to sit, inside the one IIFE of
    // cjk-ruby.runtime.js, so it shares that scope; nothing is exported.
    // Holds: building the <ruby>/<rt> for a word (makeRt, buildRuby, wrapMatch), whether a text node is
    // Japanese, and the record of what was built from a framework-owned text node (built, dropStale)
    // with the freeze of text a page rewrites again and again (isFrozen).
    // Relies on shared-IIFE names declared elsewhere: doc, KANA, newNodes, poll (cjk-ruby.runtime.js)
    // and queue, keyOf (cjk-ruby-label-store.js).

    // ----- DOM -----------------------------------------------------------------------------------

    /** @param {Text} node */
    function inJapaneseContext(node) {
        // Kanji alone are also Chinese: annotate them only where the page says it is Japanese,
        // or the very text node already carries kana.
        if (KANA.test(node.nodeValue || '')) return true;
        var parent = node.parentElement;
        var holder = /** @type {HTMLElement | null} */ (parent && parent.closest ? parent.closest('[lang]') : null);
        var lang = (holder ? holder.lang : doc.documentElement.lang) || '';
        return /^ja\b/i.test(lang);
    }

    /** @param {CjkLabelKind} kind @param {string} phrase @param {string} cls @param {string} [tag] */
    function makeRt(kind, phrase, cls, tag) {
        var rt = doc.createElement(tag || 'rt');
        rt.classList.add('zd-cjk-rt', cls);
        var key = keyOf(kind, phrase);
        if (!queue.has(key)) queue.set(key, { kind: kind, phrase: phrase, rts: new Set() });
        /** @type {CjkQueueEntry} */ (queue.get(key)).rts.add(rt);
        return rt;
    }

    // katakana word:  <ruby>カナ<rt>Kana</rt></ruby>
    // kanji (other):  <ruby>漢字<rt>jyutping</rt></ruby>
    // kanji (ja):     <ruby><ruby>漢字<rt>カンジ</rt></ruby><rt>jyutping, under</rt></ruby>
    /** @param {string} text @param {CjkLabelKind[]} kinds */
    function buildRuby(text, kinds) {
        var ruby = doc.createElement('ruby');
        ruby.classList.add('zd-cjk-ruby');
        if (kinds.length === 1) {
            ruby.appendChild(doc.createTextNode(text));
            ruby.appendChild(makeRt(kinds[0], text, kinds[0] === 'english' ? 'zd-cjk-en' : 'zd-cjk-jp'));
            return ruby;
        }
        // Katakana reading above the word, Jyutping under it (nested rubies).
        ruby.classList.add('zd-cjk-stacked');
        var inner = doc.createElement('ruby');
        inner.classList.add('zd-cjk-inner');
        inner.appendChild(doc.createTextNode(text));
        inner.appendChild(makeRt('reading', text, 'zd-cjk-kana'));
        ruby.appendChild(inner);
        var jyutping = makeRt('jyutping', text, 'zd-cjk-jp');
        jyutping.classList.add('zd-cjk-under');
        ruby.appendChild(jyutping);
        return ruby;
    }

    // What we built from a text node a page framework owns (YouTube's live badge, Lit/Polymer bindings):
    // splitText leaves the framework's node in place holding only the head, and the framework writes the
    // whole text back into it on every render. Without this record each render wrapped the same text
    // once more (the badge grew 直播直播直播...). node -> { left: value we left, made: nodes we added }.
    /** @type {WeakMap<Text, {left: string | null, full: string, made: Node[]}>} */
    var built = new WeakMap();
    /** @type {Node[] | null} nodes the wrap in progress adds, while one is recorded */
    var madeNow = null;

    // A framework that rewrites the same text again and again (a chat page re-rendering a message
    // while a switcher script rewrites its text) made each pass wrap, drop and wrap again: the text
    // blinked. After MAX_REWRAPS drops of one text node in quick succession (each within
    // REWRAP_WINDOW_MS of the previous) it is left as the page wants it. Two things do not freeze it
    // (review 2026-11-25, finding 1): text that only grew (a streamed answer appends tokens to its text
    // node; chatgpt.com writes the node's value once per token) is not a rewrite, and a frozen node is
    // looked at once more after it has been quiet for REWRAP_WINDOW_MS, so a finished answer is
    // annotated. A node frozen again after that second chance stays as the page wants it. The count is
    // per text node, so new text added beside a frozen node is still annotated.
    var MAX_REWRAPS = 3;
    var REWRAP_WINDOW_MS = 2000;
    /** @type {WeakMap<Text, {count: number, last: number, retried: boolean, recheck: ReturnType<typeof setTimeout> | null}>} */
    var rewraps = new WeakMap(); // text node -> { count, last, retried, recheck }

    /** @param {Text} node */
    function isFrozen(node) {
        var state = rewraps.get(node);
        if (!state || state.count < MAX_REWRAPS) return false;
        var quiet = Date.now() - state.last >= REWRAP_WINDOW_MS;
        if (quiet && !state.retried) {
            state.retried = true;
            state.count = 0;
            return false;
        }
        if (!state.retried && !state.recheck) {
            state.recheck = setTimeout(function () {
                /** @type {NonNullable<typeof state>} */ (state).recheck = null;
                newNodes.push(node);
                poll.wake();
            }, REWRAP_WINDOW_MS + 50);
        }
        return true;
    }

    /** @param {Text} node */
    function dropStale(node) {
        var rec = built.get(node);
        if (!rec || node.nodeValue === rec.left) return;
        built.delete(node);
        rec.made.forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
        var value = node.nodeValue || '';
        if (rec.full && value.length > rec.full.length && value.indexOf(rec.full) === 0) return; // it grew
        var now = Date.now();
        var state = rewraps.get(node) || { count: 0, last: 0, retried: false, recheck: null };
        if (state.count < MAX_REWRAPS && now - state.last > REWRAP_WINDOW_MS) state.count = 0;
        state.count++;
        state.last = now;
        rewraps.set(node, state);
    }

    /**
     * @param {Text} node @param {string} text @param {number} index @param {CjkLabelKind[]} kinds
     * @returns {Text} the rest of the text, after the word
     */
    function wrapMatch(node, text, index, kinds) {
        var ruby = buildRuby(text, kinds);
        var after = node.splitText(index);
        if (madeNow) madeNow.push(ruby);
        /** @type {Node} */ (node.parentNode).insertBefore(ruby, after);
        // A ruby is one unbreakable box in WebKit; a line made of many of them must still be able to
        // wrap after each (a zero-width break opportunity), or it runs past the container edge.
        var wbr = doc.createElement('wbr');
        if (madeNow) madeNow.push(wbr, after);
        /** @type {Node} */ (node.parentNode).insertBefore(wbr, after);
        after.nodeValue = /** @type {string} */ (after.nodeValue).substring(text.length);
        return after;
    }
