'use strict';

// A model of how Stay (the userscript manager for Safari on iOS, iPadOS and macOS) installs and runs a
// userscript, so the tests and the WebKit run (scripts/stay-webkit.js) can check zoopdog's userscripts the way
// Stay will run them on the user's iPhone. Written from Stay's own source, which is open (MPL-2.0) at
// github.com/shenruisi/Stay; this file copies no code from it, only the rules, and names where each comes from.
// The public source stops at Stay 2.3.5 (branch turbe-engine, July 2023); the App Store build is newer, so a
// rule here is what that source does, not a promise about today's app. docs/stay-safari.md has the full list.
//
// What matters for our scripts:
//  - Stay runs a script either in its content world (an isolated world, like Violentmonkey's `content`) or in
//    the page, through an inline <script> (`page`). @inject-into decides when it is `content` or `page`; for
//    `auto` or none, a guess from the text decides (Tampermonkey.m, conventScriptContent): `page` when the script
//    grants or uses unsafeWindow, writes `window.<name>` for a name off Stay's list of standard window members,
//    or contains `...name` (spread or rest) ANYWHERE, comments and strings included.
//    The page world is the worse one: an inline <script> is refused by a page's CSP or Trusted Types, and every
//    GM function the script was granted is put on the page's own window, where the site's scripts can call it.
//  - Before that guess, Stay drops only the lines that start with `//` in column 0 (_removeComment).
//  - In the content world GM_xmlhttpRequest calls back only for a 200 (background.js, GM_xmlhttpRequest): an
//    HTTP error, a cut connection and a timeout call no callback at all, and the call returns undefined (no
//    abort). GM_getValue answers synchronously from values read when the script started. GM_addStyle adds a
//    <style> to <head> (nothing when there is no head yet) and returns undefined. GM_setClipboard does nothing.
//    GM_info.script.name is the @namespace, not the @name.
//  - @connect, @updateURL, @downloadURL and @homepageURL are not in Stay's metadata grammar: ignored, not refused.
//    An @grant outside Stay's list is refused once the script's text uses that name.

/** Stay's GM_APIS (supported-apis.js): a grant outside this list is refused when the script uses it. */
const SUPPORTED_GRANTS = new Set([
  'GM_log',
  'GM_deleteValue',
  'GM.deleteValue',
  'GM_getValue',
  'GM.getValue',
  'GM_listValues',
  'GM.listValues',
  'GM_setValue',
  'GM.setValue',
  'GM_registerMenuCommand',
  'GM.registerMenuCommand',
  'GM_unregisterMenuCommand',
  'GM.unregisterMenuCommand',
  'GM_addStyle',
  'GM.addStyle',
  'none',
  'None',
  'GM_getResourceURL',
  'GM.getResourceURL',
  'GM_getResourceUrl',
  'GM.getResourceUrl',
  'GM_getResourceText',
  'GM.getResourceText',
  'GM_xmlHttpRequest',
  'GM_xmlhttpRequest',
  'GM.xmlHttpRequest',
  'GM.xmlhttpRequest',
  'GM_openInTab',
  'GM.openInTab',
  'unsafeWindow',
  'GM_info',
  'GM.info',
  'window.onurlchange',
  'window.close',
  'window.focus',
  'GM_notification',
  'GM.notification',
  'GM_setClipboard',
  'GM.setClipboard',
  'GM_download',
  'GM_addValueChangeListener',
  'GM.addValueChangeListener',
  'GM_removeValueChangeListener',
  'GM.removeValueChangeListener',
  'GM.cookie',
  'GM_cookie',
  'GM_getTab',
  'GM_saveTab',
  'GM_getTabs',
  'GM_closeTab',
  'GM.closeTab',
]);

/** Keys of Stay's metadata grammar (parse-meta-line.js); any other line is skipped without an error. */
const KNOWN_META_KEYS = new Set([
  'author',
  'description',
  'exclude',
  'grant',
  'icon',
  'include',
  'inject-into',
  'license',
  'match',
  'name',
  'namespace',
  'noframes',
  'note',
  'require',
  'resource',
  'run-at',
  'stay-engine',
  'version',
]);

/** Values of @run-at that make Stay refuse the script (supported-apis.js, RunAtUnsupport_ATTRS). */
const UNSUPPORTED_RUN_AT = new Set(['context-menu']);

/** `window.<name>` that Stay counts as standard (Tampermonkey.m, windowProperties + windowMethods). */
const STANDARD_WINDOW_NAMES = new Set(
  (
    'clientInformation navigator closed console customElements crypto devicePixelRatio document event external ' +
    'frameElement frames fullScreen history innerHeight innerWidth length location locationbar localStorage menubar ' +
    'messageManager mozInnerScreenX mozInnerScreenY name opener outerHeight outerWidth pageXOffset pageYOffset parent ' +
    'performance personalbar screen screenX screenY scrollbars scrollMaxX scrollMaxY scrollX scrollY self ' +
    'sessionStorage sidebar speechSynthesis status statusbar toolbar top visualViewport window content defaultStatus ' +
    'orientation returnValue opera onload MutationObserver WebKitMutationObserver MozMutationObserver alert blur ' +
    'cancelAnimationFrame cancelIdleCallback clearImmediate close confirm dump find focus getComputedStyle ' +
    'getDefaultComputedStyle getSelection matchMedia moveBy moveTo open postMessage print prompt requestAnimationFrame ' +
    'requestIdleCallback resizeBy resizeTo scroll scrollBy scrollByLines scrollByPages scrollTo setImmediate ' +
    'setResizable sizeToContent showOpenFilePicker showSaveFilePicker showDirectoryPicker stop updateCommands back ' +
    'captureEvents forward home openDialog releaseEvents showModalDialog dispatchEvent addEventListener ' +
    'removeEventListener setTimeout XMLHttpRequest'
  )
    .split(' ')
    .map((name) => `window.${name}`)
);

/** What Stay runs: the text without the lines that start with `//` in column 0 (Tampermonkey.m, _removeComment). */
function stripColumnZeroComments(source) {
  return source.replace(/^\/\/.*$/gm, '').replace(/^[\r\n]+|[\r\n]+$/g, '');
}

/**
 * The metadata block as Stay reads it.
 * @param {string} source
 * @returns {{grants: string[], unsupportedGrants: string[], injectInto: string, runAt: string, ignoredKeys: string[], problems: string[]}}
 */
function parseMeta(source) {
  const block = /\/\/ ==UserScript==([\s\S]*?)\/\/ ==\/UserScript==/.exec(source);
  const meta = { grants: [], unsupportedGrants: [], injectInto: 'auto', runAt: 'end', ignoredKeys: [], problems: [] };
  if (!block) {
    meta.problems.push('no metadata block');
    return meta;
  }
  for (const line of block[1].split('\n')) {
    const match = /^\/\/\s*@([\w.-]+)(?::[\w-]+)?\s*(.*?)\s*$/.exec(line.trim());
    if (!match) continue;
    const [, key, value] = match;
    if (!KNOWN_META_KEYS.has(key)) {
      if (!meta.ignoredKeys.includes(key)) meta.ignoredKeys.push(key);
      continue;
    }
    if (key === 'grant') (SUPPORTED_GRANTS.has(value) ? meta.grants : meta.unsupportedGrants).push(value);
    else if (key === 'inject-into') meta.injectInto = value.toLowerCase();
    else if (key === 'run-at') {
      if (UNSUPPORTED_RUN_AT.has(value)) meta.problems.push(`unsupported @run-at ${value}`);
      else meta.runAt = value.replace('document-', '');
    }
  }
  const body = stripColumnZeroComments(source);
  for (const grant of meta.unsupportedGrants) {
    if (body.includes(grant)) meta.problems.push(`unsupported @grant ${grant} is used`);
  }
  return meta;
}

/**
 * The world Stay runs the script in, and why (Tampermonkey.m, conventScriptContent).
 * @param {string} source the whole userscript, metadata included
 * @returns {{world: 'content' | 'page', reasons: string[]}}
 */
function stayWorld(source) {
  const meta = parseMeta(source);
  if (meta.injectInto && meta.injectInto !== 'auto') {
    return { world: meta.injectInto === 'page' ? 'page' : 'content', reasons: [`@inject-into ${meta.injectInto}`] };
  }
  const body = stripColumnZeroComments(source);
  const reasons = [];
  if (meta.grants.includes('unsafeWindow')) reasons.push('@grant unsafeWindow');
  // Stay's own patterns, [a-zA-z] included (it also matches [ \ ] ^ _ and `).
  const custom = new Set();
  for (const match of body.matchAll(/(window\.[a-zA-z]+)\(*/g)) {
    if (!STANDARD_WINDOW_NAMES.has(match[1])) custom.add(match[1]);
  }
  if (custom.size) reasons.push(`window members off Stay's list: ${[...custom].join(', ')}`);
  const unsafe = /(unsafeWindow\.[a-zA-z]+)\(*/.exec(body);
  if (unsafe) reasons.push(`uses ${unsafe[1]}`);
  const spreads = new Set();
  for (const match of body.matchAll(/(\.\.\.\w+)/g)) spreads.add(match[1]);
  if (spreads.size) reasons.push(`spread or rest syntax: ${[...spreads].slice(0, 8).join(', ')}`);
  return { world: reasons.length ? 'page' : 'content', reasons };
}

// The content-world GM functions, as Stay's gm-api-create.js and background.js behave. Runs in the page under
// test (jsdom or WebKit) as plain script text; `window.__stayRespond(details)` is the network: it returns a
// promise of {status, responseText, responseHeaders?, finalUrl?}, or rejects for a cut connection.
const CONTENT_GM_FACTORY = String.raw`
window.__stayMakeGm = function (grants, meta, store) {
  var has = function (name) { return grants.indexOf(name) !== -1; };
  var api = {GM: {}};
  api.GM_info = {version: '2.3.5', scriptHandler: 'Stay', script: {
    version: meta.version, description: meta.description, namespace: meta.namespace,
    name: meta.namespace, scriptMetaStr: '', resources: [], includes: [], excludes: [], matches: []}};
  api.GM.info = api.GM_info;
  window.__stayRequests = window.__stayRequests || [];
  // Always defined in the content world, granted or not; answers a 200 only, and returns nothing to abort.
  api.GM_xmlhttpRequest = function (details) {
    window.__stayRequests.push({method: details.method || 'GET', url: details.url});
    var respond = window.__stayRespond || function () { return Promise.reject(new Error('no network in this test')); };
    Promise.resolve().then(function () { return respond(details); }).then(function (response) {
      if (response && response.status === 200 && typeof details.onload === 'function') {
        details.onload({readyState: 4, status: 200, statusText: 'OK', responseText: response.responseText,
          response: response.responseText, responseHeaders: response.responseHeaders || '',
          finalUrl: response.finalUrl || details.url, responseType: ''});
      }
      // Any other status: Stay's background returns without a callback.
    }, function () { /* a cut connection or a timeout: no callback either */ });
  };
  if (has('GM.xmlHttpRequest') || has('GM.xmlhttpRequest')) {
    api.GM.xmlHttpRequest = api.GM_xmlhttpRequest;
    api.GM.xmlhttpRequest = api.GM_xmlhttpRequest;
  }
  if (has('GM_getValue')) api.GM_getValue = function (key, fallback) {
    return Object.prototype.hasOwnProperty.call(store, key) && store[key] != null ? store[key] : fallback;
  };
  if (has('GM_setValue')) api.GM_setValue = function (key, value) { store[key] = value; return key; };
  if (has('GM_deleteValue')) api.GM_deleteValue = function (key) { delete store[key]; };
  if (has('GM_listValues')) api.GM_listValues = function () { return Object.keys(store); };
  if (has('GM.getValue')) api.GM.getValue = function (key, fallback) { return Promise.resolve(api.GM_getValue ? api.GM_getValue(key, fallback) : (key in store ? store[key] : fallback)); };
  if (has('GM.setValue')) api.GM.setValue = function (key, value) { store[key] = value; return Promise.resolve(key); };
  var addStyle = function (css) {
    var head = document.getElementsByTagName('head')[0];
    if (!head) return;
    var style = document.createElement('style');
    style.type = 'text/css';
    style.appendChild(document.createTextNode(css));
    head.appendChild(style);
  };
  if (has('GM_addStyle')) api.GM_addStyle = addStyle;
  if (has('GM.addStyle')) api.GM.addStyle = addStyle;
  window.__stayMenu = window.__stayMenu || [];
  var register = function (caption, command) {
    var id = Math.random().toString(36).slice(2, 9);
    window.__stayMenu.push({id: id, caption: caption, command: command});
    return id;
  };
  if (has('GM_registerMenuCommand')) api.GM_registerMenuCommand = register;
  if (has('GM.registerMenuCommand')) api.GM.registerMenuCommand = register;
  if (has('GM_setClipboard') || has('GM.setClipboard')) {
    api.GM_setClipboard = function () {};
    api.GM.setClipboard = api.GM_setClipboard;
  }
  return api;
};
`;

/** Names Stay declares inside its wrapper function (gm-api-create.js, content world), besides the GM functions. */
const CONTENT_WRAPPER_LETS = [
  'GM',
  'GM_info',
  '__stroge',
  '__resourceTextStroge',
  '__resourceUrlStroge',
  '__RMC_CONTEXT',
  'Stay_storage_listeners',
];
const CONTENT_GM_FUNCTIONS = [
  'GM_xmlhttpRequest',
  'GM_getValue',
  'GM_setValue',
  'GM_deleteValue',
  'GM_listValues',
  'GM_addStyle',
  'GM_registerMenuCommand',
  'GM_setClipboard',
];

/**
 * The script as Stay runs it in its content world: the GM API is declared inside `async function gm_init()`,
 * the script's text (column-0 comments dropped) follows in the same function, and a rejection goes to Stay's log
 * (here `window.__stayErrors`). Needs CONTENT_GM_FACTORY to have run first.
 * @param {string} source the whole userscript
 * @param {Record<string, any>} [store] values GM_getValue starts with
 */
function wrapForStayContent(source, store = {}) {
  const meta = parseMeta(source);
  const field = (key) => {
    const match = new RegExp(`^//\\s*@${key}\\s+(.+?)\\s*$`, 'm').exec(source);
    return match ? match[1] : '';
  };
  const info = { version: field('version'), description: field('description'), namespace: field('namespace') };
  const declared = CONTENT_GM_FUNCTIONS.map((name) =>
    name === 'GM_xmlhttpRequest' || meta.grants.includes(name)
      ? `function ${name}() { return __stayApi.${name}.apply(this, arguments); }`
      : ''
  ).filter(Boolean);
  return [
    `var __stayApi = window.__stayMakeGm(${JSON.stringify(meta.grants)}, ${JSON.stringify(info)}, ${JSON.stringify(store)});`,
    'async function gm_init() {',
    'const _uuid = "zoopdog-stay-test";',
    `let ${CONTENT_WRAPPER_LETS.map((name) =>
      name === 'GM' ? 'GM = __stayApi.GM' : name === 'GM_info' ? 'GM_info = __stayApi.GM_info' : `${name} = {}`
    ).join(', ')};`,
    ...declared,
    stripColumnZeroComments(source),
    '}',
    'gm_init().catch(function (error) { (window.__stayErrors = window.__stayErrors || []).push(String(error && error.stack || error)); });',
  ].join('\n');
}

module.exports = {
  SUPPORTED_GRANTS,
  KNOWN_META_KEYS,
  STANDARD_WINDOW_NAMES,
  CONTENT_GM_FACTORY,
  stripColumnZeroComments,
  parseMeta,
  stayWorld,
  wrapForStayContent,
};
