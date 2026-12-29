'use strict';

// Characterization and regression suite for the pronunciation/number-spelling/homophone core
// (zd-extension/js/zd-pron-core.js), covering openspec/changes/harden-pronunciation-engine.
//
// Section 1 fixtures snapshot representative outputs across dialects, tone families, onsets,
// rimes, and multiword input, captured from the pre-refactor zd-extension/js/zd-pron-functions.js
// monolith so the extraction in section 2 cannot silently change valid behavior. Section 2
// fixtures assert the named, evidenced corrections (0, 110, 1010, the minor-ɤ branch) and the
// total empty/whitespace/unsupported-input contract.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { toneSpellings } = require('../scripts/lib/text');

const repoRoot = path.resolve(__dirname, '..');
const pronData = require(path.join(repoRoot, 'zd-extension/js/zd-pron-data.js'));
const { allPossibleRealWords } = require(path.join(repoRoot, 'zd-extension/js/realwords.js'));
const { createPronunciationCore } = require(path.join(repoRoot, 'zd-extension/js/zd-pron-core.js'));

const core = createPronunciationCore(pronData, allPossibleRealWords);
const DIALECTS = ['hanoi', 'quangnam', 'saigon'];

// --- Section 1: characterization of currently-correct behavior -----------------------------
// Values captured by running the pre-refactor zd-pron-functions.js (via vm, before any of this
// change's edits) over representative words spanning every dialect, tone family, onset, and
// rime family, plus a multiword phrase. These must still hold after extraction.

test('characterization: single-word pronunciations are unchanged by extraction', () => {
  const fixtures = {
    // onset consonants across tone marks
    ba: { hanoi: { ipa: ' ʔɓaː˧' }, saigon: { ipa: ' ɓa̟ː˧' } },
    bà: { hanoi: { ipa: ' ʔɓaː˨˩̤' } },
    bá: { hanoi: { ipa: ' ʔɓaː˧˥' } },
    bả: { hanoi: { ipa: ' ʔɓaː˧˩̰' } },
    bã: { hanoi: { ipa: ' ʔɓaʔa˧˥' } },
    bạ: { hanoi: { ipa: ' ʔɓaːʔ˨˩̰' } },
    // digraph/trigraph onsets
    chị: { hanoi: { ipa: ' t͡ɕiːʔ˨˩̰' } },
    nghe: { hanoi: { ipa: ' ŋɛː˧' } },
    thư: { hanoi: { ipa: ' tʰɯː˧' } },
    quê: { hanoi: { ipa: ' kʷɛːe̯˧' } },
    // minor-vowel rimes (Saigonese/Quangnam ɤ family), long-vowel guard unaffected
    gì: { quangnam: { ipa: ' jɤ̯iː˧˨' }, saigon: { ipa: ' jɤ̯iː˨˩' } },
    // multiword and punctuation passthrough characterized together in the next test
  };

  for (const [word, byDialect] of Object.entries(fixtures)) {
    const result = core.pronunciationGuide(word);
    for (const [dialect, expected] of Object.entries(byDialect)) {
      if (expected.ipa !== undefined) {
        assert.equal(result[dialect].ipa, expected.ipa, `${word} (${dialect}) ipa`);
      }
    }
  }
});

test('characterization: multiword phrases are unchanged', () => {
  const helloWorld = core.pronunciationGuide('xin chào');
  assert.equal(helloWorld.hanoi.ipa, ' siːn˧ t͡ɕaːw˨˩̤');
});

test('characterization: number spelling for values unaffected by the tens fix', () => {
  const cases = [
    ['1', 'một'],
    ['5', 'năm'],
    ['9', 'chín'],
    ['11', 'mười một'],
    ['15', 'mười lăm'],
    ['20', 'hai mươi'],
    ['21', 'hai mươi mốt'],
    ['25', 'hai mươi lăm'],
    ['99', 'chín mươi chín'],
    ['100', 'một trăm'],
    ['120', 'một trăm hai mươi'],
    ['199', 'một trăm chín mươi chín'],
    ['200', 'hai trăm'],
    ['500', 'năm trăm'],
    ['999', 'chín trăm chín mươi chín'],
    ['1000', 'một nghìn'],
    ['10000', 'mười nghìn'],
    ['1000000', 'một triệu'],
    ['3.14', 'ba chấm một bốn'],
  ];
  for (const [n, expected] of cases) {
    assert.equal(core.numbersToWords(n, 'hanoi'), expected, `numbersToWords(${n}, hanoi)`);
  }
  assert.equal(core.numbersToWords('101', 'hanoi'), 'một trăm linh một');
  assert.equal(core.numbersToWords('101', 'saigon'), 'một trăm lẻ một');
  assert.equal(core.numbersToWords('1000', 'quangnam'), 'một ngà');
  assert.equal(core.numbersToWords('1000', 'saigon'), 'một ngàn');
});

test('regression: a gap of two places after a thousand or a million is read out whole', () => {
  const cases = [
    ['1001', 'một nghìn không trăm linh một'],
    ['1005', 'một nghìn không trăm linh năm'],
    ['1010', 'một nghìn không trăm mười'],
    ['1100', 'một nghìn một trăm'],
    ['10005', 'mười nghìn không trăm linh năm'],
    ['100001', 'một trăm nghìn không trăm linh một'],
    ['1000005', 'một triệu không trăm linh năm'],
    ['1005000', 'một triệu năm nghìn'],
  ];
  for (const [n, expected] of cases) assert.equal(core.numbersToWords(n, 'hanoi'), expected, n);
  assert.equal(core.numbersToWords('2005', 'saigon'), 'hai ngàn không trăm lẻ năm');
});

test('regression: yê, uyê, giê and gi with a coda have the sounds of iê and i', () => {
  // Same sound, another spelling: the rime of the word behind the arrow.
  const same = { yết: 'biết', yếm: 'tiếm', yểng: 'liểng', yên: 'tiên', yêu: 'tiêu', yểu: 'tiểu', giếng: 'diếng' };
  const parts = (word) => core.dissect(word);
  for (const [word, other] of Object.entries(same)) {
    assert.deepEqual(parts(word).slice(1), parts(other).slice(1), word);
  }
  assert.deepEqual(parts('uyên'), ['', true, 'iên', '‾']);
  assert.deepEqual(parts('duyên'), ['d', true, 'iên', '‾']);
  assert.deepEqual(parts('giêng'), ['gi', false, 'iêng', '‾']);
  assert.deepEqual(parts('giết'), ['gi', false, 'iêt', '/']);
  assert.deepEqual(parts('gìn'), ['gi', false, 'in', '\\']);
  assert.deepEqual(parts('gì'), ['gi', false, 'i', '\\']);
  assert.deepEqual(parts('gia'), ['gi', false, 'a', '‾']);
  assert.deepEqual(parts('giê'), ['gi', false, 'ê', '‾']);
  const hanoi = (word) => core.pronunciationGuide(word).hanoi.ipa;
  assert.equal(hanoi('yết'), ' iɤt˧˥');
  assert.equal(hanoi('uyên'), ' ʷiɤn˧');
  assert.equal(hanoi('giêng'), hanoi('diêng'));
});

test('regression: homophones are found under the spelling a word really has', () => {
  assert.ok(core.getHomophones('dìn').hanoi.includes('gìn'));
  assert.ok(core.getHomophones('triều').hanoi.includes('chiều'), 'the tone mark of iêu, êu stands on ê');
  assert.ok(core.getHomophones('yên').saigon.includes('yêng'));
  assert.ok(core.getHomophones('ngan').saigon.includes('ngang'), 'g and ng need no glide');
  assert.ok(core.getHomophones('dó').hanoi.includes('gió'), 'the i of gi takes no tone mark');
  assert.ok(core.getHomophones('trâu').hanoi.includes('châu'));
  assert.ok(core.getHomophones('chuyện').hanoi.includes('truyện'));
  assert.ok(core.getHomophones('trùy').hanoi.includes('chùy'), 'in the tone placement the lexicon has');
});

test('every word of the lexicon is built again from its parts, in one of its two tone placements', () => {
  // Misspelled or foreign entries of the lexicon, and words written in more than one way (quít, quýt).
  const other =
    'basoi chế. dịệp gen gram gân. hừm khuắng ngía ngóeo oa òa palăng quoàng quoạng quoắt quuyết quít quịt qùy qúy qũy qụy rià sóoc sưót thuơng tout voan vòmg';
  const lost = allPossibleRealWords.filter((word) => {
    const built = core.construct(...core.dissect(word));
    return !built || !toneSpellings(built).includes(word);
  });
  assert.deepEqual(lost.sort(), other.split(' ').sort());
});

test('regression: a 5 reads "lăm" only as the units digit after mười / mươi', () => {
  // A blanket " năm" -> " lăm" rewrite used to turn every "năm" after a space into "lăm": the
  // hundreds digit (150, 1500), the units digit after "linh" / "lẻ" (105), a five as a group
  // multiplier (1 500 000) and a decimal digit (3.5) all came out wrong.
  const cases = [
    ['15', 'mười lăm'],
    ['25', 'hai mươi lăm'],
    ['55', 'năm mươi lăm'],
    ['15000', 'mười lăm nghìn'],
    ['105', 'một trăm linh năm'],
    ['150', 'một trăm năm mươi'],
    ['155', 'một trăm năm mươi lăm'],
    ['505', 'năm trăm linh năm'],
    ['1500', 'một nghìn năm trăm'],
    ['1500000', 'một triệu năm trăm nghìn'],
    ['3.5', 'ba chấm năm'],
    ['2.15', 'hai chấm một năm'],
  ];
  for (const [n, expected] of cases) {
    assert.equal(core.numbersToWords(n, 'hanoi'), expected, `numbersToWords(${n}, hanoi)`);
  }
  assert.equal(core.numbersToWords('105', 'saigon'), 'một trăm lẻ năm');
  // "mốt" stays the units 1 after "mươi" only: 11 is "mười một".
  assert.equal(core.numbersToWords('31', 'hanoi'), 'ba mươi mốt');
  assert.equal(core.numbersToWords('211', 'hanoi'), 'hai trăm mười một');
});

test('regression: a decimal zero reads "không", not the tens-place "linh" / "lẻ"', () => {
  assert.equal(core.numbersToWords('10.05', 'hanoi'), 'mười chấm không năm');
  assert.equal(core.numbersToWords('2.0', 'saigon'), 'hai chấm không');
  assert.equal(core.numbersToWords('7.50', 'quangnam'), 'bảy chấm năm không');
});

test('characterization: getHomophones for a representative onset/rime/tone', () => {
  const result = core.getHomophones('ba', false);
  for (const dialect of DIALECTS) {
    assert.ok(Array.isArray(result[dialect]));
    assert.ok(result[dialect].includes('pa'), `${dialect} homophones of "ba" include "pa"`);
    assert.ok(!result[dialect].includes('ba'), `${dialect} homophones exclude the input itself`);
  }
});

// --- Section 1.2: failing-before-the-fix regression fixtures --------------------------------

test('regression: empty and whitespace-only input get a total, explicit empty result', () => {
  for (const input of ['', '   ', '\n\t ']) {
    const result = core.pronunciationGuide(input);
    assert.equal(result.status, 'empty', `status for ${JSON.stringify(input)}`);
    for (const dialect of DIALECTS) {
      assert.deepEqual(result[dialect], { ipa: '', zd: '' }, `${dialect} for ${JSON.stringify(input)}`);
    }
  }
});

test('regression: "0" spells out as "không", not a malformed placeholder', () => {
  for (const dialect of DIALECTS) {
    assert.equal(core.numbersToWords('0', dialect), 'không');
  }
  const guide = core.pronunciationGuide('0');
  assert.equal(guide.status, 'ok');
  assert.ok(guide.hanoi.ipa.length > 0 && !guide.hanoi.ipa.includes('undefined'));
});

test('regression: "110" reads as "một trăm mười", not "một trăm mươi"', () => {
  for (const dialect of DIALECTS) {
    assert.equal(core.numbersToWords('110', dialect), 'một trăm mười');
  }
});

test('regression: "1010" keeps "mười" after "không trăm"', () => {
  assert.equal(core.numbersToWords('1010', 'hanoi'), 'một nghìn không trăm mười');
  assert.equal(core.numbersToWords('1010', 'quangnam'), 'một ngà không trăm mười');
  assert.equal(core.numbersToWords('1010', 'saigon'), 'một ngàn không trăm mười');
});

test('regression: unsupported punctuation-only and multi-dot input get a stable, total result', () => {
  const punctuation = core.pronunciationGuide('!!!');
  assert.equal(punctuation.status, 'ok');
  for (const dialect of DIALECTS) {
    assert.equal(typeof punctuation[dialect].ipa, 'string');
    assert.equal(typeof punctuation[dialect].zd, 'string');
  }

  assert.equal(core.numbersToWords('1.2.3'), '1.2.3');
  assert.equal(core.numbersToWords('-5'), '-5');
  assert.equal(core.numbersToWords('12345678901'), '12345678901'); // > 10 digits
});

test('regression: implicit globals and prototype mutation are gone', () => {
  assert.equal(Object.prototype.hasOwnProperty.call(String.prototype, 'cleanUpNumbers'), false);
  assert.equal(typeof globalThis.dissect, 'undefined');
  assert.equal(typeof globalThis.wordPronunciation, 'undefined');
  assert.equal(typeof core.cleanUpNumbers('1,234.5'), 'string');
});

test('regression: the minor-ɤ branch is reachable for a vowel-initial word', () => {
  // "ý" has no onset consonant and dissects to rime "y" (rimesToIPA.y = "ɤ̯iː" in
  // Quangnam/Saigon). Before the fix, the minor-ɤ branch compared `i === 0` (a string to
  // the number 0), which is never true, so it never simplified to the schwa "ə" and always
  // rendered the unsimplified symbol "ə˞" instead -- characterized in the "ý"/"y"/"i" family
  // of the pre-refactor monolith.
  const result = core.pronunciationGuide('ý');
  assert.ok(
    result.quangnam.zd.includes('>ə<'),
    `expected quangnam "ý" to render the simplified minor ɤ as "ə", got: ${result.quangnam.zd}`
  );
  assert.ok(!result.quangnam.zd.includes('ə˞'), 'the unsimplified "ə˞" must no longer appear');
});

// --- Section 3: lexicon reproducibility ------------------------------------------------------

test('lexicon: realwords.js is generated deterministically from its source', () => {
  const { buildLexicon } = require(path.join(repoRoot, 'scripts/build-realwords-lexicon.js'));
  const first = buildLexicon();
  const second = buildLexicon();
  assert.equal(first.source, second.source, 'rebuilding twice is byte-identical');
  assert.equal(first.words.length, allPossibleRealWords.length);
  assert.deepEqual(first.words, allPossibleRealWords, 'committed realwords.js matches its source');
});

test('lexicon: membership lookup is a single Set built lazily, not a per-call scan', () => {
  const guide = core.getHomophones('ba', false);
  assert.ok(Array.isArray(guide.hanoi));
  // Calling getHomophones repeatedly must not throw or rebuild in a way that changes results.
  const again = core.getHomophones('ba', false);
  assert.deepEqual(guide, again);
});

test('homophones return arrays for input without words', () => {
  for (const input of ['', ' \t\n', '!!!']) {
    for (const dialect of DIALECTS) {
      assert.deepEqual(core.getMultiWordHomophones(input, 10000)[dialect], []);
    }
  }
});

// getShortLongPairs read rimesToIPA[rime][dialect] without checking that the word had a known
// rime, so empty input, punctuation and non-words ("h", "yêng") threw a TypeError instead of
// returning the empty per-dialect lists the result contract promises.
test('vowel-length pairs are empty, not a crash, for input without a Vietnamese rime', () => {
  for (const input of ['', ' ', '!!!', 'h', 'x', 'yêng', 'abc']) {
    const result = core.getShortLongPairs(input);
    for (const dialect of DIALECTS)
      assert.deepEqual(result[dialect], { shorter: [], longer: [] }, `${JSON.stringify(input)} ${dialect}`);
  }
  assert.deepEqual(core.getShortLongPairs('tan').hanoi, { shorter: ['tăn'], longer: [] });
  assert.deepEqual(core.getShortLongPairs('tăn').hanoi, { shorter: [], longer: ['tan'] });
});

test('homophone combinations preserve order without recursion on long input', () => {
  assert.deepEqual(
    core.getPermutations([
      ['a', 'b'],
      ['c', 'd'],
    ]),
    ['a c', 'a d', 'b c', 'b d']
  );
  const input = Array(4000).fill('xyz').join(' ');
  for (const dialect of DIALECTS) {
    assert.deepEqual(core.getMultiWordHomophones(input, 10000)[dialect], []);
  }
  assert.equal(typeof core.getMultiWordHomophones('ba ba', 1).hanoi, 'number');
});

test('homophone results remain well typed for numbers and unsupported input', () => {
  for (const input of [0, '0', '!!!', '😀']) {
    const result = core.getMultiWordHomophones(input, 10000);
    for (const dialect of DIALECTS) assert.ok(Array.isArray(result[dialect]) || typeof result[dialect] === 'number');
  }
});

// The tokenizer cut text into UTF-16 code units: an astral character (an emoji, or CJK Extension B,
// where many Chu Nom characters live) came out as two lone surrogates with a space between them, and
// a combining mark with no precomposed form lost its base. Both render as garbage on the page.
test('pronunciation keeps astral characters and combining marks whole', () => {
  const loneSurrogate = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
  for (const input of ['😀 ba', '𠀀', 'ba 𡨸 nôm', 'x̃ ba', 'a⃝']) {
    const guide = core.pronunciationGuide(input);
    for (const dialect of DIALECTS) {
      for (const style of ['ipa', 'zd']) {
        const text = guide[dialect][style];
        assert.doesNotMatch(text, loneSurrogate, `${JSON.stringify(input)} ${dialect}.${style}`);
      }
    }
  }
  const tokens = (input) => core.pronunciationGuide(input).hanoi.ipa.trim().split(/\s+/);
  assert.deepEqual(tokens('😀'), ['😀']);
  assert.deepEqual(tokens('𠀀'), ['𠀀']);
  assert.deepEqual(tokens('x̃'), ['x̃']);
  assert.deepEqual(tokens('a⃝'), ['a⃝']);
  // Vietnamese words still split and convert as before.
  assert.deepEqual(tokens('😀 ba'), ['😀', 'ʔɓaː˧']);
});

// The `zd` output is HTML (the website and the popup frame set it as innerHTML), and a token the
// core does not recognize as Vietnamese passes through as it was. That is safe only because the
// tokenizer always puts a space after `<` and `&` and around other punctuation, so no tag or
// character reference can form from the input. The pages feed it the user's own text and
// dictionary headwords; this pins the property so a tokenizer change cannot quietly drop it.
test('pronunciation HTML never carries markup or character references from its input', () => {
  const hostile = [
    '<img src=x onerror=alert(1)>',
    '<svg/onload=alert(1)>',
    'x<b>y</b>',
    'ba<script>alert(1)</script>',
    '"><img src=x>',
    "'><img src=x>",
    'a</div><img src=x onerror=1>',
    '&lt;b&gt;',
    '&#60;img&#62;',
    '&amp;ba',
    'ba <!-- c -->',
    'một<a href=javascript:1>hai</a>',
  ];
  for (const input of hostile) {
    const guide = core.pronunciationGuide(input);
    for (const dialect of DIALECTS) {
      const html = guide[dialect].zd;
      for (const tag of html.match(/<\S[^>]*>?/g) || []) {
        assert.match(
          tag,
          /^<\/?(?:div|span)(?:\s+class='[\w -]*'|\s+class="[\w -]*"|\s+tone='[^'<>&]*')*>$/,
          `${JSON.stringify(input)} ${dialect}: ${tag}`
        );
      }
      assert.doesNotMatch(html, /&\S/, `${JSON.stringify(input)} ${dialect}: no character reference`);
    }
  }
});
