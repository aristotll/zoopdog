'use strict';

/**
 * @param {{readyState: string, addEventListener: Function}} documentTarget
 * @param {() => void} initialize
 */
function runWhenReady(documentTarget, initialize) {
  let started = false;
  function start() {
    if (started) return false;
    started = true;
    initialize();
    return true;
  }
  if (documentTarget.readyState === 'loading') {
    documentTarget.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
  return start;
}

function createLatestTask() {
  let epoch = 0;
  return {
    begin() {
      epoch += 1;
      return epoch;
    },
    invalidate() {
      epoch += 1;
      return epoch;
    },
    /** @param {number} candidate */
    isCurrent(candidate) {
      return candidate === epoch;
    },
  };
}

const PASTE_LINEBREAK = 'ZOOPDOG-LINEBREAK';

// The popup demo's text field takes rich text; a paste keeps its words and line breaks but drops
// the formatting wrappers a browser copies along (font/span/p/div), so lookups see plain text.
/** @param {string} html @returns {string} */
function cleanPastedHtml(html) {
  // `[^>]*` keeps each tag match inside its own tag, and `\b` stops `p` matching <pre>/<picture>.
  return html
    .replace(/<\/p>\s*<p\b[^>]*>/giu, PASTE_LINEBREAK + PASTE_LINEBREAK)
    .replace(/<div>(.*?)<\/div>/giu, PASTE_LINEBREAK + '$1')
    .replace(/<\/?(?:font|span|p|div)\b[^>]*>/giu, '')
    .replace(new RegExp(PASTE_LINEBREAK, 'gu'), '<br>')
    .normalize()
    .trim();
}

const zdBrowserRuntime = { cleanPastedHtml, createLatestTask, runWhenReady };

if (typeof globalThis !== 'undefined') {
  /** @type {any} */ (globalThis).zdBrowserRuntime = zdBrowserRuntime;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = zdBrowserRuntime;
}
