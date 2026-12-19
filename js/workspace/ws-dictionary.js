'use strict';

// The Workspace's dictionary (docs/2026-12-19-free-layout-shell-plan.md, Phase 2): the Classic demo
// page's dictionary, reached through the same shared parts. One service per board installs the
// dictionary once in this browser's IndexedDB `entries` (the demo page's database, same schema), looks
// words up as js/popupdict.js does, and shows the entries in the popup frame, unchanged
// (zd-extension/frame.html over zd-popup-protocol.js, version 1, the same `populate` and `look`
// messages):
//   - docked, in a Dictionary tile: the frame fills the tile under the text to point at; its `resize`,
//     `drag` and `toggle-lock` messages are read and ignored (the tile sizes it), and it is never
//     shorter than FRAME_BOUNDS.maxHeight, so a result the frame shows without a scroll bar is never
//     clipped;
//   - floating, beside the word (ResultFrame of showframe.js, FRAME_BOUNDS and Shift to pin, as on the
//     demo page) when the word was pointed at outside a Dictionary tile and no open Dictionary tile is
//     on screen (a collapsed tile, or one scrolled away on a phone).
// Pointer lookup: hover (mouse) or tap (touch, pen) a Vietnamese word in any element marked
// `data-zd-ws-point` (the Dictionary tile's copy of the text, the Homophones lists). This file is the
// last of the `dictionary` script group (ws-widgets.js), so it runs after Dexie, zd-words.js,
// zd-dictionary-runtime.js, zd-popup-protocol.js, highlighter.js and showframe.js.

/** @typedef {{key: string, headwords: string[], en: {def: string, pos: string, headword?: string}[]}} ZdWsEntry */
/** @typedef {{node: Text, begin: number, word: string, context: string}} ZdWsOrigin */
/** @typedef {{state: string, entryCount?: number, error?: {remedy: string}}} ZdWsReadiness */
/**
 * @typedef {{
 *   element: HTMLIFrameElement,
 *   populate: (results: unknown[], dialect: string) => Promise<boolean>,
 *   send: (message: {type: string, results?: unknown[], dialect?: string, look?: string}) => Promise<boolean>,
 *   close: () => void
 * }} ZdWsDockedFrame
 */
/**
 * @typedef {{
 *   section: HTMLElement, frame: ZdWsDockedFrame, dialect: () => string, open: () => boolean,
 *   shown: (results: ZdWsEntry[]) => void
 * }} ZdWsDock
 */

const ZD_WS_FRAME_SRC = 'zd-extension/frame.html';
const ZD_WS_METADATA_URL = 'zd-extension/js/vnedict.meta.json';
const ZD_WS_LEGACY_PAYLOAD_URL = 'zd-extension/js/vnedict.json';
// The marker of the elements whose words can be pointed at.
const ZD_WS_POINT = '[data-zd-ws-point]';

/**
 * The `entries` database's versions, exactly as js/popupdict.js's openEntriesDatabase declares them
 * (the same IndexedDB database in this browser: a different schema would make the two pages fight
 * over its version). test/workspace-dictionary.test.js compares the two.
 */
const ZD_WS_ENTRIES_SCHEMA = Object.freeze([
  Object.freeze({version: 2, stores: Object.freeze({entries: '++,vn,en'})}),
  Object.freeze({version: 3, stores: Object.freeze({entries: '++,vn,en', metadata: '&key'})}),
  Object.freeze({version: 4, stores: Object.freeze({entries: '&key,*headwords', metadata: '&key'})})
]);

/** Opens `entries` with the demo page's schema. @param {any} DexieClass */
function zdWsOpenEntries(DexieClass) {
  const db = new DexieClass('entries');
  for (const step of ZD_WS_ENTRIES_SCHEMA) db.version(step.version).stores({...step.stores});
  return db;
}

/** The status line of a coordinator state, worded as on the demo page. @param {ZdWsReadiness | null} readiness */
function zdWsStatusText(readiness) {
  if (!readiness) return 'Checking the dictionary…';
  const remedy = readiness.error ? readiness.error.remedy : '';
  /** @type {Record<string, string>} */
  const labels = {
    'ready-current': `Dictionary ready (${readiness.entryCount} entries).`,
    'ready-refreshed': `Dictionary refreshed (${readiness.entryCount} entries).`,
    'ready-stale': `Using the previous dictionary. ${remedy}`,
    unavailable: `Dictionary unavailable. ${remedy}`
  };
  return (labels[readiness.state] || `Dictionary state: ${readiness.state}`).trim();
}

/**
 * The entries for the word at `origin` and the words after it, longest match first, as the demo page
 * finds them (js/popupdict.js, showEntries); null when nothing matched or `isCurrent()` turned false.
 * @param {any} db @param {ZdWsOrigin} origin @param {() => boolean} isCurrent
 * @returns {Promise<{results: ZdWsEntry[], words: number} | null>}
 */
async function zdWsFindEntries(db, origin, isCurrent) {
  const searchTerm = origin.word.replace(/[Đ\u00D0]/ug, 'đ');
  const keys = await db.entries.where('headwords').startsWithIgnoreCase(`${searchTerm} `).uniqueKeys();
  if (!isCurrent()) return null;
  const candidates = generateCandidates(origin.context, zdMostWords(keys));
  /** @type {ZdWsEntry[]} */
  const results = await db.entries.where('headwords').anyOfIgnoreCase(candidates).distinct().toArray();
  if (!isCurrent() || !results.length) return null;
  results.sort((a, b) => b.headwords[0].split(' ').length - a.headwords[0].split(' ').length);
  return {results, words: results[0].headwords[0].split(' ').length};
}

/**
 * The popup frame docked in a tile: frame.html in a sandboxed iframe, opened over a MessageChannel as
 * ResultFrame opens it (`zd:init` with the protocol version). Every message sent passes
 * validateParentMessage first; the frame's messages are validated and none moves or sizes the iframe.
 * The frame learns the look `classic` (the Workspace sets no Look), so it keeps its paper card.
 * @param {Document} document @returns {ZdWsDockedFrame}
 */
function zdWsDockFrame(document) {
  const win = /** @type {Window & typeof globalThis} */ (document.defaultView);
  const iframe = document.createElement('iframe');
  iframe.className = 'zd-ws-dict-frame';
  iframe.setAttribute('sandbox', 'allow-scripts');
  iframe.title = 'Dictionary entries';
  // Never shorter than the popup's tallest size: frame.js hides its scroll bar for a result up to
  // 300 px, so a shorter frame would clip one (FRAME_BOUNDS, zd-popup-protocol.js).
  iframe.style.minHeight = `${zdPopupProtocol.FRAME_BOUNDS.maxHeight}px`;
  /** @type {MessagePort | null} */
  let port = null;
  const ready = new Promise((resolve) => {
    iframe.addEventListener('load', () => {
      if (port) port.close();
      const channel = new win.MessageChannel();
      port = channel.port1;
      port.onmessage = (event) => {
        // The frame asks to be resized, dragged or pinned; a docked frame is sized by its tile.
        zdPopupProtocol.validateFrameMessage(event.data);
      };
      if (port.start) port.start();
      const target = iframe.contentWindow;
      if (target) target.postMessage({type: 'zd:init', version: zdPopupProtocol.PROTOCOL_VERSION}, '*', [channel.port2]);
      resolve(undefined);
    });
  });
  iframe.src = ZD_WS_FRAME_SRC;
  /** @type {ZdWsDockedFrame['send']} */
  const send = (message) => {
    const envelope = {...message, version: zdPopupProtocol.PROTOCOL_VERSION};
    if (!zdPopupProtocol.validateParentMessage(envelope)) return Promise.resolve(false);
    return ready.then(() => {
      if (!port) return false;
      port.postMessage(envelope);
      return true;
    });
  };
  let lookSent = false;
  return {
    element: iframe,
    send,
    populate(results, dialect) {
      if (!lookSent) {
        lookSent = true;
        send({type: 'look', look: 'classic'});
      }
      return send({type: 'populate', results, dialect});
    },
    close() {
      if (port) port.close();
      port = null;
      iframe.remove();
    }
  };
}

/** True when `element` has a size and some of it is inside the viewport. @param {Window} win @param {Element} element */
function zdWsOnScreen(win, element) {
  const box = element.getBoundingClientRect();
  return box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < win.innerHeight && box.right > 0 && box.left < win.innerWidth;
}

/**
 * The SHA-256 the coordinator checks a legacy payload with, where the page has SubtleCrypto (a secure
 * context), else null; as the demo page.
 * @param {Window & typeof globalThis} win
 */
function zdWsDigest(win) {
  const subtle = win.crypto && win.crypto.subtle;
  if (!subtle) return null;
  return async (/** @type {string} */ text) => {
    const result = await subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(result), (byte) => byte.toString(16).padStart(2, '0')).join('');
  };
}

/**
 * The install: one coordinator over `db`, its latest outcome and whether it is running, told to every
 * subscriber (the Dictionary tiles' status lines).
 * @param {any} db @param {{load: (url: string) => Promise<string>, createAdapter?: (db: any) => any, digest: ((text: string) => Promise<string>) | null}} options
 */
function zdWsCreateInstaller(db, options) {
  /** @type {Set<(readiness: ZdWsReadiness | null, busy: boolean) => void>} */
  const listeners = new Set();
  /** @type {{readiness: ZdWsReadiness | null, busy: boolean, current: Promise<ZdWsReadiness> | null}} */
  const state = {readiness: null, busy: false, current: null};
  const notify = () => { for (const listener of listeners) listener(state.readiness, state.busy); };
  const coordinator = zdDictionaryRuntime.createCoordinator({
    adapter: options.createAdapter ? options.createAdapter(db) : zdDictionaryRuntime.createDexieAdapter(db),
    fetchMetadata: async () => {
      const text = await options.load(ZD_WS_METADATA_URL);
      try {
        return JSON.parse(text);
      } catch (error) {
        throw new zdDictionaryRuntime.RuntimeError(zdDictionaryRuntime.ERRORS.METADATA_INVALID, 'Runtime dictionary metadata is not valid JSON', error);
      }
    },
    fetchDictionaryText: (metadata) => options.load(metadata.payload ? `zd-extension/js/${metadata.payload}` : ZD_WS_LEGACY_PAYLOAD_URL),
    digest: options.digest || undefined,
    onState: (readiness) => {
      state.readiness = readiness;
      notify();
    }
  });
  /** @param {boolean} force */
  const install = (force) => {
    state.busy = true;
    notify();
    state.current = coordinator.ensureReady({force}).then((readiness) => {
      state.readiness = readiness;
      state.busy = false;
      notify();
      return readiness;
    });
    return state.current;
  };
  return {
    /** Starts the install (once); the promise settles with its outcome, never rejects. @returns {Promise<ZdWsReadiness>} */
    ensure: () => state.current || install(false),
    /** Installs again from the files (Retry). */
    retry: () => install(true),
    /** @param {(readiness: ZdWsReadiness | null, busy: boolean) => void} listener */
    subscribe(listener) {
      listeners.add(listener);
      listener(state.readiness, state.busy);
      return () => { listeners.delete(listener); };
    }
  };
}

/**
 * The pointing state of a board: the docked tiles, the latest lookup task, the word last looked up, the
 * pending mouse point, and the highlighter and floating popup (made on first use).
 * @typedef {{
 *   win: Window, db: any, installer: ReturnType<typeof zdWsCreateInstaller>, docks: Set<ZdWsDock>,
 *   tasks: ReturnType<typeof zdBrowserRuntime.createLatestTask>,
 *   oldWord: string | null, pendingMouse: {x: number, y: number} | null, pendingFrame: number,
 *   highlighter: any, floating: ResultFrame | null
 * }} ZdWsPointing
 */

/** The highlighter (highlighter.js's class; the type check knows a userscript class of that name). @param {ZdWsPointing} state */
function zdWsMarker(state) {
  if (!state.highlighter) state.highlighter = new (/** @type {any} */ (Highlighter))();
  return state.highlighter;
}

/** Pins or unpins the floating popup and its highlight (Shift, as on the demo page). @param {ZdWsPointing} state */
function zdWsTogglePin(state) {
  if (!state.floating) return;
  zdWsMarker(state).toggleLock();
  state.floating.toggleLock();
}

/** The floating popup, made on first use. @param {ZdWsPointing} state */
function zdWsPopup(state) {
  if (!state.floating) {
    const frame = new ResultFrame(ZD_WS_FRAME_SRC);
    frame.onToggleLock = () => zdWsTogglePin(state);
    state.floating = frame;
  }
  return state.floating;
}

/** Forgets the lookup under way and the word last looked up. @param {ZdWsPointing} state */
function zdWsForget(state) {
  state.pendingMouse = null;
  state.tasks.invalidate();
  state.oldWord = null;
}

/** Clears the highlight and hides the floating popup (unless pinned); a docked card keeps its entries. @param {ZdWsPointing} state */
function zdWsClearMarks(state) {
  if (state.highlighter) state.highlighter.off();
  if (state.floating) state.floating.hide();
}

/** Where a lookup from `area` shows: its own Dictionary tile, an open one on screen, or null (floating). @param {ZdWsPointing} state @param {Element} area */
function zdWsDockFor(state, area) {
  const section = area.closest('.zd-ws-tile');
  for (const dock of state.docks) if (dock.section === section) return dock;
  for (const dock of state.docks) if (dock.open() && zdWsOnScreen(state.win, dock.frame.element)) return dock;
  return null;
}

/**
 * Shows `found` for `origin`: highlight, then the docked card, or the floating popup by the word with the
 * first Dictionary tile's dialect. False when a newer point took over.
 * @param {ZdWsPointing} state @param {Element} area @param {ZdWsOrigin} origin @param {{results: ZdWsEntry[], words: number}} found @param {() => boolean} isCurrent
 */
async function zdWsShowFound(state, area, origin, found, isCurrent) {
  const dock = zdWsDockFor(state, area);
  if (dock) {
    zdWsMarker(state).on(origin.node, origin.begin, found.words);
    await dock.frame.populate(found.results, dock.dialect());
    if (!isCurrent()) return false;
    dock.shown(found.results);
    return true;
  }
  const frame = zdWsPopup(state);
  const first = state.docks.values().next().value;
  frame.dialect = first ? first.dialect() : 'hanoi';
  await frame.inject();
  if (!isCurrent()) return false;
  zdWsMarker(state).on(origin.node, origin.begin, found.words);
  await frame.populate(found.results);
  if (!isCurrent()) return false;
  if (zdWsMarker(state).highlights.length) await frame.show(zdWsMarker(state).highlights[0]);
  return true;
}

/**
 * Looks up the word at `mouse` (viewport coordinates) when it is inside a pointable element, as the demo
 * page's hover does; true when nothing more is to be done, false when a newer point took over or nothing
 * was found.
 * @param {ZdWsPointing} state @param {{x: number, y: number}} mouse
 */
async function zdWsPoint(state, mouse) {
  if (!state.docks.size || (state.floating && state.floating.locked)) return true;
  if (state.highlighter && state.highlighter.highlights.length && mouseInRects(mouse, state.highlighter.highlights)) return true;
  const origin = /** @type {ZdWsOrigin | null} */ (getWordAndContext(mouse));
  const element = state.win.document.elementFromPoint(mouse.x, mouse.y);
  const area = element ? element.closest(ZD_WS_POINT) : null;
  if (!origin || !origin.word || !element || !area || !area.contains(origin.node)) {
    zdWsForget(state);
    zdWsClearMarks(state);
    return true;
  }
  zdWsClearMarks(state);
  if (Array.from(element.childNodes).indexOf(origin.node) === -1) {
    zdWsForget(state);
    return true;
  }
  if (origin.word === state.oldWord) return true;
  state.oldWord = origin.word;
  const task = state.tasks.begin();
  const isCurrent = () => state.tasks.isCurrent(task);
  const readiness = await state.installer.ensure();
  if (!isCurrent()) return false;
  if (readiness.state === zdDictionaryRuntime.STATES.UNAVAILABLE) {
    state.oldWord = null;
    return false;
  }
  try {
    const found = await zdWsFindEntries(state.db, origin, isCurrent);
    const shown = found ? await zdWsShowFound(state, area, origin, found, isCurrent) : false;
    if (!found && isCurrent()) state.oldWord = null;
    if (shown) state.win.setTimeout(() => { if (isCurrent()) state.oldWord = null; }, 500);
    return shown;
  } catch (error) {
    if (isCurrent()) state.oldWord = null;
    console.error('Workspace: dictionary lookup failed.', error);
    return false;
  }
}

/**
 * Pointing, by delegation on the board: mouse moves are coalesced to one lookup per frame (only the
 * latest point is kept); touch and pen look up on the tap, as on the demo page. A scroll or resize clears
 * the marks (the words moved away from them); Shift pins the floating popup, not while typing.
 * @param {ZdWsPointing} state @param {HTMLElement} root
 */
function zdWsWirePointing(state, root) {
  const {win} = state;
  const inArea = (/** @type {EventTarget | null} */ target) => {
    const element = /** @type {Element | null} */ (target);
    return element && element.closest ? element.closest(ZD_WS_POINT) : null;
  };
  root.addEventListener('mousemove', (event) => {
    if (!state.docks.size || !inArea(event.target)) return;
    const mouse = {x: event.clientX, y: event.clientY};
    if (typeof win.requestAnimationFrame !== 'function') {
      zdWsPoint(state, mouse);
      return;
    }
    state.pendingMouse = mouse;
    if (state.pendingFrame) return;
    state.pendingFrame = win.requestAnimationFrame(() => {
      const latest = state.pendingMouse;
      state.pendingFrame = 0;
      state.pendingMouse = null;
      if (latest) zdWsPoint(state, latest);
    });
  });
  root.addEventListener('pointerup', (event) => {
    if (state.docks.size && event.pointerType !== 'mouse' && inArea(event.target)) zdWsPoint(state, {x: event.clientX, y: event.clientY});
  });
  root.addEventListener('mouseout', (event) => {
    const area = inArea(event.target);
    const next = /** @type {Element | null} */ (event.relatedTarget);
    if (area && !(next && area.contains(next))) {
      zdWsForget(state);
      zdWsClearMarks(state);
    }
  });
  win.addEventListener('resize', () => {
    zdWsForget(state);
    zdWsClearMarks(state);
    if (state.highlighter) state.highlighter.resize();
  });
  win.document.addEventListener('scroll', () => {
    zdWsForget(state);
    zdWsClearMarks(state);
  }, true);
  win.addEventListener('keydown', (event) => {
    if (event.key !== 'Shift' || !state.floating) return;
    const target = /** @type {Element | null} */ (event.target);
    if (target && target.closest && target.closest('textarea, input, select, [contenteditable="true"]')) return;
    zdWsTogglePin(state);
  });
}

/**
 * The board's dictionary service: one install, one database, one highlighter, one floating popup.
 * `options` replaces parts for the tests (the database, the coordinator's adapter, the digest).
 * @param {Window} win
 * @param {{
 *   load: (url: string) => Promise<string>, root: HTMLElement,
 *   openDatabase?: () => any, createAdapter?: (db: any) => any, digest?: ((text: string) => Promise<string>) | null
 * }} options
 */
function zdWsCreateDictionary(win, options) {
  const scope = /** @type {Window & typeof globalThis & {Dexie?: unknown}} */ (win);
  const db = options.openDatabase ? options.openDatabase() : zdWsOpenEntries(scope.Dexie);
  const digest = options.digest !== undefined ? options.digest : zdWsDigest(scope);
  const installer = zdWsCreateInstaller(db, {load: options.load, createAdapter: options.createAdapter, digest});
  /** @type {ZdWsPointing} */
  const state = {
    win, db, installer, docks: new Set(), tasks: zdBrowserRuntime.createLatestTask(),
    oldWord: null, pendingMouse: null, pendingFrame: 0, highlighter: null, floating: null
  };
  zdWsWirePointing(state, options.root);
  return {
    ensure: installer.ensure,
    retry: installer.retry,
    subscribe: installer.subscribe,
    /** @param {ZdWsDock} dock */
    addDock(dock) {
      state.docks.add(dock);
      return () => {
        state.docks.delete(dock);
        if (!state.docks.size) {
          zdWsForget(state);
          zdWsClearMarks(state);
        }
      };
    },
    /** @param {{x: number, y: number}} mouse */
    point: (mouse) => zdWsPoint(state, mouse),
    get docks() { return state.docks.size; },
    get floating() { return state.floating; },
    get highlighter() { return state.highlighter; }
  };
}

/** @param {Document} document @param {string} tag @param {string} [className] @param {string} [text] */
function zdWsDictElement(document, tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

/** The Dictionary tile's status line and Retry button. @param {Document} document */
function zdWsDictState(document) {
  const state = zdWsDictElement(document, 'div', 'zd-ws-dict-state');
  const status = zdWsDictElement(document, 'p', 'zd-ws-dict-status');
  status.setAttribute('role', 'status');
  const retry = /** @type {HTMLButtonElement} */ (zdWsDictElement(document, 'button', 'zd-ws-button', 'Retry'));
  retry.type = 'button';
  retry.hidden = true;
  state.append(status, retry);
  return {state, status, retry};
}

/** The shared text as plain lines to point at (or a hint when it is empty). @param {HTMLElement} words @param {string} text */
function zdWsDictText(words, text) {
  const document = words.ownerDocument;
  words.textContent = '';
  const lines = text.split('\n').filter((line) => line.trim());
  if (!lines.length) words.appendChild(zdWsDictElement(document, 'p', 'zd-ws-hint', 'Type Vietnamese text in a Text tile to look its words up.'));
  for (const line of lines) words.appendChild(zdWsDictElement(document, 'p', '', line));
}

/**
 * The Dictionary widget's tile (ws-widgets.js registers it; it mounts once this group has run): the
 * install's status and Retry, the shared text to point at (hover, or tap on a touch screen) and, under
 * it, the docked frame with the entries of the word last pointed at here or in a Homophones tile. The
 * dialect chip picks the frame's pronunciation line.
 * @type {import('./ws-widgets').ZdWsWidget['mount']}
 */
function zdWsMountDictionary(element, context) {
  const document = context.document;
  const service = context.dictionary();
  const {state, status, retry} = zdWsDictState(document);
  const label = zdWsDictElement(document, 'p', 'zd-ws-dict-label', 'Point at a word, or tap it on a touch screen:');
  label.id = `zd-ws-dict-label-${context.section.dataset.tileId}`;
  const words = zdWsDictElement(document, 'div', 'zd-ws-dict-text');
  words.lang = 'vi';
  words.dataset.zdWsPoint = '';
  words.setAttribute('role', 'region');
  words.setAttribute('aria-labelledby', label.id);
  const entry = zdWsDictElement(document, 'div', 'zd-ws-dict-entry');
  const empty = zdWsDictElement(document, 'p', 'zd-ws-hint zd-ws-dict-empty', 'The entries of the word you point at show here.');
  const frame = zdWsDockFrame(document);
  frame.element.hidden = true;
  entry.append(empty, frame.element);
  element.append(state, label, words, entry);
  zdWsDictText(words, context.text());
  /** @type {unknown[] | null} */
  let last = null;
  const unsubscribe = service.subscribe((readiness, busy) => {
    status.textContent = busy && !readiness ? 'Loading the dictionary…' : zdWsStatusText(readiness);
    status.dataset.state = readiness ? readiness.state : 'loading';
    retry.hidden = !readiness || !['ready-stale', 'unavailable'].includes(readiness.state);
    retry.disabled = busy;
  });
  const onRetry = () => { service.retry(); };
  retry.addEventListener('click', onRetry);
  const removeDock = service.addDock({
    section: context.section, frame, dialect: () => context.params.dialect,
    open: () => !context.section.classList.contains('is-collapsed'),
    shown(results) {
      last = results;
      empty.hidden = true;
      frame.element.hidden = false;
    }
  });
  service.ensure();
  return {
    update(change) {
      if (change.type === 'text') zdWsDictText(words, context.text());
      // The entries on show switch to the new dialect's pronunciation line.
      else if (change.type === 'params' && last) frame.populate(last, context.params.dialect);
    },
    unmount() {
      unsubscribe();
      removeDock();
      retry.removeEventListener('click', onRetry);
      frame.close();
    }
  };
}

const zdWsDictionary = {
  ENTRIES_SCHEMA: ZD_WS_ENTRIES_SCHEMA,
  FRAME_SRC: ZD_WS_FRAME_SRC,
  POINT: ZD_WS_POINT,
  create: zdWsCreateDictionary,
  dockFrame: zdWsDockFrame,
  findEntries: zdWsFindEntries,
  mountTile: zdWsMountDictionary,
  onScreen: zdWsOnScreen,
  openEntries: zdWsOpenEntries,
  statusText: zdWsStatusText
};

if (typeof globalThis !== 'undefined') {
  const scope = /** @type {any} */ (globalThis);
  scope.zdWorkspace = Object.assign(scope.zdWorkspace || {}, {dictionary: zdWsDictionary});
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = zdWsDictionary;
}
