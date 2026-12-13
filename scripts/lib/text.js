'use strict';

// The single normalization implementation for every script in this repository.
// `stripNul` exists because the MDX extractor reads binary-ish dictionary payloads that can
// carry embedded NUL characters; it is an option rather than a forked copy of cleanText.
/** @param {unknown} value @param {{stripNul?: boolean}} [options] */
function cleanText(value, options = {}) {
  let text = String(value || '').replace(/^\uFEFF/, '');
  if (options.stripNul) {
    text = text.replace(/\u0000/g, '');
  }
  return text.normalize('NFC').trim();
}

// Plain `toLowerCase()`, not `toLocaleLowerCase('vi-VN')`: Vietnamese has no locale-specific case mapping (only Turkish/Azeri/Lithuanian
// do), so the keys are byte-identical, and this is about 6x faster over the 76k headwords every builder normalizes.
/** @param {unknown} value @param {{stripNul?: boolean}} [options] */
function normalizeTerm(value, options = {}) {
  return cleanText(value, options)
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

// Same as `normalizeTerm` minus the lowercasing -- the key a `caseSensitive`
// `user_nom_order.jsonc` row (see scripts/user-nom-order.js) is read and
// written under, so "Đỗ" and "đỗ" can each carry their own row without
// `normalizeTerm`'s casefold making them collide.
/** @param {unknown} value @param {{stripNul?: boolean}} [options] */
function exactKey(value, options = {}) {
  return cleanText(value, options).replace(/\s+/g, ' ');
}

// Accent folding is only ever used for matching no-diacritic or mistyped input against
// local dictionary keys. It must never produce a stored `vi` value.
/** @param {unknown} value */
function foldAccents(value) {
  return normalizeTerm(value)
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC');
}

// The other tone-mark placement of the words ending in oa/oe/uy ("hoả" <-> "hỏa", "thuỷ" <-> "thủy"): both spellings are the same word,
// but `normalizeTerm` keeps them as two keys. Returns the variant with the mark moved from the last vowel to the first, or '' when no
// word has one (the placement only varies at the very end of a syllable: "hoàng" has no "hòang").
/** @param {unknown} value */
function toneShiftVariant(value) {
  const variant = normalizeTerm(value).normalize('NFD')
    .replace(/([ou])([ae]|y)([\u0300\u0301\u0303\u0309\u0323])(?=\s|$)/g, '$1$3$2')
    .normalize('NFC');
  return variant === normalizeTerm(value) ? '' : variant;
}

/** @param {any[]} values */
function stableUnique(values) {
  return Array.from(new Set(values.filter(Boolean)));
}

// A field that may hold one value or a list of them, as cleaned non-empty strings.
/** @param {unknown} value @returns {string[]} */
function asTextArray(value) {
  const values = Array.isArray(value) ? value : [value];
  return values.map((item) => cleanText(item)).filter(Boolean);
}

// The " / "-joined candidate list a nom map value holds, as cleaned non-empty strings.
/** @param {unknown} value @returns {string[]} */
function splitCandidateText(value) {
  return String(value || '')
    .split(/\s+\/\s+/)
    .map((item) => cleanText(item))
    .filter(Boolean);
}

// Two-digit zero padding for the date stamps the release and lifecycle scripts write.
/** @param {unknown} value */
function pad2(value) {
  return String(value).padStart(2, '0');
}

module.exports = {
  cleanText,
  normalizeTerm,
  exactKey,
  foldAccents,
  toneShiftVariant,
  stableUnique,
  asTextArray,
  splitCandidateText,
  pad2
};
