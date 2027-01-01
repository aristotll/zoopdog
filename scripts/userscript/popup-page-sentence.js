// Popup userscript: the sentence strip (docs/page-words.md, "Sentence strip"). Point at a word, and the whole sentence
// stands at the edge of the window, word by word, each with its characters and a short meaning; the page itself stays as
// it is. It remains while the mouse goes along the sentence, until another one is pointed at, ✕ or Escape.
// A fragment, not a standalone script (see popup-page-words.js); it relies on zooShortMeaning and zooPageWordChoice there
// and on isCjkDefinition (popup-render.js).

/** @typedef {{key?: string, wordCount: number, results: Array<[string[], ZooSense[]]>}} ZooFoundWord */
/** Answers at once (the embedded dictionary) or later through `done` (the reader server).
 * @typedef {(context: string, done: (found: ZooFoundWord | null) => void) => ZooFoundWord | null | void} ZooWordLookup */

const ZOO_SENTENCE_WORDS = 60;
const ZOO_SENTENCE_BLOCK =
  'p, li, blockquote, figcaption, td, th, dt, dd, h1, h2, h3, h4, h5, h6, pre, article, section, div, body';

/** The sentence around a place in the page, without the readings over it: { text, at }, `at` the place in it.
 * @param {Text} node @param {number} begin */
function zooSentenceAt(node, begin) {
  const block = node.parentElement?.closest(ZOO_SENTENCE_BLOCK);
  if (!block) return null;
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: (one) => {
      if (one instanceof Text) return NodeFilter.FILTER_ACCEPT;
      return /^(?:RT|RP|SCRIPT|STYLE|ZD-NOTE)$/i.test(one.nodeName)
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT;
    },
  });
  let text = '';
  let at = -1;
  for (let one = walker.nextNode(); one; one = walker.nextNode()) {
    if (one === node) at = text.length + begin;
    if (one instanceof Text) text += one.data;
    else if (one instanceof Element && one.matches('br, ' + ZOO_SENTENCE_BLOCK)) text += '\n';
  }
  if (at < 0) return null;
  // A full stop inside a number or a name (3.5, v.v.) has no space behind it, and does not end the sentence.
  const ends = /[.!?…]+["”’»)]*(?=\s|$)|\n\s*\n|[。！？]/gu;
  let from = 0;
  let to = text.length;
  for (let end = ends.exec(text); end; end = ends.exec(text)) {
    const after = end.index + end[0].length;
    if (after <= at) from = after;
    else {
      to = after;
      break;
    }
  }
  const lead = text.slice(from, to).length - text.slice(from, to).trimStart().length;
  return { text: text.slice(from + lead, to).trimEnd(), at: at - from - lead };
}

/** The words of a sentence, each as far as the dictionary goes: [{ word, from, to, found }].
 * @param {string} text @param {ZooWordLookup} look @param {() => boolean} wanted
 * @param {(words: Array<{word: string, from: number, to: number, found: ZooFoundWord | null}>) => void} done */
function zooSentenceWords(text, look, wanted, done) {
  /** @type {Array<{from: number, to: number}>} */
  const pieces = [];
  const piece = /[\p{L}\p{M}\d]+(?:[-'’][\p{L}\p{M}\d]+)*/gu;
  for (let hit = piece.exec(text); hit && pieces.length < ZOO_SENTENCE_WORDS; hit = piece.exec(text))
    pieces.push({ from: hit.index, to: hit.index + hit[0].length });
  /** @type {Array<{word: string, from: number, to: number, found: ZooFoundWord | null}>} */
  const words = [];
  /** @param {number} start */
  function lookFrom(start) {
    if (!wanted()) return;
    if (start >= pieces.length) {
      done(words);
      return;
    }
    // A word does not go over a comma: what is looked up ends before the first one.
    let last = start;
    while (last + 1 < pieces.length && /^\s+$/.test(text.slice(pieces[last].to, pieces[last + 1].from))) last++;
    let answered = false;
    /** @param {ZooFoundWord | null} found */
    const take = (found) => {
      if (answered) return;
      answered = true;
      const count = Math.max(1, Math.min(found?.wordCount || 1, last - start + 1));
      const { from } = pieces[start];
      const { to } = pieces[start + count - 1];
      words.push({ word: text.slice(from, to), from, to, found });
      lookFrom(start + count);
    };
    const now = look(text.slice(pieces[start].from, pieces[last].to), take);
    if (now !== undefined) take(now);
  }
  lookFrom(0);
}

/** @type {HTMLElement | null} */
let zooSentence = null;
let zooSentenceText = '';
let zooSentenceTurn = 0;

function zooHideSentence() {
  zooSentenceTurn++;
  zooSentenceText = '';
  if (!zooSentence) return;
  zooSentence.remove();
  document.removeEventListener('keydown', zooSentenceKey);
  zooSentence = null;
}
/** @param {KeyboardEvent} event */
function zooSentenceKey(event) {
  if (event.key === 'Escape') zooHideSentence();
}

/** Lights the word the pointer is on and brings it into view, without moving the page. @param {number} at */
function zooMarkInSentence(at) {
  const list = zooSentence?.querySelector('ol');
  if (!list) return;
  Array.from(list.children).forEach((item) => {
    if (!(item instanceof HTMLElement)) return;
    const here = Number(item.dataset.from) <= at && at < Number(item.dataset.to);
    item.toggleAttribute('data-zd-here', here);
    if (here) list.scrollLeft = item.offsetLeft - (list.clientWidth - item.offsetWidth) / 2;
  });
}

/** @param {string} tag @param {string} text */
function zooSentenceLine(tag, text) {
  const line = document.createElement(tag);
  line.textContent = text;
  return line;
}

/** @param {Text} node @param {number} begin @param {ZooWordLookup} look */
function zooShowSentence(node, begin, look) {
  if (zooPageWordChoice('sentence') !== 'on' || node.parentElement?.closest('[id^="zoopdog-"]')) return;
  const sentence = zooSentenceAt(node, begin);
  if (!sentence) return;
  if (sentence.text === zooSentenceText) {
    zooMarkInSentence(sentence.at);
    return;
  }
  zooSentenceText = sentence.text;
  const turn = ++zooSentenceTurn;
  zooSentenceWords(
    sentence.text,
    look,
    () => turn === zooSentenceTurn,
    (words) => {
      if (words.length < 2) {
        zooHideSentence();
        return;
      }
      if (!zooSentence) {
        zooSentence = document.createElement('div');
        zooSentence.id = 'zoopdog-userscript-sentence';
        zooSentence.setAttribute('role', 'region');
        zooSentence.setAttribute('aria-label', 'The words of this sentence');
        const close = document.createElement('button');
        close.type = 'button';
        close.textContent = '✕';
        close.title = 'Close (Escape); Appearance, Sentence strip turns it off';
        close.setAttribute('aria-label', 'Close the sentence strip');
        close.addEventListener('click', zooHideSentence);
        zooSentence.append(document.createElement('ol'), close);
        document.addEventListener('keydown', zooSentenceKey);
        // What is pointed at or tapped in the strip is the strip's: no lookup starts there.
        ['pointerup', 'touchend', 'click'].forEach((type) =>
          zooSentence?.addEventListener(type, (event) => event.stopPropagation())
        );
      }
      const list = zooSentence.querySelector('ol');
      // Without spread syntax, which makes the Stay app run a script in the page's own world (test/stay-compat.test.js).
      list?.replaceChildren();
      words.forEach(({ word, from, to, found }) => {
        const item = document.createElement('li');
        item.dataset.from = String(from);
        item.dataset.to = String(to);
        const senses = found?.results[0]?.[1] || [];
        const characters = senses.find((sense) => isCjkDefinition(sense))?.[0] || '';
        const line = zooSentenceLine('b', word);
        line.lang = 'vi';
        item.append(
          line,
          zooSentenceLine('i', String(characters).split(/[\s,;/(]/)[0]),
          zooSentenceLine('span', (found && zooShortMeaning(found.results)) || '')
        );
        list?.append(item);
      });
      if (!zooSentence.isConnected) document.documentElement.appendChild(zooSentence);
      zooMarkInSentence(sentence.at);
    }
  );
}
