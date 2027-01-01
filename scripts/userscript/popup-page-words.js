// Popup userscript: what the page itself keeps of the words you know and the words you look up (docs/page-words.md).
//   Page readings   show all readings, first/three on the page, first per paragraph, or single-occurrence words
//   Reading placement keeps the normal ruby or puts readings in inline brackets
//   Borrowed words  Vietnamese words from Chinese are red with their characters, native words lose theirs
//                   or stand on the line in their characters, with the spelling small above (mixed script)
//   Page notes      a word you tap or click keeps its short meaning, under it or beside it, until the page is left
//   Tone line       how the voice goes, drawn under each word that has a reading (popup-page-tones.js)
//   Sentence strip  every word of the sentence you point at, with its meaning, at the edge of the window
//                   (popup-page-sentence.js)
// All of them use the original rendering at first. The choices sit in the popup's Appearance and are kept by the script manager.
// A fragment, not a standalone script: scripts/build-popupdict-userscript.js concatenates it into the popup
// userscript's single IIFE. It relies on zooMobilePreference (popup-mobile.js), isCjkDefinition and the ZooSense type
// (popup-render.js), zdWordSpans (zd-words.js), zooWatchTones and zooHideSentence (the two fragments above). The readings themselves belong to the nom-ruby and cjk-ruby
// scripts; this one only sets attributes on their <ruby>s, and popup-page-words.css does the rest.

/** @typedef {{id: string, label: string}} ZooChoice */
/** @type {Array<{id: string, name: string, label: string, options: ZooChoice[]}>} the first option of each is "as before" */
const zooPageWordSettings = [
  {
    id: 'zd.page-readings',
    name: 'readings',
    label: 'Page readings',
    options: [
      { id: 'always', label: 'Always' },
      { id: 'first', label: 'First time only' },
      { id: 'three', label: 'First three times' },
      { id: 'paragraph', label: 'First in each paragraph' },
      { id: 'rare', label: 'Only words seen once' },
    ],
  },
  {
    id: 'zd.page-reading-placement',
    name: 'placement',
    label: 'Reading placement',
    options: [
      { id: 'ruby', label: 'Above the word (original)' },
      { id: 'inline', label: 'Inline brackets' },
    ],
  },
  {
    id: 'zd.page-borrowed',
    name: 'borrowed',
    label: 'Borrowed words',
    options: [
      { id: 'off', label: 'Off' },
      { id: 'on', label: 'Red, with characters' },
      { id: 'mixed', label: 'In characters, spelling above' },
    ],
  },
  {
    id: 'zd.page-notes',
    name: 'notes',
    label: 'Page notes',
    options: [
      { id: 'off', label: 'Off' },
      { id: 'under', label: 'Under the word' },
      { id: 'side', label: 'Beside the word' },
      { id: 'folio', label: 'Page folio · endnotes' },
      { id: 'register', label: 'Word register · A–Z' },
      { id: 'recall', label: 'Recall deck · self-check' },
    ],
  },
  {
    id: 'zd.page-tones',
    name: 'tones',
    label: 'Tone line',
    options: [
      { id: 'off', label: 'Off' },
      { id: 'on', label: 'Under the word' },
    ],
  },
  {
    id: 'zd.page-sentence',
    name: 'sentence',
    label: 'Sentence strip',
    options: [
      { id: 'off', label: 'Off' },
      { id: 'on', label: 'Every word, at the edge of the window' },
    ],
  },
];
const ZOO_RUBY = 'ruby.zoopdog-nom-ruby, ruby.zd-cjk-ruby';
const ZOO_NOTE_CHARS = 28;

// ----- Page readings: how often a word was met before, from the top of the page ---------------------------------

// The word with its reading, as one text: a word that is read another way is another word. The title of a nom ruby holds
// the whole word's characters, so one syllable of a longer word is not mistaken for the word it is by itself.
/** @param {Element} ruby */
function zooReadingKey(ruby) {
  return (ruby.getAttribute('title') || '') + '\n' + (ruby.textContent || '').toLowerCase();
}

/** Count only the active density mode's marks; document order, never annotation arrival order. @param {ParentNode} root */
function zooMarkMetReadings(root) {
  const mode = zooPageWordChoice('readings');
  /** @type {Map<string, number>} */
  const met = new Map();
  /** @type {Map<Element | ParentNode, Map<string, number>>} */
  const blocks = new Map();
  const entries = Array.from(root.querySelectorAll(ZOO_RUBY), (ruby) => ({
    ruby,
    key: zooReadingKey(ruby),
    hidden: !!ruby.closest('#zoopdog-userscript-popup, [hidden], [aria-hidden="true"]'),
  }));
  if (mode === 'rare') {
    entries.forEach(({ key, hidden }) => {
      if (!hidden) met.set(key, Math.min((met.get(key) || 0) + 1, 2));
    });
  }
  entries.forEach(({ ruby, key, hidden }) => {
    let times = 0;
    if (hidden) {
      // Explicitly hidden UI must not take the first occurrence from visible text.
    } else if (mode === 'rare') {
      times = (met.get(key) || 0) > 1 ? 1 : 0;
    } else {
      let counts = met;
      if (mode === 'paragraph') {
        const block =
          ruby.closest('p, li, blockquote, figcaption, td, th, dt, dd, h1, h2, h3, h4, h5, h6') ||
          ruby.closest('div') ||
          root;
        counts = blocks.get(block) || new Map();
        blocks.set(block, counts);
      }
      times = counts.get(key) || 0;
      // Only the first/three/rare thresholds matter; bound counts for long pages.
      counts.set(key, Math.min(times + 1, 3));
    }
    const mark = times ? String(Math.min(times, 3)) : null;
    if (ruby.getAttribute('data-zd-met') === mark) return;
    if (mark) ruby.setAttribute('data-zd-met', mark);
    else ruby.removeAttribute('data-zd-met');
  });
}

// ----- Page notes ------------------------------------------------------------------------------------------------

// The first meaning, cut at its first comma or bracket, short enough for a note.
/** @param {Array<[string[], ZooSense[]]>} results */
function zooShortMeaning(results) {
  const senses = results[0]?.[1] || [];
  const meaning = senses.find((sense) => !isCjkDefinition(sense)) || senses[0];
  const text = String(meaning?.[0] || '')
    .replace(/\([^()]*\)/g, ' ')
    .split(/[;,.(\n]/)
    .map((part) => part.trim().replace(/\s+/g, ' '))
    .find(Boolean);
  if (!text) return '';
  const letters = Array.from(text);
  return letters.length > ZOO_NOTE_CHARS
    ? letters
        .slice(0, ZOO_NOTE_CHARS - 1)
        .join('')
        .trimEnd() + '…'
    : text;
}

// In two lines of about the same length, broken at a space: the note beside a word (割注) shows both, the note
// under it shows the break as a space.
/** @param {string} text */
function zooInTwoLines(text) {
  let best = -1;
  for (let at = text.indexOf(' '); at >= 0; at = text.indexOf(' ', at + 1)) {
    if (best < 0 || Math.abs(at - text.length / 2) < Math.abs(best - text.length / 2)) best = at;
  }
  return text.length < 6 || best < 0 ? text : text.slice(0, best) + '\n' + text.slice(best + 1);
}

/** @typedef {{element: HTMLElement, left: Text | null, leftText: string, tail: Text | null}} ZooPageNote */
/** @type {ZooPageNote[]} */
let zooPageNotes = [];
/** @type {MutationObserver | null} */
let zooPageNoteWatch = null;

/** @param {ZooPageNote} note */
function zooDropPageNote(note) {
  const { element, left, leftText, tail } = note;
  zooPageNotes = zooPageNotes.filter((other) => other !== note);
  element.remove();
  // Give the page its one text node back, as long as both halves are still where they were put.
  if (left && tail && left.data === leftText && left.nextSibling === tail) {
    // A second note further on may have split this second half again.
    const next = zooPageNotes.find((other) => other.left === tail);
    left.appendData(tail.data);
    tail.remove();
    if (next) {
      next.left = left;
      next.leftText = left.data;
    }
  }
}

function zooClearPageNotes() {
  zooPageNotes.slice().forEach(zooDropPageNote);
}

// A page that writes its own text again (a feed, a caption) writes into the first half of a text we split: the second
// half would then stand there twice. So when the first half changed or went away, the second half goes with the note.
// The nom-ruby script also shortens the first half when it puts a <ruby> behind it: that is not a rewrite, and the
// text is then its business alone.
function zooCheckPageNotes() {
  zooPageNotes.slice().forEach((note) => {
    const { element, left, leftText, tail } = note;
    if (left && left.data !== leftText && left.nextSibling !== element && leftText.startsWith(left.data)) {
      note.left = note.tail = null;
    } else if (left && tail && (left.data !== leftText || left.parentNode !== tail.parentNode)) {
      tail.remove();
      zooDropPageNote(note);
    } else if (!element.isConnected) {
      zooDropPageNote(note);
    }
  });
}

/**
 * Keeps a short meaning at the looked-up word. The page's text is never changed: the note is an empty element whose
 * words are drawn by the stylesheet, so copying, finding and the other scripts still see the page's own sentence.
 * @param {Text} node @param {number} begin @param {number} wordCount @param {boolean} toDash
 * @param {Array<[string[], ZooSense[]]>} results
 */
function zooKeepPageNote(node, begin, wordCount, toDash, results) {
  const text = zooShortMeaning(results);
  const spans = zdWordSpans(node, begin, wordCount, toDash);
  if (zooIsNotebook(zooPageWordChoice('notes'))) {
    zooKeepNotebookNote(spans, text);
    return;
  }
  const last = spans[spans.length - 1];
  const parent = last?.node.parentElement;
  if (
    !text ||
    !last ||
    !parent ||
    parent.getRootNode() !== document ||
    parent.closest('a,button,summary,nav,pre,code,svg,[role="button"],[contenteditable],[id^="zoopdog-"]')
  )
    return;
  const ruby = last.node.parentElement?.closest('ruby') || null;
  const after = ruby || last.node;
  const range = document.createRange();
  range.setStart(spans.length > 1 ? spans[0].node : last.node, spans[0].start);
  range.setEnd(last.node, last.end);
  const rects = range.getClientRects();
  const line = rects[rects.length - 1];
  const wide = Array.from(rects)
    .filter((rect) => line && Math.abs(rect.bottom - line.bottom) < rect.height / 2)
    .reduce((left, rect) => Math.min(left, rect.left), line ? line.left : 0);

  const known = zooPageNotes.find(
    (note) =>
      (note.left === last.node && note.leftText.length === last.end) || (ruby && ruby.nextSibling === note.element)
  );
  if (known) return;
  const element = document.createElement('zd-note');
  element.setAttribute('data-zd-note', zooInTwoLines(text));
  element.setAttribute('aria-hidden', 'true');
  element.title = text + ' (tap to remove)';
  element.style.setProperty('--zd-word', Math.round(line ? line.right - wide : 0) + 'px');
  /** @type {ZooPageNote} */
  const note = { element, left: null, leftText: '', tail: null };
  if (after instanceof Text && last.end < after.length) {
    note.tail = after.splitText(last.end);
    note.left = after;
    note.leftText = after.data;
  }
  after.parentNode?.insertBefore(element, after.nextSibling);
  zooPageNotes.push(note);
  // Capture phase and stopped here: a tap on a note takes it away and looks nothing up.
  ['pointerup', 'touchend', 'click'].forEach((type) =>
    element.addEventListener(
      type,
      (event) => {
        event.stopPropagation();
        event.preventDefault();
        if (type === 'click') zooDropPageNote(note);
      },
      true
    )
  );
  if (!zooPageNoteWatch) {
    zooPageNoteWatch = new MutationObserver(zooCheckPageNotes);
    zooPageNoteWatch.observe(document.documentElement, { childList: true, characterData: true, subtree: true });
  }
}

// Keeps only words the reader chose, by a tap or a click, never every word the mouse passes. The answer of a lookup may
// come later than the tap, so either side may be first.
/** @typedef {{node: Text, begin: number, wordCount: number, toDash: boolean, results: Array<[string[], ZooSense[]]>}} ZooShownLookup */
function zooCreateNoteKeeper() {
  /** @type {ZooShownLookup | null} */
  let current = null;
  let asked = false;
  function keep() {
    if (!current || !asked || zooPageWordChoice('notes') === 'off') return;
    asked = false;
    zooKeepPageNote(current.node, current.begin, current.wordCount, current.toDash, current.results);
  }
  return {
    /** The word on show now, null when none is. @param {ZooShownLookup | null} lookup */
    shown(lookup) {
      current = lookup;
      keep();
    },
    /** @param {() => boolean | undefined} lookUp the lookup a tap or click starts @param {boolean} [excluded] */
    choose(lookUp, excluded = false) {
      asked = !excluded;
      const handled = lookUp();
      keep();
      return handled;
    },
    forget() {
      asked = false;
    },
  };
}

// ----- the settings ----------------------------------------------------------------------------------------------

/** @type {Map<string, {id: string, bind: (select: HTMLSelectElement) => void}>} */
const zooPageWordChoices = new Map();
/** @type {HTMLElement | null} */
let zooPageWordMarker = null;
/** @type {MutationObserver | null} */
let zooReadingWatch = null;
let zooReadingTimer = 0;

/** The choices in force, by name; empty until zooStartPageWords ran. @type {Record<string, string>} */
const zooPageWordNow = {};
/** @param {string} name */
function zooPageWordChoice(name) {
  return zooPageWordNow[name];
}

// Readings arrive after the page does and with every line a feed adds; the count is made again shortly after.
function zooWatchReadings() {
  const wanted = zooPageWordChoice('readings') !== 'always';
  if (wanted && !zooReadingWatch) {
    const count = () => {
      zooReadingTimer = 0;
      if (zooReadingWatch) zooMarkMetReadings(document);
    };
    zooReadingWatch = new MutationObserver(() => {
      if (!zooReadingTimer) zooReadingTimer = window.setTimeout(count, 200);
    });
    zooReadingWatch.observe(document.documentElement, {
      childList: true,
      characterData: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['title', 'hidden', 'aria-hidden'],
    });
    zooMarkMetReadings(document);
  } else if (wanted) {
    // Switching density modes needs immediate recount even without a mutation.
    zooMarkMetReadings(document);
  } else if (zooReadingWatch) {
    zooReadingWatch.disconnect();
    zooReadingWatch = null;
    clearTimeout(zooReadingTimer);
    zooReadingTimer = 0;
    document.querySelectorAll(ZOO_RUBY).forEach((ruby) => ruby.removeAttribute('data-zd-met'));
  }
}

// One hidden marker on <html> carries the choices for the stylesheet; the page's own elements get none, and a page
// where every choice is "as before" does not even get the marker.
function zooStartPageWords() {
  if (zooPageWordMarker) return;
  const marker = document.createElement('span');
  marker.id = 'zoopdog-userscript-page-words';
  marker.hidden = true;
  zooPageWordMarker = marker;
  zooPageWordSettings.forEach(({ id, name, options }) => {
    zooPageWordChoices.set(
      name,
      zooMobilePreference(id, options[0].id, options, (value) => {
        zooPageWordNow[name] = value;
        marker.setAttribute('data-zd-' + name, value);
        if (value !== options[0].id && !marker.isConnected) document.documentElement.appendChild(marker);
        if (name === 'readings') zooWatchReadings();
        if (name === 'notes') {
          if (value === 'off' || zooIsNotebook(value)) zooClearPageNotes();
          zooSetNotebookMode(value);
        }
        if (name === 'tones') zooWatchTones(value === 'on');
        if (name === 'sentence' && value === 'off') zooHideSentence();
      })
    );
  });
}

/** @param {HTMLElement} appearance the Appearance panel of the result popup */
function zooBindPageWords(appearance) {
  zooPageWordSettings.forEach(({ name, label }) => {
    const wrapper = document.createElement('label');
    wrapper.className = 'zd-popup-look zd-page-words-choice';
    wrapper.textContent = label;
    const select = document.createElement('select');
    wrapper.appendChild(select);
    appearance.appendChild(wrapper);
    zooPageWordChoices.get(name)?.bind(select);
  });
}
