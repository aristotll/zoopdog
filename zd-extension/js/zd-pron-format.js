// Homophones written in the shape of the text they came from (docs/2026-12-14-visual-review.md,
// homophones P1).
//
// getMultiWordHomophones (zd-pron-core.js) answers lower-case word units joined by single spaces
// ("giảm giá là gì ? nguyễn hoàng là ai ?"). zdFormatHomophonesLike writes each one back in the shape
// of the source: a unit capitalised (or all capitals) in the source is capitalised the same way, and
// the text between units is the source's own ("gì?" keeps its question mark attached). A homophone
// whose unit count differs from the source's is returned as it is. Loaded as a classic script by
// homophones.pug and pronunciation.pug (a global, wrapped as `formatHomophonesLike` by
// zd-pron-functions.js), and required by the tests under Node.

/**
 * @param {string} part @param {string} unit
 * @returns {string}
 */
function zdCaseLike(part, unit) {
  var letters = unit.replace(/[^\p{L}]/gu, "")
  if (!letters) return part
  if (letters.length > 1 && letters === letters.toUpperCase()) return part.toUpperCase()
  if (letters[0] !== letters[0].toLowerCase()) return part.charAt(0).toUpperCase() + part.slice(1)
  return part
}

/**
 * @param {unknown} str the text the homophones were made from
 * @param {string[]} homophones getMultiWordHomophones' answers for `str`
 * @param {RegExp} wordUnitsRegex the word-unit pattern of zd-pron-data.js (global, sticky-free)
 * @returns {string[]}
 */
function zdFormatHomophonesLike(str, homophones, wordUnitsRegex) {
  var source     = (str === null || str === undefined) ? "" : String(str).normalize()
    , units      = /** @type {string[]} */ ([])
    , separators = /** @type {string[]} */ ([])
    , cursor     = 0
  for (const match of source.matchAll(wordUnitsRegex)) {
    separators.push(source.slice(cursor, match.index))
    units.push(match[0])
    cursor = (match.index || 0) + match[0].length
  }
  return homophones.map((homophone) => {
    var parts = homophone.split(" ")
    if (parts.length !== units.length) return homophone
    return parts.map((part, i) => (i ? separators[i] : "") + zdCaseLike(part, units[i])).join("")
  })
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {zdFormatHomophonesLike};
}
