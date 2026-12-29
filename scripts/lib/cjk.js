'use strict';

const { cleanText } = require('./text');

// The one place these CJK code-point ranges are written down. Every script that recognizes
// Nom/CJK characters imports from here.
const CJK_PATTERN = /[㐀-䶿一-鿿豈-﫿\u{20000}-\u{323AF}]/u;
const CJK_SEQUENCE_PATTERN = /[㐀-䶿一-鿿豈-﫿\u{20000}-\u{323AF}]+/gu;
const CJK_ONLY_PATTERN = /^[㐀-䶿一-鿿豈-﫿\u{20000}-\u{323AF}]+$/u;

const DEFAULT_SEPARATORS = /[|/,;，、]+/u;

// Nom candidate extraction, with the divergences between the historical copies expressed as
// options instead of separate functions:
//   requireCjk           skip text with no CJK at all (the Nom builder's guard)
//   stripParentheticals  drop "(...)" / "（...）" glosses before matching
//   separators           split on these before matching, or null to skip splitting
// The defaults reproduce scripts/build-nom-userscript.js, the strictest existing caller.
/**
 * @param {unknown} value
 * @param {{requireCjk?: boolean, stripParentheticals?: boolean, separators?: RegExp | null, cleanOptions?: {stripNul?: boolean}}} [options]
 * @returns {string[]}
 */
function extractNomCandidates(value, options = {}) {
  const { requireCjk = true, stripParentheticals = true, separators = DEFAULT_SEPARATORS, cleanOptions = {} } = options;

  const text = cleanText(value, cleanOptions);
  if (requireCjk && !CJK_PATTERN.test(text)) {
    return [];
  }

  const stripped = stripParentheticals ? text.replace(/[（(][^）)]*[）)]/gu, '') : text;

  if (!separators) {
    return stripped.match(CJK_SEQUENCE_PATTERN) || [];
  }

  return stripped.split(separators).flatMap((piece) => piece.match(CJK_SEQUENCE_PATTERN) || []);
}

// A definition that is Chu Nom alone (characters, separators, no Latin letter): shown as a rendering, never as a meaning.
/** @param {string} def */
function isNomDefinition(def) {
  return CJK_PATTERN.test(def) && !/[A-Za-z]/.test(def);
}

// A term is embedded in NOM_MAP only if it is long enough or non-ASCII; short ASCII words
// would otherwise annotate ordinary English prose.
/** @param {string} term */
function isEmbeddableTerm(term) {
  return Boolean(term) && (Array.from(term.replace(/\s/g, '')).length >= 2 || /[^\x00-\x7F]/.test(term));
}

// Japanese (shinjitai) and old-print shapes, each followed by the standard Chinese character it looks like. Only shapes
// that are neither the traditional nor the simplified form: 戶/户 both stay, 戸 is the repeat. 内, 黄, 强 and the like are
// simplified forms too, so they are not listed.
const GLYPH_VARIANTS = new Map(
  (
    '戸戶 黒黑 歩步 毎每 恵惠 徳德 緑綠 渉涉 歳歲 気氣 楽樂 読讀 説說 郷鄉 鄕鄉 産產 靑青 淸清 眞真 値值 卽即 旣既 硏研 ' +
    '増增 頼賴 暦曆 歴歷 浄淨 勲勳 焼燒 暁曉 堕墮 塩鹽 続續 総總 縁緣 奥奧 姫姬 巻卷 圏圈 拝拜 挿插 捜搜 掲揭 揺搖 検檢 ' +
    '剣劍 倹儉 験驗 単單 弾彈 戦戰 獣獸 巣巢 桜櫻 蔵藏 臓臟 舗鋪 覚覺 仏佛 払拂 仮假 価價 児兒 両兩 円圓 処處 辺邊 ' +
    '応應 広廣 拡擴 鉱鑛 駅驛 訳譯 択擇 沢澤 釈釋'
  )
    .split(' ')
    .map((pair) => /** @type {[string, string]} */ (Array.from(pair)))
);

// The standard spelling of `token` when `present` already has it, otherwise the token itself: a word that only
// exists in the variant shape keeps it.
/** @param {string} token @param {Set<string>} present */
function foldGlyphVariant(token, present) {
  const standard = Array.from(token, (char) => GLYPH_VARIANTS.get(char) || char).join('');
  return present.has(standard) ? standard : token;
}

module.exports = {
  foldGlyphVariant,
  CJK_PATTERN,
  CJK_SEQUENCE_PATTERN,
  CJK_ONLY_PATTERN,
  extractNomCandidates,
  isEmbeddableTerm,
  isNomDefinition,
};
