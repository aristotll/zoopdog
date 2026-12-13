    // A fragment of cjk-ruby.runtime.js, moved out of it verbatim (no renames, no body changes; JSDoc added since).
    // scripts/build-cjk-ruby-userscript.js inlines it where it used to sit, inside the one IIFE of
    // cjk-ruby.runtime.js, so it shares that scope; nothing is exported.
    // Holds: romaji -> katakana (the reading endpoint's answers) and katakana -> romaji (the offline
    // English fallback), Google's English and reading endpoints (ENDPOINTS) and their cool-downs.
    // Relies on shared-IIFE names declared elsewhere: SEPARATOR (cjk-ruby.runtime.js) and trimEnd,
    // buildQueryString (cjk-ruby-transport.js).

    // ----- endpoints -----------------------------------------------------------------------------
    // Each endpoint: {id, url(phrases), parse(phrases, json) -> string[] (one per phrase) | throws}.

    // ----- romaji -> katakana --------------------------------------------------------------------

    /** @type {Record<string, string>} */
    var KANA_ROWS = {
        '': 'アイウエオ', k: 'カキクケコ', g: 'ガギグゲゴ', s: 'サシスセソ', z: 'ザジズゼゾ',
        t: 'タチツテト', d: 'ダヂヅデド', n: 'ナニヌネノ', h: 'ハヒフヘホ', b: 'バビブベボ',
        p: 'パピプペポ', m: 'マミムメモ', y: 'ヤ イユ エヨ', r: 'ラリルレロ', w: 'ワヰ ヱヲ'
    };
    var VOWELS = 'aiueo';
    /** @type {Record<string, string>} */
    var KANA_TABLE = {};

    (function buildKanaTable() {
        Object.keys(KANA_ROWS).forEach(function (consonant) {
            var row = KANA_ROWS[consonant].replace(/ /g, '');
            if (consonant === 'y') row = 'ヤ\u0000ユ\u0000ヨ';
            if (consonant === 'w') row = 'ワ\u0000\u0000\u0000ヲ';
            for (var i = 0; i < 5; i++) {
                if (row[i] !== undefined && row[i] !== '\u0000') KANA_TABLE[consonant + VOWELS[i]] = row[i];
            }
        });
        // Hepburn spellings that differ from the plain table.
        /** @type {Record<string, string>} */
        var special = {
            shi: 'シ', chi: 'チ', tsu: 'ツ', fu: 'フ', ji: 'ジ', n: 'ン',
            sha: 'シャ', shu: 'シュ', sho: 'ショ', she: 'シェ',
            cha: 'チャ', chu: 'チュ', cho: 'チョ', che: 'チェ',
            ja: 'ジャ', ju: 'ジュ', jo: 'ジョ', je: 'ジェ',
            fa: 'ファ', fi: 'フィ', fe: 'フェ', fo: 'フォ',
            ti: 'ティ', tu: 'トゥ', di: 'ディ', du: 'ドゥ', wi: 'ウィ', we: 'ウェ', va: 'ヴァ', vi: 'ヴィ', vu: 'ヴ', ve: 'ヴェ', vo: 'ヴォ'
        };
        Object.keys(special).forEach(function (key) { KANA_TABLE[key] = special[key]; });
        // Palatalized rows: kya, gya, nya, hya, bya, pya, mya, rya.
        /** @type {Record<string, string>} */
        var small = { a: 'ャ', u: 'ュ', o: 'ョ' };
        ['k', 'g', 'n', 'h', 'b', 'p', 'm', 'r'].forEach(function (consonant) {
            var base = KANA_TABLE[consonant + 'i'];
            Object.keys(small).forEach(function (vowel) { KANA_TABLE[consonant + 'y' + vowel] = base + small[vowel]; });
        });
    })();

    /** @type {Record<string, string>} */
    var LONG_VOWELS = { 'ā': 'a', 'ī': 'i', 'ū': 'u', 'ē': 'e', 'ō': 'o' };

    // Returns '' when `text` is not plain Hepburn romaji. Long vowels (ō, ū …) become the katakana
    // long-vowel mark, the usual way to write a reading in katakana (トーキョー).
    /** @param {string} text */
    function romajiToKatakana(text) {
        var input = String(text).toLowerCase().replace(/[āīūēō]/g, function (c) { return LONG_VOWELS[c] + 'ー'; });
        input = input.replace(/[\s·・\-]+/g, '');
        if (!input || /[^a-zー']/.test(input)) return '';

        var out = '';
        var i = 0;
        while (i < input.length) {
            var c = input[i];
            if (c === 'ー') { out += 'ー'; i++; continue; }
            if (c === "'") { i++; continue; }
            // Doubled consonant (tt, kk, ss, and tch) -> small tsu.
            if (i + 1 < input.length && c === input[i + 1] && VOWELS.indexOf(c) < 0 && c !== 'n') { out += 'ッ'; i++; continue; }
            if (c === 't' && input.substr(i + 1, 2) === 'ch') { out += 'ッ'; i++; continue; }
            var matched = false;
            for (var len = 3; len >= 1 && !matched; len--) {
                var chunk = input.substr(i, len);
                if (chunk.length !== len || !Object.prototype.hasOwnProperty.call(KANA_TABLE, chunk)) continue;
                if (chunk === 'n' && /^[aiueoy]/.test(input.substr(i + 1, 1))) continue; // na, ni… not ン
                out += KANA_TABLE[chunk];
                i += len;
                matched = true;
            }
            if (!matched) return '';
        }
        return out;
    }

    // ----- katakana -> romaji (local, offline: the label shown while English is unavailable) ------------

    /** @type {Record<string, string>} */
    var ROMAJI_OF = {};
    (function buildRomajiTable() {
        // Later keys win, so the Hepburn spellings (shi, chi, tsu, fu, ji) replace si, ti, tu, hu, zi.
        Object.keys(KANA_TABLE).forEach(function (romaji) { ROMAJI_OF[KANA_TABLE[romaji]] = romaji; });
        ROMAJI_OF['ヲ'] = 'o';
    })();
    var SMALL_KANA = 'ャュョァィゥェォ';
    /** @type {Record<string, string>} */
    var MACRON = { a: 'ā', i: 'ī', u: 'ū', e: 'ē', o: 'ō' };

    // Returns '' when nothing could be spelled. Half-width katakana is not handled (no label).
    /** @param {string} text */
    function katakanaToRomaji(text) {
        var chars = Array.from(String(text));
        var out = '';
        var doubleNext = false;
        for (var i = 0; i < chars.length; i++) {
            var c = chars[i];
            if (c === 'ッ') { doubleNext = true; continue; }
            if (c === 'ー') {
                var last = out.charAt(out.length - 1);
                if (MACRON[last]) out = out.slice(0, -1) + MACRON[last];
                continue;
            }
            var piece = '';
            if (i + 1 < chars.length && SMALL_KANA.indexOf(chars[i + 1]) >= 0 &&
                Object.prototype.hasOwnProperty.call(ROMAJI_OF, c + chars[i + 1])) {
                piece = ROMAJI_OF[c + chars[i + 1]];
                i++;
            } else if (Object.prototype.hasOwnProperty.call(ROMAJI_OF, c)) {
                piece = ROMAJI_OF[c];
            } else if (c === '・') {
                piece = ' ';
            } else {
                return '';
            }
            if (doubleNext && /^[a-z]/.test(piece) && VOWELS.indexOf(piece.charAt(0)) < 0) {
                piece = (piece.indexOf('ch') === 0 ? 't' : piece.charAt(0)) + piece;
            }
            doubleNext = false;
            out += piece;
        }
        out = out.replace(/\s+/g, ' ').trim();
        return out ? out.charAt(0).toUpperCase() + out.slice(1) : '';
    }

    var GTX_HOSTS = ['translate.googleapis.com', 'translate.google.com', 'translate.google.cn'];

    /** @param {string} host @returns {CjkEndpoint} */
    function gtxEnglish(host) {
        return {
            id: 'gtx-en@' + host,
            url: function (phrases) {
                return 'https://' + host + '/translate_a/single' + buildQueryString({
                    sl: 'ja', tl: 'en', dt: 't', client: 'gtx', q: trimEnd(phrases.join('\n'))
                });
            },
            parse: function (phrases, resp) {
                /** @type {Record<string, string>} */
                var byOriginal = {};
                /** @type {string[]} */
                var ordered = [];
                resp[0].forEach(function (/** @type {unknown[] | null} */ item) {
                    if (!item || typeof item[0] !== 'string' || typeof item[1] !== 'string') return;
                    byOriginal[trimEnd(item[1])] = trimEnd(item[0]);
                    ordered.push(trimEnd(item[0]));
                });
                var matched = phrases.map(function (phrase) { return byOriginal[phrase]; });
                if (matched.every(function (value) { return typeof value === 'string'; })) return matched;
                if (ordered.length === phrases.length) return ordered; // normalized originals: go by position
                throw new Error('cannot align translations');
            }
        };
    }

    /** @type {CjkEndpoint} */
    var DICT_ENGLISH = {
        // https://github.com/ssut/py-googletrans/issues/268
        id: 'dict-chrome-ex@translate.google.cn',
        url: function (phrases) {
            return 'https://translate.google.cn/translate_a/t' + buildQueryString({
                sl: 'ja', tl: 'en', dt: 't', client: 'dict-chrome-ex', q: trimEnd(phrases.join('\n'))
            });
        },
        parse: function (phrases, resp) {
            if (!resp.sentences) {
                /** @type {string[]} */
                var translated = resp[0].split('\n');
                if (translated.length !== phrases.length) throw new Error('cannot align translations');
                return translated.map(function (value) { return value.trim(); });
            }
            /** @type {Record<string, string>} */
            var byOriginal = {};
            resp.sentences.forEach(function (/** @type {{orig?: string, trans: string}} */ s) {
                if (s.orig) byOriginal[s.orig.trim()] = s.trans.trim();
            });
            var matched = phrases.map(function (phrase) { return byOriginal[phrase]; });
            if (matched.some(function (value) { return typeof value !== 'string'; })) {
                throw new Error('cannot align translations');
            }
            return matched;
        }
    };

    /** @param {string} host @returns {CjkEndpoint} */
    function gtxReading(host) {
        return {
            id: 'gtx-rm@' + host,
            url: function (phrases) {
                return 'https://' + host + '/translate_a/single' + buildQueryString({
                    sl: 'ja', tl: 'ja', dt: 'rm', client: 'gtx', q: phrases.join(SEPARATOR)
                });
            },
            parse: function (phrases, resp) {
                /** @type {string | null} */
                var block = null;
                resp[0].forEach(function (/** @type {unknown[] | null} */ item) {
                    if (item && item[0] === null && typeof item[3] === 'string') block = item[3];
                    else if (item && item[0] === null && typeof item[2] === 'string') block = item[2];
                });
                if (block === null) throw new Error('no transliteration in response');
                // (TypeScript cannot see the assignments in the callback above.)
                var readings = /** @type {string} */ (block).split(/\s*\|\s*/).map(function (value) { return value.trim(); });
                if (readings.length !== phrases.length) throw new Error('cannot align readings');
                // Google answers in romaji; the label is the same reading written in katakana.
                // Anything that is not Hepburn romaji (e.g. a Chinese pinyin guess) gets no label.
                return readings.map(romajiToKatakana);
            }
        };
    }

    var ENDPOINTS = {
        english: GTX_HOSTS.map(gtxEnglish).concat([DICT_ENGLISH]),
        reading: GTX_HOSTS.map(gtxReading)
    };
    /** @type {Record<string, number>} */
    var endpointDownUntil = {}; // endpoint id -> time
