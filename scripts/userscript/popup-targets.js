// Popup userscript: which page targets the popup reads -- the shadow-crossing containment check,
// the selector of targets it never treats as page text, and the point of a mouse or touch event.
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

    return !!/** @type {Element} */ (target).closest(
      '#zoopdog-userscript-popup, #zoopdog-userscript-canvas, #zoopdog-userscript-modals, #zoopdog-userscript-selection-bar, #zoopdog-nom-review-selection-bar, #zoopdog-nom-review-export, input, textarea, select, option, button, script, style, [contenteditable="true"]'
    );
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
      return {x: touch.clientX, y: touch.clientY};
    }

    if (typeof event.clientX === 'number' && typeof event.clientY === 'number') {
      return {x: event.clientX, y: event.clientY};
    }

    return null;
  }
