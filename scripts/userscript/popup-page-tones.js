// Popup userscript: the tone line of the page's words (docs/page-words.md, "Tone line"). Under every word with a reading
// the height of the voice is drawn from its spelling (Vietnamese) or its Jyutping (Chinese): rising, falling, level, broken,
// cut short. The levels are the textbook ones (Hà Nội; Hong Kong), the same as in book-translator's tone_contours.py.
// A fragment, not a standalone script (see popup-page-words.js). It adds an attribute and one custom property to the
// <ruby>s of our own two scripts; the stylesheet draws the shape with clip-path, so no picture is loaded and a page that
// allows none shows the line as well.

/** By the tone mark, decomposed. @type {Record<string, string>} */
const ZOO_TONES_VI = { '': '33', '\u0300': '21', '\u0301': '35', '\u0309': '313', '\u0303': '325', '\u0323': '21' };
/** @type {Record<string, string>} */
const ZOO_TONES_YUE = { 1: '55', 2: '25', 3: '33', 4: '21', 5: '23', 6: '22' };
const ZOO_TONE_STROKE = 15; // percent of the line's height

/** The levels of a syllable, 1 low to 5 high, "!" behind one that is cut short; '' for what has no tone we know.
 * @param {string} syllable */
function zooToneOf(syllable) {
  const letters = syllable.toLowerCase().normalize('NFD');
  const yue = /^([a-z]{1,6})([1-6])$/.exec(letters);
  if (yue) return ZOO_TONES_YUE[yue[2]] + (/[ptk]$/.test(yue[1]) ? '!' : '');
  const marks = letters.match(/[\u0300\u0301\u0309\u0303\u0323]/g) || [];
  const bare = letters.replace(/\p{M}/gu, '').replace(/đ/g, 'd');
  // No word with f, j, w or z is Vietnamese, and no syllable has two tones.
  if (!/^[a-z]{1,7}$/.test(bare) || /[fjwz]/.test(bare) || marks.length > 1) return '';
  return ZOO_TONES_VI[marks[0] || ''] + (/(?:p|t|c|ch)$/.test(bare) ? '!' : '');
}

/** The line of a word as one polygon in percent: each syllable over its own letters. '' when no syllable has a tone.
 * @param {string} text the word as spelled, or its Jyutping */
function zooToneShape(text) {
  const syllables = text
    .trim()
    .split(/[\s-]+/)
    .filter(Boolean);
  const letters = syllables.reduce((sum, syllable) => sum + syllable.length, 0) || 1;
  /** @type {string[]} */
  const there = [];
  /** @type {string[]} */
  const back = [];
  let at = 0;
  let any = false;
  syllables.forEach((syllable) => {
    const width = (syllable.length / letters) * 100;
    const levels = zooToneOf(syllable);
    if (levels) {
      any = true;
      const short = levels.endsWith('!');
      const heights = Array.from(levels.replace('!', ''));
      const from = at + width * 0.08;
      const long = width * (short ? 0.42 : 0.84);
      heights.forEach((level, i) => {
        const x = (from + (long * i) / (heights.length - 1)).toFixed(1);
        const y = ((5 - Number(level)) / 4) * (100 - ZOO_TONE_STROKE);
        there.push(`${x}% ${y.toFixed(1)}%`);
        back.push(`${x}% ${(y + ZOO_TONE_STROKE).toFixed(1)}%`);
      });
      // Between two syllables the shape has no height, so nothing is drawn there.
      const x = (from + long).toFixed(1);
      const y = (((5 - Number(heights[heights.length - 1])) / 4) * (100 - ZOO_TONE_STROKE)).toFixed(1);
      there.push(`${x}% ${y}%`);
      back.push(`${x}% ${y}%`);
      const start = there.length - heights.length - 1;
      there.splice(start, 0, `${from.toFixed(1)}% ${there[start].split(' ')[1]}`);
      back.splice(start, 0, `${from.toFixed(1)}% ${there[start].split(' ')[1]}`);
    }
    at += width;
  });
  return any ? `polygon(${there.concat(back.reverse()).join(', ')})` : '';
}

/** What the line of a ruby is read from: the Vietnamese word itself, or the Jyutping over the characters.
 * @param {Element} ruby */
function zooToneText(ruby) {
  const direct = (/** @type {(child: ChildNode) => boolean} */ wanted) =>
    Array.from(ruby.childNodes)
      .filter(wanted)
      .map((child) => child.textContent || '')
      .join(' ');
  if (ruby.classList.contains('zoopdog-nom-ruby')) return direct((child) => !/^(?:RT|RP)$/i.test(child.nodeName));
  const reading = direct((child) => /^RT$/i.test(child.nodeName));
  return /^(?:[a-z]{1,6}[1-6][\s-]*)+$/.test(reading.trim()) ? reading : '';
}

const ZOO_TONE_RUBY = 'ruby.zoopdog-nom-ruby, ruby.zd-cjk-ruby, ruby.zd-cjk-ruby ruby';

/** @param {ParentNode} root */
function zooDrawTones(root) {
  root.querySelectorAll(ZOO_TONE_RUBY).forEach((ruby) => {
    const text = zooToneText(ruby);
    if (ruby.getAttribute('data-zd-tone-of') === text) return;
    const shape = text && zooToneShape(text);
    if (!shape || !(ruby instanceof HTMLElement)) {
      if (ruby.hasAttribute('data-zd-tone-of')) zooEraseTone(ruby);
      return;
    }
    ruby.setAttribute('data-zd-tone-of', text);
    ruby.style.setProperty('--zd-tones', shape);
  });
}
/** @param {Element} ruby */
function zooEraseTone(ruby) {
  ruby.removeAttribute('data-zd-tone-of');
  if (!(ruby instanceof HTMLElement)) return;
  ruby.style.removeProperty('--zd-tones');
  if (!ruby.getAttribute('style')) ruby.removeAttribute('style');
}

/** @type {MutationObserver | null} */
let zooToneWatch = null;
let zooToneTimer = 0;
/** @param {boolean} on */
function zooWatchTones(on) {
  if (on && !zooToneWatch) {
    const draw = () => {
      zooToneTimer = 0;
      if (zooToneWatch) zooDrawTones(document);
    };
    // Readings arrive after the page does and with every line a feed adds.
    zooToneWatch = new MutationObserver(() => {
      if (!zooToneTimer) zooToneTimer = window.setTimeout(draw, 200);
    });
    zooToneWatch.observe(document.documentElement, { childList: true, characterData: true, subtree: true });
    zooDrawTones(document);
  } else if (!on && zooToneWatch) {
    zooToneWatch.disconnect();
    zooToneWatch = null;
    clearTimeout(zooToneTimer);
    zooToneTimer = 0;
    document.querySelectorAll('[data-zd-tone-of]').forEach(zooEraseTone);
  }
}
