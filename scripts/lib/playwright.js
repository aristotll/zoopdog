'use strict';

// Shared by the Playwright tools (browser-smoke.js, browser-perf.js). Playwright is optional: it is
// not a pinned dependency, so a checkout without it gets `null` and the tool decides what to do.
/** @returns {any} the playwright module, or null when it is not installed */
function loadPlaywright() {
  try {
    // @ts-ignore -- optional and unpinned, so there may be no module or types to resolve
    return require('playwright');
  } catch (error) {
    return null;
  }
}

// Same shim the userscript managers provide; the scripts are otherwise loaded as plain scripts.
const GM_SHIM =
  'window.GM_addStyle=function(c){var s=document.createElement("style");' +
  's.textContent=c;document.head.appendChild(s)};';

module.exports = { loadPlaywright, GM_SHIM };
