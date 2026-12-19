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
 * The board's dictionary service: one install, one database, one highlighter, one floating popup.
 * `options` replaces parts for the tests (the database, the coordinator's adapter, the digest).
 * @param {Window} win
 * @param {{
 *   load: (url: string) => Promise<string>, root: HTMLElement,
 *   openDatabase?: () => any, createAdapter?: (db: any) => any, digest?: ((text: string) => Promise<string>) | null
 * }} options
 */
function zdWsCreateDictionary(win, options) {
  const document = win.document;
  const scope = /** @type {Window & typeof globalThis & {Dexie?: unknown}} */ (win);
  const db = options.openDatabase ? options.openDatabase() : zdWsOpenEntries(scope.Dexie);
  const subtle = scope.crypto && scope.crypto.subtle;
  const digest = options.digest !== undefined ? options.digest : (subtle ? async (/** @type {string} */ text) => {
    const bytes = new TextEncoder().encode(text);
    const result = await subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(result), (byte) => byte.toString(16).padStart(2, '0')).join('');
  } : null);
  /** @type {Set<(readiness: ZdWsReadiness | null, busy: boolean) => void>} */
  const listeners = new Set();
  /** @type {ZdWsReadiness | null} */
  let readiness = null;
  let busy = false;
  const report = () => { for (const listener of listeners) listener(readiness, busy); };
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
    digest: digest || undefined,
    onState: (state) => {
      readiness = state;
      report();
    }
  });
  /** @type {Promise<ZdWsReadiness> | null} */
  let current = null;
  /** @param {boolean} force */
  const install = (force) => {
    busy = true;
    report();
    current = coordinator.ensureReady({force}).then((state) => {
      readiness = state;
      busy = false;
      report();
      return state;
    });
    return current;
  };

  /** @type {Set<ZdWsDock>} */
  const docks = new Set();
  const tasks = zdBrowserRuntime.createLatestTask();
  /** @type {{oldWord: string | null, pendingMouse: {x: number, y: number} | null, pendingFrame: number}} */
  const hover = {oldWord: null, pendingMouse: null, pendingFrame: 0};
  /** @type {any} */
  let highlighter = null;
  /** @type {ResultFrame | null} */
  let floating = null;
  const marker = () => {
    // highlighter.js's class (the type check knows a userscript class of the same name).
    if (!highlighter) highlighter = new (/** @type {any} */ (Highlighter))();
    return highlighter;
  };
  const popup = () => {
    if (!floating) {
      const frame = new ResultFrame(ZD_WS_FRAME_SRC);
      frame.onToggleLock = () => toggleLock();
      floating = frame;
    }
    return floating;
  };
  const toggleLock = () => {
    if (!floating) return;
    marker().toggleLock();
    floating.toggleLock();
  };
  const invalidate = () => {
    hover.pendingMouse = null;
    tasks.invalidate();
    hover.oldWord = null;
  };
  const hideResult = () => {
    if (highlighter) highlighter.off();
    if (floating) floating.hide();
  };
  /** Where a lookup from `area` shows: its own Dictionary tile, an open one on screen, or null (floating). @param {Element} area */
  const dockFor = (area) => {
    const section = area.closest('.zd-ws-tile');
    for (const dock of docks) if (dock.section === section) return dock;
    for (const dock of docks) if (dock.open() && zdWsOnScreen(win, dock.frame.element)) return dock;
    return null;
  };
  const firstDialect = () => {
    for (const dock of docks) return dock.dialect();
    return 'hanoi';
  };

  /**
   * Looks up the word at `mouse` (viewport coordinates) when it is inside a pointable element, as
   * the demo page's hover does; true when nothing more is to be done, false when a newer point took
   * over or nothing was found.
   * @param {{x: number, y: number}} mouse
   */
  async function point(mouse) {
    if (!docks.size) return true;
    if (floating && floating.locked) return true;
    if (highlighter && highlighter.highlights.length && mouseInRects(mouse, highlighter.highlights)) return true;
    const origin = /** @type {ZdWsOrigin | null} */ (getWordAndContext(mouse));
    const element = document.elementFromPoint(mouse.x, mouse.y);
    const area = element ? element.closest(ZD_WS_POINT) : null;
    if (!origin || !origin.word || !element || !area || !area.contains(origin.node)) {
      invalidate();
      hideResult();
      return true;
    }
    hideResult();
    if (Array.from(element.childNodes).indexOf(origin.node) === -1) {
      invalidate();
      return true;
    }
    if (origin.word === hover.oldWord) return true;
    hover.oldWord = origin.word;
    const task = tasks.begin();
    const isCurrent = () => tasks.isCurrent(task);
    const state = await (current || install(false));
    if (!isCurrent()) return false;
    if (state.state === zdDictionaryRuntime.STATES.UNAVAILABLE) {
      hover.oldWord = null;
      return false;
    }
    try {
      const found = await zdWsFindEntries(db, origin, isCurrent);
      if (!found) {
        if (isCurrent()) hover.oldWord = null;
        return false;
      }
      const dock = dockFor(area);
      if (dock) {
        marker().on(origin.node, origin.begin, found.words);
        await dock.frame.populate(found.results, dock.dialect());
        if (!isCurrent()) return false;
        dock.shown(found.results);
      } else {
        const frame = popup();
        frame.dialect = firstDialect();
        await frame.inject();
        if (!isCurrent()) return false;
        marker().on(origin.node, origin.begin, found.words);
        await frame.populate(found.results);
        if (!isCurrent()) return false;
        if (marker().highlights.length) await frame.show(marker().highlights[0]);
      }
      win.setTimeout(() => {
        if (isCurrent()) hover.oldWord = null;
      }, 500);
      return true;
    } catch (error) {
      if (isCurrent()) hover.oldWord = null;
      console.error('Workspace: dictionary lookup failed.', error);
      return false;
    }
  }

  // Pointing, by delegation on the board: mouse moves are coalesced to one lookup per frame (only the
  // latest point is kept); touch and pen look up on the tap, as on the demo page.
  const root = options.root;
  root.addEventListener('mousemove', (event) => {
    if (!docks.size) return;
    const target = /** @type {Element} */ (event.target);
    if (!target.closest || !target.closest(ZD_WS_POINT)) return;
    const mouse = {x: event.clientX, y: event.clientY};
    if (typeof win.requestAnimationFrame !== 'function') {
      point(mouse);
      return;
    }
    hover.pendingMouse = mouse;
    if (hover.pendingFrame) return;
    hover.pendingFrame = win.requestAnimationFrame(() => {
      const latest = hover.pendingMouse;
      hover.pendingFrame = 0;
      hover.pendingMouse = null;
      if (latest) point(latest);
    });
  });
  root.addEventListener('pointerup', (event) => {
    if (!docks.size || event.pointerType === 'mouse') return;
    const target = /** @type {Element} */ (event.target);
    if (target.closest && target.closest(ZD_WS_POINT)) point({x: event.clientX, y: event.clientY});
  });
  root.addEventListener('mouseout', (event) => {
    const target = /** @type {Element} */ (event.target);
    const next = /** @type {Element | null} */ (event.relatedTarget);
    const area = target.closest ? target.closest(ZD_WS_POINT) : null;
    if (area && !(next && area.contains(next))) {
      invalidate();
      hideResult();
    }
  });
  // A scroll or resize moves the words away from the marks drawn over them.
  const away = () => {
    invalidate();
    hideResult();
    if (highlighter) highlighter.resize();
  };
  win.addEventListener('resize', away);
  document.addEventListener('scroll', () => { invalidate(); hideResult(); }, true);
  // Shift pins the floating popup, as on the demo page; not while typing (capitals).
  win.addEventListener('keydown', (event) => {
    if (event.key !== 'Shift' || !floating) return;
    const target = /** @type {Element | null} */ (event.target);
    if (target && target.closest && target.closest('textarea, input, select, [contenteditable="true"]')) return;
    toggleLock();
  });

  return {
    /** Starts the install (once); the promise settles with its outcome, never rejects. */
    ensure: () => current || install(false),
    /** Installs again from the files (Retry). */
    retry: () => install(true),
    /** @param {(readiness: ZdWsReadiness | null, busy: boolean) => void} listener */
    subscribe(listener) {
      listeners.add(listener);
      listener(readiness, busy);
      return () => { listeners.delete(listener); };
    },
    /** @param {ZdWsDock} dock */
    addDock(dock) {
      docks.add(dock);
      return () => {
        docks.delete(dock);
        if (!docks.size) {
          invalidate();
          hideResult();
        }
      };
    },
    point,
    get docks() { return docks.size; },
    get floating() { return floating; },
    get highlighter() { return highlighter; }
  };
}

const zdWsDictionary = {
  ENTRIES_SCHEMA: ZD_WS_ENTRIES_SCHEMA,
  FRAME_SRC: ZD_WS_FRAME_SRC,
  POINT: ZD_WS_POINT,
  create: zdWsCreateDictionary,
  dockFrame: zdWsDockFrame,
  findEntries: zdWsFindEntries,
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
