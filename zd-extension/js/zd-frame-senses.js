// The website popup frame's sense list, grouped for reading (docs/2026-12-14-visual-review.md, frame P1).
//
// A dictionary entry such as `ta` carries dozens of senses that are a single Hán/Nôm form each; as
// one bullet apiece they pushed the first English meaning out of the 340 px frame. Like the
// userscript popup (renderDefinitionItems in scripts/userscript/popup-render.js), the frame shows
// the English senses first and every Hán/Nôm-only sense on one line after them. Loaded as a classic
// script by frame.pug (a global), and required by the tests under Node.

/** @typedef {{def: string, pos: string, headword?: string}} ZdFrameSense */
/** @typedef {{def: string, pos: string, headword?: string, cjk?: true}} ZdFrameItem */

const ZD_FRAME_CJK_RE = /[㐀-䶿一-鿿豈-﫿\u{20000}-\u{323AF}]/u;
const ZD_FRAME_CJK_SEQUENCE_RE = /[㐀-䶿一-鿿豈-﫿\u{20000}-\u{323AF}]+/gu;

/** A sense that is only Hán/Nôm characters: no part of speech, no Latin letter. @param {ZdFrameSense} sense */
function zdIsCjkOnlySense(sense) {
  return !sense.pos && ZD_FRAME_CJK_RE.test(sense.def) && !/[A-Za-z]/.test(sense.def);
}

/**
 * The senses to list: every other sense in its order, then one `cjk` item joining the distinct
 * Hán/Nôm forms with " · " (none when there are none).
 * @param {ZdFrameSense[]} senses
 * @returns {ZdFrameItem[]}
 */
function zdGroupFrameSenses(senses) {
  /** @type {ZdFrameItem[]} */
  const items = [];
  /** @type {string[]} */
  const forms = [];
  for (const sense of senses) {
    if (zdIsCjkOnlySense(sense)) {
      for (const form of sense.def.match(ZD_FRAME_CJK_SEQUENCE_RE) || []) {
        if (!forms.includes(form)) forms.push(form);
      }
    } else {
      items.push(sense);
    }
  }
  if (forms.length) items.push({ def: forms.join(' · '), pos: '', cjk: true });
  return items;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { zdIsCjkOnlySense, zdGroupFrameSenses };
}
