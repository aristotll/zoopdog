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
  return cleanText(value, options).toLowerCase().replace(/\s+/g, ' ');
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

// The two places a tone mark is written in the words ending in oa/oe/uy: on the last vowel ("hoả", "thuỷ") or on the first ("hỏa",
// "thủy"). Both are the same word, but `normalizeTerm` keeps them as two keys. The place only varies at the very end of a syllable
// ("hoàng" has no "hòang"), and never after q, where the u belongs to the consonant ("quý" has no "qúy"). Matched on NFD text.
const TONE_MARKS = '[\\u0300\\u0301\\u0303\\u0309\\u0323]';
const TONE_ON_LAST = new RegExp(`(o(?=[ae])|(?<!q)u(?=y))([aey])(${TONE_MARKS})(?![\\p{L}\\p{M}])`, 'giu');
const TONE_ON_FIRST = new RegExp(`(o(?=.[ae])|(?<!q)u(?=.y))(${TONE_MARKS})([aey])(?![\\p{L}\\p{M}])`, 'giu');

/** "hoả" as "hỏa"; other text as it is. @param {string} text */
function toneOnFirst(text) {
  return text.normalize('NFD').replace(TONE_ON_LAST, '$1$3$2').normalize('NFC');
}

/** "hỏa" as "hoả"; other text as it is. @param {string} text */
function toneOnLast(text) {
  return text.normalize('NFD').replace(TONE_ON_FIRST, '$1$3$2').normalize('NFC');
}

// `text` itself first, then the text written all in one and all in the other tone placement; one item when no word of it has two.
/** @param {string} text @returns {string[]} */
function toneSpellings(text) {
  return Array.from(new Set([text.normalize('NFC'), toneOnFirst(text), toneOnLast(text)]));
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
  toneOnFirst,
  toneSpellings,
  stableUnique,
  asTextArray,
  splitCandidateText,
  pad2,
};
