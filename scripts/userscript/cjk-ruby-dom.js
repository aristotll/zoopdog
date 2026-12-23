// A fragment of cjk-ruby.runtime.js.
// scripts/build-cjk-ruby-userscript.js inlines it where it used to sit, inside the one IIFE of
// cjk-ruby.runtime.js, so it shares that scope; nothing is exported.
// Holds: building the <ruby>/<rt> for a word (makeRt, buildRuby, wrapWords), whether a text node is
// Japanese, and the record of what was built from a framework-owned text node (built, dropStale, dropTaken)
// with the freeze of text a page rewrites again and again (isFrozen).
// Relies on shared-IIFE names declared elsewhere: doc, KANA, newNodes, poll (cjk-ruby.runtime.js),
// waitForLabel (cjk-ruby-label-store.js) and the rewrite guard (zd-userscript-common.js).

// ----- DOM -----------------------------------------------------------------------------------

/** @param {Text} node */
function inJapaneseContext(node) {
  // Kanji alone are also Chinese: annotate them only where the page says it is Japanese,
  // or the very text node already carries kana.
  if (KANA.test(node.nodeValue || '')) return true;
  var parent = node.parentElement;
  var holder = /** @type {HTMLElement | null} */ (parent && parent.closest ? parent.closest('[lang]') : null);
  var lang = (holder ? holder.lang : doc.documentElement.lang) || '';
  return /^ja\b/i.test(lang);
}

/** @param {CjkLabelKind} kind @param {string} phrase @param {string} cls @param {string} [tag] */
function makeRt(kind, phrase, cls, tag) {
  var rt = doc.createElement(tag || 'rt');
  rt.classList.add('zd-cjk-rt', cls);
  waitForLabel(kind, phrase, rt);
  return rt;
}

// katakana word:  <ruby>カナ<rt>Kana</rt></ruby>
// kanji (other):  <ruby>漢字<rt>jyutping</rt></ruby>
// kanji (ja):     <ruby><ruby>漢字<rt>カンジ</rt></ruby><rt>jyutping, under</rt></ruby>
/** @param {string} text @param {CjkLabelKind[]} kinds */
function buildRuby(text, kinds) {
  var ruby = doc.createElement('ruby');
  ruby.classList.add('zd-cjk-ruby');
  zdWordsAdded++;
  if (kinds.length === 1) {
    ruby.appendChild(doc.createTextNode(text));
    ruby.appendChild(makeRt(kinds[0], text, kinds[0] === 'english' ? 'zd-cjk-en' : 'zd-cjk-jp'));
    return ruby;
  }
  // Katakana reading above the word, Jyutping under it (nested rubies).
  ruby.classList.add('zd-cjk-stacked');
  var inner = doc.createElement('ruby');
  inner.classList.add('zd-cjk-inner');
  inner.appendChild(doc.createTextNode(text));
  inner.appendChild(makeRt('reading', text, 'zd-cjk-kana'));
  ruby.appendChild(inner);
  var jyutping = makeRt('jyutping', text, 'zd-cjk-jp');
  jyutping.classList.add('zd-cjk-under');
  ruby.appendChild(jyutping);
  return ruby;
}

// What we built from a text node a page framework owns (YouTube's live badge, Lit/Polymer bindings):
// the framework's node stays in place holding only the head, and the framework writes the
// whole text back into it on every render. Without this record each render wrapped the same text
// once more (the badge grew 直播直播直播...). node -> { left: value we left, full: its text before,
// made: nodes we added, the last of them the empty marker (zdTakenAway) }.
/** @type {WeakMap<Text, {left: string, full: string, made: ChildNode[]}>} */
var built = new WeakMap();

// A framework that rewrites the same text again and again (a chat page re-rendering a message
// while a switcher script rewrites its text) made each pass wrap, drop and wrap again: the text
// blinked. After MAX_REWRAPS drops of one text node in quick succession (each within
// REWRAP_WINDOW_MS of the previous) it is left as the page wants it. Two things do not freeze it
// (review 2026-11-25, finding 1): text that only grew (a streamed answer appends tokens to its text
// node; chatgpt.com writes the node's value once per token) is not a rewrite, and a frozen node is
// looked at once more after it has been quiet for REWRAP_WINDOW_MS, so a finished answer is
// annotated. A node frozen again after that second chance stays as the page wants it. The count is
// per text node, so new text added beside a frozen node is still annotated.
var MAX_REWRAPS = 3;
var REWRAP_WINDOW_MS = 2000;
var rewriteGuard = zdCreateRewriteGuard({
  max: MAX_REWRAPS,
  windowMs: REWRAP_WINDOW_MS,
  recheck: function (node) {
    newNodes.push(node);
    poll.wake();
  },
});

/** @param {ChildNode[]} made */
function removeMade(made) {
  made.forEach(function (n) {
    if (n.parentNode) n.parentNode.removeChild(n);
  });
}

/** @param {Text} node */
function dropStale(node) {
  var rec = built.get(node);
  if (!rec || node.nodeValue === rec.left) return;
  built.delete(node);
  removeMade(rec.made);
  var value = node.nodeValue || '';
  if (value.length > rec.full.length && value.indexOf(rec.full) === 0) return; // it grew
  rewriteGuard.note(node);
}

// The page took its own text node away (React does, with conditional text): what was added behind it would
// stay on screen as a ghost. The node gets its whole text back, since the page may put it in again.
/** @param {Text} node */
function dropTaken(node) {
  var rec = built.get(node);
  if (!rec || !zdTakenAway(node, rec.made[rec.made.length - 1])) return;
  built.delete(node);
  if (zdTranslatorReplaced(rec.made[0])) return;
  removeMade(rec.made);
  if (node.nodeValue === rec.left) node.nodeValue = rec.full;
  if (node.isConnected) newNodes.push(node);
}

// Annotates every word of a text node in one insertion: the node keeps the text before the first word, and one
// fragment carries each ruby and the text after it. Word by word, every observer on the page got six records
// per word and a long text was copied once for each of its words.
/** @param {Text} node @param {{index: number, text: string, kinds: CjkLabelKind[]}[]} matches in order, not empty */
function wrapWords(node, matches) {
  var full = node.nodeValue || '';
  var fragment = doc.createDocumentFragment();
  matches.forEach(function (match, i) {
    fragment.appendChild(buildRuby(match.text, match.kinds));
    // A ruby is one unbreakable box in WebKit; a line made of many of them must still be able to
    // wrap after each (a zero-width break opportunity), or it runs past the container edge.
    fragment.appendChild(doc.createElement('wbr'));
    var next = matches[i + 1];
    var rest = full.substring(match.index + match.text.length, next ? next.index : full.length);
    if (rest) fragment.appendChild(doc.createTextNode(rest));
  });
  fragment.appendChild(doc.createTextNode('')); // the marker
  var made = /** @type {ChildNode[]} */ (Array.prototype.slice.call(fragment.childNodes));
  var left = full.substring(0, matches[0].index);
  node.nodeValue = left;
  /** @type {Node} */ (node.parentNode).insertBefore(fragment, node.nextSibling);
  built.set(node, { left: left, full: full, made: made });
}
