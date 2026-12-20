'use strict';

// The Workspace's only way to read a file at run time (docs/2026-12-19-free-layout-shell-plan.md,
// Phase 2): the dictionary's metadata and the payload it names (for the Dictionary tile, as the Classic
// demo page reads them) and the notation guide's page (for the Guide tile). Each is a GET of a file of
// this site, by a relative address: XMLHttpRequest on a file:// page (where fetch is refused, as
// js/popupdict.js does) and fetch elsewhere. Any other address is refused before a request is made,
// so the Workspace calls no endpoint and no other host; test/workspace-dictionary.test.js checks it.

// The files the Workspace may read, by their address relative to workspace.html.
const ZD_WS_DATA_FILES = Object.freeze([
  /^zd-extension\/js\/vnedict\.meta\.json$/,
  // The payload a metadata file names (`vnedict.<revision>.json`), or the legacy mutable one.
  /^zd-extension\/js\/vnedict(?:\.[0-9a-f]{64})?\.json$/,
  /^pronguide\.html$/,
]);

/** True for an address the Workspace may read. @param {unknown} url */
function zdWsDataAllowed(url) {
  return typeof url === 'string' && ZD_WS_DATA_FILES.some((pattern) => pattern.test(url));
}

/**
 * The text of one allowed file of the site; rejects for any other address, a failed request or a
 * non-2xx answer (a file:// read answers status 0 on success).
 * @param {Window} win @param {string} url @returns {Promise<string>}
 */
function zdWsLoadText(win, url) {
  if (!zdWsDataAllowed(url)) return Promise.reject(new Error(`The Workspace does not read ${String(url)}`));
  const scope = /** @type {Window & {XMLHttpRequest: typeof XMLHttpRequest, fetch: typeof fetch}} */ (
    /** @type {unknown} */ (win)
  );
  if (win.location.protocol === 'file:') {
    return new Promise((resolve, reject) => {
      const request = new scope.XMLHttpRequest();
      request.open('GET', url);
      request.onload = () => {
        if (request.status === 0 || (request.status >= 200 && request.status < 300)) resolve(request.responseText);
        else reject(new Error(`HTTP ${request.status} loading ${url}`));
      };
      request.onerror = () => reject(new Error(`Unable to load ${url}`));
      request.send();
    });
  }
  return scope.fetch(url).then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status} loading ${url}`);
    return response.text();
  });
}

/**
 * A reader of the allowed files for one page: the guide page is read once and shared by every Guide
 * tile (a failure is forgotten, so Retry reads again).
 * @param {Window} win @param {(url: string) => Promise<string>} [loadText]
 */
function zdWsCreateData(win, loadText) {
  const load = loadText || ((/** @type {string} */ url) => zdWsLoadText(win, url));
  /** @type {Promise<string> | null} */
  let guide = null;
  return {
    load: (/** @type {string} */ url) =>
      zdWsDataAllowed(url) ? load(url) : Promise.reject(new Error(`The Workspace does not read ${url}`)),
    guidePage() {
      if (!guide) {
        guide = load('pronguide.html');
        guide.catch(() => {
          guide = null;
        });
      }
      return guide;
    },
  };
}

const zdWsData = { FILES: ZD_WS_DATA_FILES, allowed: zdWsDataAllowed, create: zdWsCreateData, loadText: zdWsLoadText };

if (typeof globalThis !== 'undefined') {
  const scope = /** @type {any} */ (globalThis);
  scope.zdWorkspace = Object.assign(scope.zdWorkspace || {}, { data: zdWsData });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = zdWsData;
}
