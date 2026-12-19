'use strict';

// The Workspace board (docs/2026-12-19-free-layout-shell-plan.md, Phase 1): boots workspace.html,
// keeps the state (the saved workspace, the one shared text, Arrange mode), renders the tiles of the
// current preset in layout order, and answers the top bar (presets, Add, Arrange, Layout, Classic),
// the tiles' buttons and keys, export and import. Every change goes through a pure reducer of
// ws-layout.js, is saved to this browser, re-rendered and announced in the polite live region.
// Classic is one tap away: the Classic link is always in the bar and opens the Classic page of the
// tile last focused. A plain script: ws-shell.js (loaded next) calls these functions, and the tests
// load both into a jsdom window.

/** @typedef {import('./ws-layout').ZdWsLayout} ZdWsLayout */
/** @typedef {import('./ws-layout').ZdWsTile} ZdWsTile */
/** @typedef {import('./ws-layout').ZdWsWorkspace} ZdWsWorkspace */
/** @typedef {import('./ws-widgets').ZdWsWidget} ZdWsWidget */
/** @typedef {import('./ws-widgets').ZdWsInstance} ZdWsInstance */
/** @typedef {{tile: ZdWsTile, widget: ZdWsWidget, parts: import('./ws-tiles').ZdWsTileParts, instance: ZdWsInstance | null}} ZdWsEntry */
/**
 * @typedef {{
 *   win: Window, document: Document, storage: Storage | null, specs: import('./ws-layout').ZdWsSpecs,
 *   workspace: ZdWsWorkspace, text: string, arranging: boolean, openPanel: string | null,
 *   entries: Map<string, ZdWsEntry>, loader: ReturnType<typeof import('./ws-widgets').createLoader>,
 *   lastTile: string | null, textTimer: number | undefined, drawPending: boolean,
 *   pronCache: {text: string, value: import('./ws-widgets').ZdWsGuide | null} | null,
 *   homophoneCache: {text: string, value: import('./ws-widgets').ZdWsHomophoneSets | null} | null,
 *   savingWarned: boolean, el: Record<string, HTMLElement>,
 *   data: ReturnType<typeof import('./ws-data').create>,
 *   dictionary: ReturnType<typeof import('./ws-dictionary').create> | null,
 *   dictionaryOptions: Record<string, unknown>
 * }} ZdWsBoard
 */

// Typing re-renders every tile, so the shared text is debounced as on the Classic generators.
const ZD_WS_TEXT_DELAY = 100;
const ZD_WS_GLIDE_MS = 180;
const ZD_WS_ELEMENT_IDS = ['board', 'presets', 'add', 'tray', 'arrange', 'layout', 'layout-menu', 'import-file',
  'classic', 'notice', 'notice-text', 'live', 'hint', 'empty'];

/** `window.localStorage`, or null where reading it throws (blocked storage). @param {Window} win */
function zdWsStorage(win) {
  try {
    return win.localStorage;
  } catch (error) {
    return null;
  }
}

/** True unless the reader asked for less motion. @param {Window} win */
function zdWsMotionOk(win) {
  return typeof win.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: no-preference)').matches;
}

/** @param {ZdWsBoard} board */
function zdWsLayoutNow(board) {
  return board.workspace.layouts[board.workspace.current];
}

/** Says `message` in the polite live region (cleared first, so a repeat is read again). @param {ZdWsBoard} board @param {string} message */
function zdWsAnnounce(board, message) {
  const live = board.el.live;
  live.textContent = '';
  board.win.setTimeout(() => { live.textContent = message; }, 30);
}

/** Shows (or, with '', hides) the notice under the bar. @param {ZdWsBoard} board @param {string} message */
function zdWsNotice(board, message) {
  board.el['notice-text'].textContent = message;
  board.el.notice.hidden = !message;
}

/** Saves the workspace; warns once when this browser will not keep it. @param {ZdWsBoard} board */
function zdWsSave(board) {
  const saved = zdWorkspace.layout.write(board.storage, board.workspace);
  if (!saved && !board.savingWarned) {
    board.savingWarned = true;
    zdWsNotice(board, 'This browser is not keeping layouts (storage is blocked), so changes last until you leave the page.');
  }
  return saved;
}

/** The engines' answer for `text`, computed once per text for every tile. @param {ZdWsBoard} board @param {string} text */
function zdWsPron(board, text) {
  let cache = board.pronCache;
  if (!cache || cache.text !== text) {
    const engines = zdWorkspace.widgets.engines();
    cache = board.pronCache = {text, value: engines ? engines.guide(text) : null};
  }
  return cache.value;
}

/** Homophones of `text` (only computed when a Homophones tile asks), once per text. @param {ZdWsBoard} board @param {string} text */
function zdWsHomophones(board, text) {
  let cache = board.homophoneCache;
  if (!cache || cache.text !== text) {
    const engines = zdWorkspace.widgets.engines();
    cache = board.homophoneCache = {text, value: engines ? engines.homophones(text, 10000) : null};
  }
  return cache.value;
}

/** Draws the tone contours once after the tiles of this frame have rendered. @param {ZdWsBoard} board */
function zdWsRequestDraw(board) {
  if (board.drawPending) return;
  board.drawPending = true;
  const later = typeof board.win.requestAnimationFrame === 'function'
    ? (/** @type {() => void} */ fn) => board.win.requestAnimationFrame(fn)
    : (/** @type {() => void} */ fn) => board.win.setTimeout(fn, 0);
  later(() => {
    board.drawPending = false;
    const engines = zdWorkspace.widgets.engines();
    if (!engines) return;
    try {
      engines.draw();
    } catch (error) {
      // The readings stay readable without their contours.
      console.warn('Workspace: tone contours were not drawn.', error);
    }
  });
}

/** Sets the shared text; every tile re-renders once typing pauses. @param {ZdWsBoard} board @param {string} value */
function zdWsSetText(board, value) {
  board.text = value;
  board.win.clearTimeout(board.textTimer);
  board.textTimer = board.win.setTimeout(() => {
    for (const entry of board.entries.values()) if (entry.instance) entry.instance.update({type: 'text'});
  }, ZD_WS_TEXT_DELAY);
}

/** @param {ZdWsBoard} board @param {ZdWsEntry} entry @returns {import('./ws-widgets').ZdWsContext} */
function zdWsContext(board, entry) {
  return {
    document: board.document,
    get params() { return entry.tile.params; },
    text: () => board.text,
    setText: (value) => zdWsSetText(board, value),
    pron: (text) => zdWsPron(board, text),
    homophones: (text) => zdWsHomophones(board, text),
    format: (text, homophones) => {
      const engines = zdWorkspace.widgets.engines();
      return engines ? engines.format(text, homophones) : homophones;
    },
    requestDraw: () => zdWsRequestDraw(board),
    announce: (message) => zdWsAnnounce(board, message),
    section: entry.parts.section,
    dictionary: () => zdWsDictionaryService(board),
    guidePage: () => board.data.guidePage()
  };
}

/**
 * The board's one dictionary service (ws-dictionary.js), made when the first Dictionary tile mounts:
 * the `dictionary` script group has run by then. Pointing works anywhere on the board.
 * @param {ZdWsBoard} board
 */
function zdWsDictionaryService(board) {
  if (!board.dictionary) {
    board.dictionary = zdWorkspace.dictionary.create(board.win, {
      ...board.dictionaryOptions, load: (url) => board.data.load(url), root: board.el.board
    });
  }
  return board.dictionary;
}

/** A status line (and a Retry button after a failure) in a tile whose scripts are not loaded. @param {ZdWsEntry} entry @param {boolean} failed */
function zdWsShowLoading(entry, failed) {
  const body = entry.parts.body;
  const document = body.ownerDocument;
  body.textContent = '';
  const line = document.createElement('p');
  line.className = failed ? 'zd-ws-hint zd-ws-error' : 'zd-ws-hint';
  line.setAttribute('role', 'status');
  const names = /** @type {Record<string, string>} */ (zdWorkspace.widgets.GROUP_NAMES);
  const name = names[entry.widget.group || ''] || 'this tile';
  line.textContent = failed ? `${name.charAt(0).toUpperCase()}${name.slice(1)} could not be loaded.` : `Loading ${name}…`;
  body.appendChild(line);
  if (failed) {
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'zd-ws-button';
    retry.dataset.zdWsAction = 'retry';
    retry.textContent = 'Retry';
    body.appendChild(retry);
  }
}

/** Loads a script group, then mounts the tiles that waited for it. @param {ZdWsBoard} board @param {string} group */
function zdWsLoadGroup(board, group) {
  const waiting = () => Array.from(board.entries.values()).filter((entry) => entry.widget.group === group && !entry.instance);
  for (const entry of waiting()) zdWsShowLoading(entry, false);
  return board.loader.load(group).then(() => {
    for (const entry of waiting()) zdWsMountEntry(board, entry);
  }, () => {
    for (const entry of waiting()) zdWsShowLoading(entry, true);
  });
}

/** Mounts a tile's widget, or waits for its script group first. @param {ZdWsBoard} board @param {ZdWsEntry} entry */
function zdWsMountEntry(board, entry) {
  const group = entry.widget.group;
  if (group && !board.loader.loaded(group)) {
    zdWsLoadGroup(board, group);
    return;
  }
  entry.parts.body.textContent = '';
  entry.instance = entry.widget.mount(entry.parts.body, zdWsContext(board, entry));
}

/** @param {ZdWsBoard} board @param {ZdWsEntry} entry */
function zdWsUnmountEntry(board, entry) {
  if (entry.instance) entry.instance.unmount();
  entry.instance = null;
  entry.parts.section.remove();
  board.entries.delete(entry.tile.id);
}

/** A new entry (built and mounted) for `tile`. @param {ZdWsBoard} board @param {ZdWsTile} tile */
function zdWsCreateEntry(board, tile) {
  const widget = /** @type {ZdWsWidget} */ (zdWorkspace.widgets.get(tile.widget));
  const parts = zdWorkspace.tiles.build(board.document, tile, widget);
  /** @type {ZdWsEntry} */
  const entry = {tile, widget, parts, instance: null};
  board.entries.set(tile.id, entry);
  return entry;
}

/** Brings every tile's markup in step with the board state. @param {ZdWsBoard} board */
function zdWsRefreshAll(board) {
  const tiles = zdWsLayoutNow(board).tiles;
  tiles.forEach((tile, index) => {
    const entry = /** @type {ZdWsEntry} */ (board.entries.get(tile.id));
    zdWorkspace.tiles.refresh(entry.parts, tile, entry.widget, {
      index, count: tiles.length, open: board.openPanel === tile.id, arranging: board.arranging,
      columns: zdWorkspace.layout.MAX_COLUMNS, rows: zdWorkspace.layout.MAX_ROWS
    });
  });
  board.el.empty.hidden = tiles.length > 0;
}

/** Slides each moved tile from where it was (and fades new ones in), if motion is welcome. @param {ZdWsBoard} board @param {Map<string, DOMRect>} before */
function zdWsGlide(board, before) {
  if (!zdWsMotionOk(board.win)) return;
  for (const [id, entry] of board.entries) {
    const section = entry.parts.section;
    if (typeof section.animate !== 'function') continue;
    const old = before.get(id);
    const now = section.getBoundingClientRect();
    if (!old) {
      section.animate([{opacity: 0}, {opacity: 1}], {duration: ZD_WS_GLIDE_MS, easing: 'ease-out'});
    } else if (old.left !== now.left || old.top !== now.top) {
      section.animate([{transform: `translate(${old.left - now.left}px, ${old.top - now.top}px)`}, {transform: 'none'}],
        {duration: ZD_WS_GLIDE_MS, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)'});
    }
  }
}

/** Renders the current layout: removes, creates, updates and orders the tiles; focus stays where it was. @param {ZdWsBoard} board */
function zdWsRender(board) {
  const layout = zdWsLayoutNow(board);
  const container = board.el.board;
  /** @type {Map<string, DOMRect>} */
  const before = new Map();
  for (const [id, entry] of board.entries) before.set(id, entry.parts.section.getBoundingClientRect());
  const active = board.document.activeElement;
  const ids = new Set(layout.tiles.map((tile) => tile.id));
  for (const entry of Array.from(board.entries.values())) if (!ids.has(entry.tile.id)) zdWsUnmountEntry(board, entry);
  layout.tiles.forEach((tile, index) => {
    const known = board.entries.get(tile.id);
    const entry = known || zdWsCreateEntry(board, tile);
    const paramsChanged = known && JSON.stringify(known.tile.params) !== JSON.stringify(tile.params);
    entry.tile = tile;
    if (container.children[index] !== entry.parts.section) container.insertBefore(entry.parts.section, container.children[index] || null);
    if (!known) zdWsMountEntry(board, entry);
    else if (paramsChanged && entry.instance) entry.instance.update({type: 'params'});
  });
  zdWsRefreshAll(board);
  const focusable = /** @type {HTMLElement | null} */ (active);
  if (focusable && focusable !== board.document.activeElement && focusable.isConnected && typeof focusable.focus === 'function') focusable.focus({preventScroll: true});
  zdWsGlide(board, before);
  zdWsRequestDraw(board);
}

/** Drops every tile (a preset switch or an import) and renders the current layout afresh. @param {ZdWsBoard} board */
function zdWsRebuild(board) {
  for (const entry of Array.from(board.entries.values())) zdWsUnmountEntry(board, entry);
  board.openPanel = null;
  board.lastTile = null;
  zdWsRender(board);
  zdWsRefreshBar(board);
}

/** Applies a new layout to the current preset: save, render, announce. False when nothing changed. @param {ZdWsBoard} board @param {ZdWsLayout} layout @param {string} message */
function zdWsCommit(board, layout, message) {
  if (layout === zdWsLayoutNow(board)) return false;
  board.workspace = zdWorkspace.layout.withLayout(board.workspace, layout);
  zdWsSave(board);
  zdWsRender(board);
  if (message) zdWsAnnounce(board, message);
  return true;
}

/** @param {ZdWsBoard} board @param {string} id */
function zdWsTileNameById(board, id) {
  const entry = board.entries.get(id);
  return entry ? zdWorkspace.tiles.name(entry.tile, entry.widget) : 'Tile';
}

/** Focuses `element`, or the tile itself when it can no longer take focus (a disabled button). @param {ZdWsBoard} board @param {string} id @param {string} [action] */
function zdWsFocusTile(board, id, action) {
  const entry = board.entries.get(id);
  if (!entry) return;
  const button = action ? /** @type {HTMLButtonElement | null} */ (entry.parts.section.querySelector(`[data-zd-ws-action="${action}"]`)) : null;
  if (button && !button.disabled && !button.closest('[hidden]')) button.focus({preventScroll: true});
  else entry.parts.section.focus({preventScroll: true});
}

