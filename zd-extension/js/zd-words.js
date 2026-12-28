// Shared Vietnamese word primitives.
//
// Defined here once and consumed by the extension content script, the website popup demo, and
// the generated popup-dictionary userscript. Plain top-level declarations with no module
// system, matching zd-pron-*.js: loaded as a classic script they become globals, and inlined
// into the userscript IIFE they stay scoped to it.
//
// Edit this file, never a consumer's copy. test/scripts-structure.test.js fails if any
// consumer redefines one of these names.

// Deliberately not global (`/g`): these are used with .test() on single characters, and a
// global regex carries lastIndex between calls, which makes every other test fail.
// The U+0300-U+036F range covers decomposed input: when a page writes "vùng" as
// "v" + "u" + U+0300 + "ng", a combining mark that is not a word char ends the walk in
// getWordAndContext mid-syllable and the lookup sees "vu".
const ZD_WORD_CHAR_RE =
  /[-ÐA-Za-zÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚĂĐĨŨƠƯàáâãèéêìíòóôõùúăđĩũơưẠẢẤẦẨẪẬẮẰẲẴẶẸẺẼỀẾỂỄỆỈỊỌỎỐỒỔỖỘỚỜỞỠỢỤỦỨỪỬỮỰỲỴÝỶỸạảấầẩẫậắằẳẵặẹẻẽềếểễệỉịọỏốồổỗộớờởỡợụúủứừửữựỳýỵỷỹ\u0300-\u036f]/u;

/**
 * What a lookup starts from: the word, the clause from its start, and the word's offset in its text.
 * @typedef {{word: string, context: string, begin: number}} ZdLookupStart
 */
/**
 * A pointer position: client coordinates, and page coordinates where the caller has them.
 * @typedef {{x: number, y: number, pageX?: number, pageY?: number}} ZdPoint
 */
/** @typedef {{left: number, right: number, top: number, bottom: number}} ZdRect */
/** Where the caret APIs put the point; `atPoint` when the text node was found by containment. @typedef {{node: Text, offset: number, atPoint?: boolean}} ZdCaret */
/** The two computed values the boundary climb reads. @typedef {{display: string, flexDirection: string}} ZdBoundaryStyle */
/**
 * One scan job's boundary cache (zdCreateBoundaryCache).
 * @typedef {{style: Map<Element, ZdBoundaryStyle | null>, boundary: Map<Element, Node | null>, pendingRoots: Node[] | null}} ZdBoundaryCache
 */

/** @param {string | undefined} ch */
function zdIsWordChar(ch) {
  return !!ch && ZD_WORD_CHAR_RE.test(ch);
}

// Whether the character at `index` of `text` belongs to a word there. A dash does only between two letters ("Mỹ-Việt"):
// at the edge of a word ("-bạn đi đâu"), alone or doubled it is punctuation.
/** @param {string} text @param {number} index */
function zdIsWordAt(text, index) {
  if (text[index] !== '-') {
    return zdIsWordChar(text[index]);
  }
  return [text[index - 1], text[index + 1]].every((ch) => ch !== '-' && zdIsWordChar(ch));
}

// How far out of the container the caret named the search may widen. Four
// levels is enough to climb from a click-target overlay to the card that
// holds both it and the text underneath, and short enough that a point over
// genuinely empty space finds nothing rather than some distant word.
const ZD_TEXT_SEARCH_MAX_LEVELS = 4;

// The text node whose own rect contains (x, y), or null -- what
// elementFromPoint answers for elements, answered here for text.
//
// Strictly containing, never merely nearest: a point in the gap between two
// words belongs to neither, and answering "the closest one" there made the
// popup show for a word the pointer was not on, then hide again on the next
// move, which reads as a flicker.
//
// Subtrees whose own box misses the point are skipped, so this costs a walk
// down one branch rather than over the whole container.
/** @param {Node | null} root @param {number} x @param {number} y @returns {Text | null} */
function zdTextNodeAtPoint(root, x, y) {
  if (!root || typeof document === 'undefined' || !document.createRange) {
    return null;
  }
  /** @type {Text | null} */
  let found = null;

  /** @param {Node} node */
  function visit(node) {
    if (found) {
      return;
    }
    if (node.nodeType === 3) {
      const text = /** @type {Text} */ (node);
      if (!text.data || !text.data.trim()) {
        return;
      }
      const range = document.createRange();
      range.selectNodeContents(text);
      const rects = range.getClientRects();
      for (let i = 0; i < rects.length; i++) {
        const rect = rects[i];
        if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
          found = text;
          return;
        }
      }
      return;
    }
    const element = /** @type {Element} */ (node);
    if (node.nodeType === 1 && typeof element.getBoundingClientRect === 'function') {
      const box = element.getBoundingClientRect();
      if (box.width && box.height && (x < box.left || x > box.right || y < box.top || y > box.bottom)) {
        return;
      }
    }
    // A caption or translation overlay widget (Eudict, Immersive Translate) renders its actual
    // text inside its own open shadow root to keep the host page's CSS out -- real, painted
    // content that childNodes never includes, so a plain tree walk finds nothing there at all.
    if (element.shadowRoot) {
      visit(element.shadowRoot);
      if (found) {
        return;
      }
    }
    const children = node.childNodes;
    if (!children) {
      return;
    }
    for (let i = 0; i < children.length && !found; i++) {
      visit(children[i]);
    }
  }

  visit(root);
  return found;
}

// The caret APIs below are meant to resolve to a text node, but over certain
// compact or CSS-quirky layouts -- a heading packed tight inside a link, an
// ellipsis-truncated breadcrumb, a word this very script wrapped in <ruby> --
// Chromium's hit-testing gives up and hands back an *element* boundary
// instead (a documented engine limitation, not something either side did
// wrong): "the caret would go here, among this container's children" rather
// than a precise text offset.
//
// The element it names is not always one the text even lives in. A search
// result card puts a link-shaped click target over the whole row, so both
// this API and elementFromPoint answer with that overlay while the word the
// pointer is on sits in a sibling subtree underneath -- searching the
// overlay finds the card's title, or nothing, never the line being hovered.
// So the search widens outward from the named element until it reaches an
// ancestor that holds the text actually under the pointer.
/** @param {Node | null} container @param {number} x @param {number} y @returns {Text | null} */
function zdRecoverTextNode(container, x, y) {
  let node = container;
  for (let level = 0; node && level <= ZD_TEXT_SEARCH_MAX_LEVELS; level++) {
    const found = zdTextNodeAtPoint(node, x, y);
    if (found) {
      return found;
    }
    node = node.parentElement;
  }
  return zdRecoverTextNodeFromWholePage(x, y);
}

// The climb above assumes the overlay and the real text share a close-enough ancestor -- true
// for a search result's click-target row, false for a video-caption translation widget (Eudict,
// Immersive Translate, Dualsub) that injects its own empty overlay element as an unrelated
// sibling subtree, positioned on top of the player rather than wrapping it. Climbing that
// overlay's own ancestors never reaches the caption text, because it was never inside them.
// document.body is a shared ancestor of everything on the page, so searching from there finds
// the real text regardless of which subtree the overlay lives in; zdTextNodeAtPoint's own
// bounding-box pruning (skip a subtree whose box excludes the point) keeps this a bounded walk
// of the handful of elements actually painted at that pixel, not the whole DOM.
/** @param {number} x @param {number} y */
function zdRecoverTextNodeFromWholePage(x, y) {
  if (typeof document === 'undefined' || !document.body) {
    return null;
  }
  return zdTextNodeAtPoint(document.body, x, y);
}

// Global isFinite, not Number.isFinite: some pages (115.com) delete the ES2015 statics of
// Number from their own realm, which is the one a userscript runs in.
/** @param {unknown} value @returns {value is number} */
function zdIsFiniteNumber(value) {
  return typeof value === 'number' && isFinite(value);
}

// Point resolution differs per engine and per caller. The extension passes client coordinates
// only; the website page also has page coordinates, and there are documents where the client
// pair resolves to nothing while the page pair resolves correctly. Trying the page pair second
// gives every consumer the fallback that previously existed on the website alone.
/** @param {ZdPoint} mouse @returns {ZdCaret | null} */
function zdCaretFromPoint(mouse) {
  /** @type {[number, number][]} */
  const points = [[mouse.x, mouse.y]];
  if (
    zdIsFiniteNumber(mouse.pageX) &&
    zdIsFiniteNumber(mouse.pageY) &&
    (mouse.pageX !== mouse.x || mouse.pageY !== mouse.y)
  ) {
    points.push([mouse.pageX, mouse.pageY]);
  }

  for (const [x, y] of points) {
    if (document.caretPositionFromPoint) {
      // Firefox
      const position = document.caretPositionFromPoint(x, y);
      if (position) {
        if (position.offsetNode && position.offsetNode.nodeType === 3) {
          return { node: /** @type {Text} */ (position.offsetNode), offset: position.offset };
        }
        const near = zdRecoverTextNode(position.offsetNode, x, y);
        if (near) {
          return { node: near, offset: 0, atPoint: true };
        }
      }
    } else if (document.caretRangeFromPoint) {
      // Chrome
      const range = document.caretRangeFromPoint(x, y);
      if (range) {
        if (range.startContainer && range.startContainer.nodeType === 3) {
          return { node: /** @type {Text} */ (range.startContainer), offset: range.startOffset };
        }
        const near = zdRecoverTextNode(range.startContainer, x, y);
        if (near) {
          return { node: near, offset: 0, atPoint: true };
        }
      }
    } else {
      return null;
    }
  }
  return null;
}

// A Nom-annotated page (the book-translator reader, Zoopdog's own nom-ruby userscript) wraps
// each word in its own <ruby>, with the Chu Nom reading tucked into a sibling <rt>. That makes
// the sentence, in DOM terms, a chain of short text nodes rather than one long one, so a
// compound dictionary entry whose words straddle two <ruby> tags (e.g. "câu" and "nói" each in
// their own tag) can never be read by scanning a single node's `data`. The helpers below let
// both the context lookup and the highlighter continue past a node's end into whatever comes
// next in reading order, while treating <rt> subtrees as invisible -- a reading gloss is not
// part of the word stream.
const ZD_CONTEXT_MAX_CHARS = 400;
const ZD_CONTEXT_MAX_NODES = 60;

/** @param {Node} node */
function zdIsRt(node) {
  return node.nodeType === 1 && /** @type {Element} */ (node).tagName === 'RT';
}

/** @param {Node} node @param {Node | null} boundary @returns {Node | null} */
function zdNextNode(node, boundary) {
  if (node.firstChild) {
    /** @type {Node | null} */
    let child = node.firstChild;
    while (child && zdIsRt(child)) {
      child = child.nextSibling;
    }
    if (child) {
      return child;
    }
  }
  /** @type {Node | null} */
  let cur = node;
  while (cur && cur !== boundary) {
    /** @type {Node | null} */
    let sib = cur.nextSibling;
    while (sib && zdIsRt(sib)) {
      sib = sib.nextSibling;
    }
    if (sib) {
      return sib;
    }
    cur = cur.parentNode;
  }
  return null;
}

// The next Text node after `node` in document order, bounded by `boundary` (never ascended
// past) and blind to <rt> subtrees.
/** @param {Node} node @param {Node | null} boundary @returns {Text | null} */
function zdNextTextNode(node, boundary) {
  let cur = zdNextNode(node, boundary);
  // An empty text node (frameworks such as Angular leave them behind bindings) carries no
  // characters, so it is skipped rather than mistaken for the end of the word run.
  while (cur && (cur.nodeType !== 3 || /** @type {Text} */ (cur).data.length === 0)) {
    cur = zdNextNode(cur, boundary);
  }
  return /** @type {Text | null} */ (cur);
}

// Computed `display` values that keep an element's content in the surrounding inline flow --
// climbing through these (and no further) is what lets the walk leave one <ruby> and arrive at
// the next one still inside the same line, without being willing to walk into a wrapper that
// could mean "different paragraph". `ruby` itself is in this list: it is an inline-level box,
// but is neither literally "inline" nor "inline-block", so a narrower check would stop the walk
// at the very first <ruby>, one level up from the click.
const ZD_INLINE_DISPLAY_VALUES = new Set([
  'inline',
  'inline-block',
  'inline-flex',
  'inline-grid',
  'inline-table',
  'contents',
  'ruby',
  'ruby-base',
  'ruby-text',
  'ruby-base-container',
  'ruby-text-container',
]);

// How far a context walk may widen looking for a boundary ancestor -- deep enough to clear a
// <ruby> sitting inside a couple of wrapper spans, shallow enough that a point in genuinely
// unstructured markup falls back to `document.body` quickly.
const ZD_CONTAINER_SEARCH_MAX_LEVELS = 8;

// A video-caption overlay (Eudict) lays a line out as a flex row whose every item is a
// `display: block` wrapper around one word. Each wrapper is a flex item, not a paragraph: the
// row is the line. Returns that row when `el` is an item of a row-direction flex container, so
// the walk can read on into the next word's wrapper; a column container stacks its items as
// separate lines and keeps `el` as the boundary.
/** @param {Element} el @param {ZdBoundaryCache | undefined} cache @returns {Element | null} */
function zdFlexRowContainer(el, cache) {
  const parent = el.parentElement;
  if (!parent || typeof getComputedStyle !== 'function') {
    return null;
  }
  const style = zdBoundaryStyle(parent, cache);
  const isFlex = style && (style.display === 'flex' || style.display === 'inline-flex');
  const direction = (style && style.flexDirection) || 'row';
  return isFlex && direction.indexOf('row') === 0 ? parent : null;
}

// The two computed values the boundary climb needs, read once per element when a `cache` is given.
// Reading computed style forces a style recalculation if the page changed since the last read, and a
// scan that inserts <ruby> between reads changes it constantly (measured on vi.wikipedia "Việt Nam":
// 2.3 s of a 12.4 s scan, 2816 recalculations against 327 without the script).
/** @param {Element} el @param {ZdBoundaryCache} [cache] @returns {ZdBoundaryStyle | null} */
function zdBoundaryStyle(el, cache) {
  if (!cache) {
    return typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
  }
  let entry = cache.style.get(el);
  if (entry === undefined && cache.pendingRoots) {
    // The first real need: read the whole subtree now, in one go (see zdPrefillBoundaryCache).
    const roots = cache.pendingRoots;
    cache.pendingRoots = null;
    roots.forEach((root) => zdPrefillBoundaryCache(cache, root));
    entry = cache.style.get(el);
  }
  if (entry === undefined) {
    const style = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
    entry = style ? { display: style.display, flexDirection: style.flexDirection } : null;
    cache.style.set(el, entry);
  }
  return entry;
}

// A cache lives as long as one scan job: `style` holds the values above per element, `boundary` the
// finished answer per starting element. `roots` (optional) are prefilled at the first style read, not
// before: most text never needs a boundary at all (the matcher only asks when a word can continue).
/** @param {Node[]} [roots] @returns {ZdBoundaryCache} */
function zdCreateBoundaryCache(roots) {
  return { style: new Map(), boundary: new Map(), pendingRoots: roots && roots.length ? roots : null };
}

// Reads every element under `root` (and `root`) in one go, while the page is still unchanged, so the
// scan that follows finds all of them cached and never forces a recalculation of its own: 55k elements
// took 55 ms in one pass, against about 3 s of recalculations read one at a time between insertions.
/** @param {ZdBoundaryCache} cache @param {Node} root */
function zdPrefillBoundaryCache(cache, root) {
  const element = /** @type {Element} */ (root);
  if (!cache || !root || root.nodeType !== 1 || typeof element.querySelectorAll !== 'function') {
    return;
  }
  zdBoundaryStyle(element, cache);
  const elements = element.querySelectorAll('*');
  for (let i = 0; i < elements.length; i++) {
    zdBoundaryStyle(elements[i], cache);
  }
}

// The nearest ancestor of `node` whose own box breaks the inline flow (typically the paragraph
// or line the word sits in), so a forward context walk stops at the end of that text instead of
// wandering into whatever comes after it just because the last visible character happened to be
// a word character or a space.
//
// `cache` (zdCreateBoundaryCache) is optional: a scan passes one so a paragraph's text nodes share one
// climb and no style is read twice; callers that omit it, such as the popup, read fresh every time.
/** @param {Node} node @param {ZdBoundaryCache} [cache] @returns {Node | null} */
function zdContainerBoundary(node, cache) {
  const start = node.nodeType === 1 ? /** @type {Element} */ (node) : node.parentElement;
  if (cache && start && cache.boundary.has(start)) {
    return /** @type {Node | null} */ (cache.boundary.get(start));
  }
  const boundary = zdContainerBoundaryUncached(start, cache);
  if (cache && start) {
    cache.boundary.set(start, boundary);
  }
  return boundary;
}

/** @param {Element | null} start @param {ZdBoundaryCache} [cache] @returns {Node | null} */
function zdContainerBoundaryUncached(start, cache) {
  let el = start;
  let level = 0;
  while (el && el.parentElement && level < ZD_CONTAINER_SEARCH_MAX_LEVELS) {
    const style = zdBoundaryStyle(el, cache);
    const display = style && style.display;
    if (!display || !ZD_INLINE_DISPLAY_VALUES.has(display)) {
      return zdFlexRowContainer(el, cache) || el;
    }
    el = el.parentElement;
    level++;
  }
  return el || (typeof document !== 'undefined' ? document.body : null);
}

// The next Text node of the same line of text: null where reaching it means entering a box that
// breaks the inline flow (a translation on its own line under a term), which zdContainerBoundary
// alone does not see, as that box sits inside the boundary. A flex-row item is still the same line.
/** @param {Text} node @param {Node | null} boundary @returns {Text | null} */
function zdNextRunTextNode(node, boundary) {
  const next = zdNextTextNode(node, boundary);
  for (let el = next && next.parentElement; el && el !== boundary; el = el.parentElement) {
    const style = zdBoundaryStyle(el);
    const display = style && style.display;
    if (display && display !== 'none' && !ZD_INLINE_DISPLAY_VALUES.has(display) && !zdFlexRowContainer(el, undefined)) {
      return null;
    }
  }
  return next;
}

// A connecting text node between two <ruby>/<span> word wrappers is often just whitespace, and
// on server-rendered markup that whitespace is whatever indentation the template happened to
// leave between tags -- a newline, a run of spaces -- not always the single literal " " a
// hand-written sentence would have. Treated strictly, that stops the walk on page-formatting
// whitespace as if it were real punctuation.
const ZD_INTER_WORD_SPACE_RE = /\s/;

// Continues the word/space run that ends exactly at the end of `fromNode`'s data into whatever
// text nodes follow in reading order, stopping at the first real non-word, non-space character
// (or the container boundary, or the safety caps above).
/** @param {Text} fromNode */
function zdGatherFollowingContext(fromNode) {
  const boundary = zdContainerBoundary(fromNode);
  let text = '';
  let node = zdNextRunTextNode(fromNode, boundary);
  let guardNodes = 0;

  while (node && text.length < ZD_CONTEXT_MAX_CHARS && guardNodes < ZD_CONTEXT_MAX_NODES) {
    guardNodes++;
    const data = node.data;
    let i = 0;
    while (i < data.length && (zdIsWordAt(data, i) || ZD_INTER_WORD_SPACE_RE.test(data[i]))) {
      ++i;
    }
    if (i === 0) {
      break;
    }
    text += data.substring(0, i);
    if (i < data.length) {
      break;
    }
    node = zdNextRunTextNode(node, boundary);
  }

  return text;
}

// The text a highlight of `howManyWords` words from offset `begin` of text node `node` covers, as
// `{node, start, end}` spans, one per text node, in reading order; empty when there is nothing to
// paint. Counting stops at punctuation. A match can straddle more than one <ruby>-wrapped word, so
// once a node runs out the walk carries on into the next text node inside the same container
// (zdContainerBoundary), the node boundary standing in for the space between words. Both
// highlighters (zd-extension/js/highlighter.js, scripts/userscript/popup-highlighter.js) turn these
// spans into Ranges.
//
// `toDash` ends the text at its first dash: the match was "Hà Nội" out of "Hà Nội-Huế" (zdDashFallback).
/** @param {Text} node @param {number} begin @param {number} howManyWords @param {boolean} [toDash] */
function zdWordSpans(node, begin, howManyWords, toDash) {
  const boundary = zdContainerBoundary(node);
  /** @type {{node: Text, start: number, end: number}[]} */
  const spans = [];
  let words = 0;
  let prevChar = '';
  let curNode = node;
  let curBegin = begin;
  while (curNode && words < howManyWords) {
    const data = curNode.data;
    let i;
    for (i = curBegin; i < data.length; i++) {
      if (/\s/.test(data[i])) {
        if (prevChar && zdIsWordChar(prevChar)) {
          words++;
        }
      } else if (!zdIsWordAt(data, i) || (toDash && data[i] === '-')) {
        break;
      }
      if (words === howManyWords) {
        break;
      }
      prevChar = data[i];
    }
    if (i === curBegin) {
      break;
    }
    const start = /\s/.test(data[curBegin]) ? curBegin + 1 : curBegin;
    if (start < i) {
      spans.push({ node: curNode, start: start, end: i });
    }
    if (words >= howManyWords || i < data.length) {
      break;
    }
    const nextNode = zdNextRunTextNode(curNode, boundary);
    if (!nextNode) {
      break;
    }
    if (prevChar && zdIsWordChar(prevChar)) {
      words++;
      prevChar = '';
      if (words === howManyWords) {
        break;
      }
    }
    curNode = nextNode;
    curBegin = 0;
  }
  return spans;
}

// Where the word at `offset` of `text` begins and ends, and where its clause ends: letters and spaces, nothing else. Any
// whitespace counts as the space between words (a no-break space, a newline), the same rule zdGatherFollowingContext applies
// to the nodes after this one.
/** @param {string} text @param {number} offset */
function zdWordBounds(text, offset) {
  let begin = offset;
  while (begin > 0 && zdIsWordAt(text, begin - 1) && zdIsWordAt(text, offset)) {
    --begin;
  }
  let end = offset;
  while (zdIsWordAt(text, end)) {
    ++end;
  }
  let contextEnd = end;
  while (contextEnd < text.length && (zdIsWordAt(text, contextEnd) || ZD_INTER_WORD_SPACE_RE.test(text[contextEnd]))) {
    ++contextEnd;
  }
  return { begin, end, contextEnd };
}

// The part of a hyphenated word `offset` lies in, as a lookup of its own ("Huế" of "Hà Nội-Huế"); null in the first part and in
// a word without a dash. `context` is the clause from `begin` on, as the whole word's lookup has it.
/** @param {string} text @param {number} begin @param {number} offset @param {string} context @returns {ZdLookupStart | null} */
function zdDashPart(text, begin, offset, context) {
  const dash = text.lastIndexOf('-', offset - 1);
  if (dash < begin) {
    return null;
  }
  const rest = context.substring(dash + 1 - begin);
  return {
    word: rest.split(/[-\s]/)[0].normalize('NFC'),
    context: rest.trim().normalize('NFC'),
    begin: dash + 1,
  };
}

// What to look up next when `key`, the best entry found for `origin` (none: ''), does not reach over the dash in its clause;
// null when the search is over. A hyphenated entry ("Mỹ-Việt") wins by being found first. Without one the parts are words of their
// own: the part under the pointer, or the clause up to the dash ("Hà Nội" of "Hà Nội-Huế", found from "Hà").
/**
 * @template {ZdLookupStart & {part?: ZdLookupStart | null}} T
 * @param {T} origin @param {string | null | undefined} key @returns {T | null}
 */
function zdDashFallback(origin, key) {
  const dash = origin.context.indexOf('-');
  if (dash < 0 || String(key || '').indexOf('-') >= 0) {
    return null;
  }
  if (origin.part) {
    return Object.assign({}, origin, origin.part, { part: null });
  }
  return Object.assign({}, origin, { word: origin.word.split('-')[0], context: origin.context.substring(0, dash) });
}

/**
 * Looks `origin` up with `find(context, answer)`, and its parts when the whole has no entry (zdDashFallback); `done` gets the
 * entry, or null, and where it was found.
 * @template {ZdLookupStart & {part?: ZdLookupStart | null}} T
 * @param {T} origin @param {(context: string, answer: (found: any) => void) => void} find
 * @param {(found: any, origin: T) => void} done
 */
function zdLookupOrigin(origin, find, done) {
  find(origin.context, (found) => {
    const next = zdDashFallback(origin, found && found.key);
    if (next) zdLookupOrigin(next, find, done);
    else done(found, origin);
  });
}

// adapted from https://stackoverflow.com/a/30606508
/** @param {ZdPoint} mouse */
function getWordAndContext(mouse) {
  const caret = zdCaretFromPoint(mouse);
  if (!caret) {
    return false;
  }

  const textNode = caret.node;
  const offset = caret.offset;
  if (!textNode || textNode.nodeType !== 3) {
    return false;
  }

  const data = textNode.data;
  if (data === undefined || offset >= data.length || ZD_INTER_WORD_SPACE_RE.test(data[offset])) {
    return false;
  }

  const { begin, end, contextEnd } = zdWordBounds(data, offset);

  // The run above stopped because it ran off the end of this node's own data, not because it
  // hit real punctuation -- keep going into whatever text (skipping <rt> readings) follows in
  // the page, so a compound entry split across sibling <ruby> tags is still visible as one
  // context string.
  let context = data.substring(begin, contextEnd);
  if (contextEnd === data.length) {
    context += zdGatherFollowingContext(textNode);
  }

  // Dictionary keys are precomposed, so decomposed page text has to be folded before any
  // consumer looks it up. `begin` stays an offset into the untouched node data, which is what
  // the highlighter measures against.
  return {
    word: data.substring(begin, end).trim().normalize('NFC'),
    context: context.trim().normalize('NFC'),
    node: textNode,
    begin: begin,
    // Set when the pointer is behind a dash of the word (zdDashFallback).
    part: zdDashPart(data, begin, offset, context),
    // True when this node was found by testing which text the point falls
    // inside, rather than taken from the caret API. A caller that would
    // otherwise cross-check the result against elementFromPoint can skip
    // that: containment is what produced this node in the first place, and
    // the element at the point may well be an overlay the text is not in.
    atPoint: caret.atPoint === true,
  };
}

/** @param {string} context @param {number} howManyWords */
function generateCandidates(context, howManyWords) {
  const split = String(context || '').split(/\s+/);
  /** @type {string[]} */
  const candidates = [];
  for (let i = 0; i < howManyWords && candidates.length < split.length; i++) {
    candidates.push(
      split
        .slice(0, i + 1)
        .join(' ')
        .replace(/[ĐÐ]/gu, 'đ')
    );
  }
  return candidates;
}

// How many words the longest of `keys` (headwords, words split by single spaces) has, and at least
// 1: how far a caller has to try `generateCandidates`. Counted in words, not characters: "do sức ép
// từ thị trường" has more words than "do Trung Quốc kiểm soát" but fewer characters.
/** @param {string[]} keys */
function zdMostWords(keys) {
  let most = 1;
  for (const key of keys) {
    most = Math.max(most, String(key).split(' ').length);
  }
  return most;
}

/** @param {{x: number, y: number}} mouse @param {Iterable<ZdRect>} rects */
function mouseInRects(mouse, rects) {
  for (const rect of rects) {
    if (rect.left <= mouse.x && mouse.x <= rect.right && rect.top <= mouse.y && mouse.y <= rect.bottom) {
      return true;
    }
  }
  return false;
}

// Present only under Node, so the primitives are unit-testable without a browser. A userscript
// or a classic <script> has no `module`, and `typeof` on an undeclared name is safe.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    ZD_WORD_CHAR_RE,
    zdIsWordChar,
    zdIsWordAt,
    zdWordBounds,
    zdDashPart,
    zdDashFallback,
    zdLookupOrigin,
    zdCaretFromPoint,
    zdNextTextNode,
    zdContainerBoundary,
    zdCreateBoundaryCache,
    zdPrefillBoundaryCache,
    zdGatherFollowingContext,
    zdWordSpans,
    getWordAndContext,
    generateCandidates,
    zdMostWords,
    mouseInRects,
  };
}
