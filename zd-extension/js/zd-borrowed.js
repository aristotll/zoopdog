'use strict';

// Which Vietnamese words came from Chinese ("Borrowed words"). Inlined into the nom-ruby userscript and required by the
// tests. The rule and its data are book-translator's (scripts/reader/reading_aids.py, which also writes
// zd-extension/db_src/han_viet_readings.json); the Reader and this script must mark the same words, so a change is made
// in both. How often the rule is wrong: book-translator, docs/research/borrowed-words/README.md.

/** @typedef {{native: string[], borrowed: string[], readings: Record<string, string>}} ZdHanVietData */

// "khóa" and "khoá", "lý" and "lí" are the same reading: the letters, then the tone mark, with y written i.
/** @param {string} syllable */
function zdSoundKey(syllable) {
  const letters = syllable.toLowerCase().normalize('NFD');
  const tones = /[\u0300\u0301\u0303\u0309\u0323]/g;
  const base = letters.replace(tones, '').replace(/^(h|k|l|m|s|t|qu|)y$/, '$1i');
  return base.normalize('NFC') + (letters.match(tones) || []).join('');
}

/** @param {ZdHanVietData} data @returns {(word: string, characters: string) => boolean} */
function zdCreateBorrowedWords(data) {
  const native = new Set(data.native);
  const borrowed = new Set(data.borrowed);
  /** @type {Map<string, {anywhere: Set<string>, inCompound: Set<string>}>} */
  const known = new Map();

  // A reading marked "+" holds only inside a longer word: 品 is native alone (phẩm) and Hán Việt in 產品 (sản phẩm).
  /** @param {string} char */
  function readingsOf(char) {
    let found = known.get(char);
    if (!found) {
      const row = (Object.hasOwn(data.readings, char) ? data.readings[char] : '').split(' ').filter(Boolean);
      found = {
        anywhere: new Set(row.filter((reading) => !reading.endsWith('+')).map(zdSoundKey)),
        inCompound: new Set(row.map((reading) => zdSoundKey(reading.replace('+', '')))),
      };
      known.set(char, found);
    }
    return found;
  }

  return (word, characters) => {
    const plain = word.normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ');
    if (borrowed.has(plain)) return true;
    const syllables = plain.split(' ').filter(Boolean);
    const chars = characters.match(/[\s\S]/gu) || [];
    if (!syllables.length || syllables.length !== chars.length || native.has(plain + ' ' + characters)) return false;
    const where = syllables.length > 1 ? 'inCompound' : 'anywhere';
    return syllables.every((syllable, i) => readingsOf(chars[i])[where].has(zdSoundKey(syllable)));
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { zdSoundKey, zdCreateBorrowedWords };
}
