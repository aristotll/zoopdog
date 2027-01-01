// Popup userscript: which page targets the popup reads -- the shadow-crossing containment check,
// the targets it never treats as page text, the frames too small to show it, the point of a mouse or touch event, and the words of a selection.
// A fragment, not a standalone script: scripts/build-popupdict-userscript.js concatenates it into
// the popup userscript's single IIFE (PUBLIC_RUNTIME_SOURCES), so it shares that scope. It relies
// on no other fragment. Moved out of popupdict.runtime.js (JSDoc added, bodies unchanged); see docs/runtime-boundaries.md.

// Element.contains() never crosses an open shadow boundary -- a video-caption or
// translation-overlay widget (Eudict/欧路翻译, Immersive Translate) renders its actual text
// inside one (see docs/build.md), so a plain contains() call from outside always answers
// false for it even when the node is genuinely part of that widget's rendered tree. Walking
// through `.host` wherever `.parentNode` runs out is the same climb Node.isConnected does
// internally to cross that boundary.
/** @param {Node} ancestor @param {Node | null} node */
function zdContains(ancestor, node) {
  for (var current = node; current; current = current.parentNode || /** @type {ShadowRoot} */ (current).host) {
    if (current === ancestor) {
      return true;
    }
  }
  return false;
}

/** @param {Element | null} element @param {Node | null} textNode */
function elementContainsTextNode(element, textNode) {
  if (!element || !textNode || !textNode.parentNode) {
    return false;
  }
  return zdContains(element, textNode.parentNode);
}

/** @param {Node | null} target */
function isExcludedTarget(target) {
  if (!target || target.nodeType !== Node.ELEMENT_NODE) {
    return false;
  }

  // An editor of any kind: contenteditable without a value or "plaintext-only", and a page in design mode.
  if (/** @type {HTMLElement} */ (target).isContentEditable) {
    return true;
  }

  return !!(
    /** @type {Element} */ (target).closest(
      '#zoopdog-userscript-popup, #zoopdog-userscript-notebook, #zoopdog-userscript-canvas, #zoopdog-userscript-modals, #zoopdog-userscript-selection-bar, #zoopdog-nom-review-selection-bar, #zoopdog-nom-review-export, input, textarea, select, option, button, script, style, [contenteditable]:not([contenteditable="false" i])'
    )
  );
}

/** Whether `range` takes in any part of a reading. @param {Range} range */
function zooRangeHoldsReadings(range) {
  var root = /** @type {Element} */ (range.commonAncestorContainer);
  if (typeof root.querySelectorAll !== 'function') return false; // inside one text node
  return Array.prototype.some.call(root.querySelectorAll('rt, rp'), function (node) {
    return range.intersectsNode(node);
  });
}

// The term of a selection is the page's own words: Chu Nom <rt>/<rp> annotations are dropped even
// when the browser reports them in toString() (user-select:none is not honoured everywhere, and
// a page rule can override it). A selection without annotations keeps toString() untouched, and is not copied: this
// runs again and again while a selection is dragged over a long page.
/** @param {Document} doc @param {any} selection */
function zooSelectionPlainText(doc, selection) {
  var raw = selection ? selection.toString() : '';
  try {
    if (!selection || !selection.rangeCount) return raw;
    /** @type {Range[]} */
    var ranges = [];
    for (var i = 0; i < selection.rangeCount; i++) ranges.push(selection.getRangeAt(i));
    if (!ranges.some(zooRangeHoldsReadings)) return raw;
    var holder = doc.createElement('div');
    ranges.forEach(function (range) {
      holder.appendChild(range.cloneContents());
    });
    Array.prototype.forEach.call(holder.querySelectorAll('rt, rp'), function (node) {
      node.parentNode.removeChild(node);
    });
    return holder.textContent;
  } catch (error) {
    return raw;
  }
}

/**
 * @param {{changedTouches?: TouchList, touches?: TouchList, clientX?: number, clientY?: number}} event
 * @returns {{x: number, y: number} | null}
 */
function getEventPoint(event) {
  /** @type {Touch | null} */
  var touch = null;

  if (event.changedTouches && event.changedTouches.length) {
    touch = event.changedTouches[0];
  } else if (event.touches && event.touches.length) {
    touch = event.touches[0];
  }

  if (touch) {
    return { x: touch.clientX, y: touch.clientY };
  }

  if (typeof event.clientX === 'number' && typeof event.clientY === 'number') {
    return { x: event.clientX, y: event.clientY };
  }

  return null;
}

// A frame of a few pixels (tracking pixel, ad slot, hidden widget) can never show a popup, yet
// would still parse the dictionary on its first pointer event and wire a dozen listeners.
var ZOO_MIN_FRAME_PX = 50;

function zooIsTinyFrame() {
  try {
    if (window.top === window) return false;
  } catch (error) {
    /* a cross-origin top is still a different window: this is a frame */
  }
  return window.innerWidth < ZOO_MIN_FRAME_PX || window.innerHeight < ZOO_MIN_FRAME_PX;
}
