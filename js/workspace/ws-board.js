'use strict';

// The Workspace board (docs/2026-12-19-free-layout-shell-plan.md, Phase 1): boots workspace.html,
// keeps the state (the saved workspace, the shared texts A and B, Arrange mode), renders the tiles of the
// current layout in layout order, each with its panes (one per tab, Phase 3, each widget mounted once and
// kept while its tab is hidden), and answers the top bar (presets, Add, Arrange, Layout, Classic),
// the tiles' buttons and keys, export and import. Every change goes through a pure reducer of
// ws-layout.js, is saved to this browser, re-rendered and announced in the polite live region.
// Classic is one tap away: the Classic link is always in the bar and opens the Classic page of the
// tile last focused. A plain script: ws-shell.js (loaded next) calls these functions, and the tests
// load both into a jsdom window.

/** @typedef {import('./ws-layout').ZdWsLayout} ZdWsLayout */
/** @typedef {import('./ws-layout').ZdWsTile} ZdWsTile */
/** @typedef {import('./ws-layout').ZdWsPane} ZdWsPane */
/** @typedef {import('./ws-layout').ZdWsWorkspace} ZdWsWorkspace */
/** @typedef {import('./ws-widgets').ZdWsWidget} ZdWsWidget */
/** @typedef {import('./ws-widgets').ZdWsInstance} ZdWsInstance */
/** @typedef {{pane: ZdWsPane, widget: ZdWsWidget, body: HTMLElement, instance: ZdWsInstance | null}} ZdWsPaneEntry */
/** @typedef {{tile: ZdWsTile, parts: import('./ws-tiles').ZdWsTileParts, panes: Map<string, ZdWsPaneEntry>}} ZdWsEntry */
/**
 * @typedef {{
 *   win: Window, document: Document, storage: Storage | null, specs: import('./ws-layout').ZdWsSpecs,
 *   workspace: ZdWsWorkspace, texts: Record<string, string>, arranging: boolean, openPanel: string | null,
 *   entries: Map<string, ZdWsEntry>, loader: ReturnType<typeof import('./ws-widgets').createLoader>,
 *   lastTile: string | null, textTimer: number | undefined, drawPending: boolean,
 *   pronCache: Map<string, import('./ws-widgets').ZdWsGuide | null>,
 *   homophoneCache: Map<string, import('./ws-widgets').ZdWsHomophoneSets | null>,
 *   savingWarned: boolean, el: Record<string, HTMLElement>, dragging: string | null, lastField: HTMLTextAreaElement | null,
 *   palette: {open: () => void, close: (refocus: boolean) => void, isOpen: boolean} | null,
 *   data: ReturnType<typeof import('./ws-data').create>,
 *   dictionary: ReturnType<typeof import('./ws-dictionary').create> | null,
 *   dictionaryOptions: Record<string, unknown>
 * }} ZdWsBoard
 */

// Typing re-renders every tile, so the shared text is debounced as on the Classic generators.
const ZD_WS_TEXT_DELAY = 100;
const ZD_WS_GLIDE_MS = 180;
const ZD_WS_ELEMENT_IDS = [
  'board',
  'presets',
  'add',
  'tray',
  'arrange',
  'layout',
  'layout-menu',
  'import-file',
  'classic',
  'notice',
  'notice-text',
  'live',
  'hint',
  'empty',
  'find',
  'palette',
  'name-form',
  'name-input',
  'name-label',
  'name-error',
  'name-submit',
];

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
  board.win.setTimeout(() => {
    live.textContent = message;
  }, 30);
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
    zdWsNotice(
      board,
      'This browser is not keeping layouts (storage is blocked), so changes last until you leave the page.'
    );
  }
  return saved;
}

// Results kept per text: the two texts (A, B) and the ones just typed over.
const ZD_WS_CACHE_SIZE = 4;

/**
 * `compute(text)` once per text for every tile (null, uncached, while the engines are not loaded), in a
 * small cache that forgets the oldest text.
 * @template T @param {Map<string, T | null>} cache @param {string} text @param {(engines: NonNullable<ReturnType<typeof zdWorkspace.widgets.engines>>) => T} compute
 */
function zdWsCached(cache, text, compute) {
  if (cache.has(text)) return /** @type {T | null} */ (cache.get(text));
  const engines = zdWorkspace.widgets.engines();
  if (!engines) return null;
  const value = compute(engines);
  cache.set(text, value);
  if (cache.size > ZD_WS_CACHE_SIZE) cache.delete(/** @type {string} */ (cache.keys().next().value));
  return value;
}

/** The engines' answer for `text`, computed once per text for every tile. @param {ZdWsBoard} board @param {string} text */
function zdWsPron(board, text) {
  return zdWsCached(board.pronCache, text, (engines) => engines.guide(text));
}

/** Homophones of `text` (only computed when a Homophones tile asks), once per text. @param {ZdWsBoard} board @param {string} text */
function zdWsHomophones(board, text) {
  return zdWsCached(board.homophoneCache, text, (engines) => engines.homophones(text, 10000));
}

/** True when a tile of the current layout reads or edits Text B (the board then names Text A and B). @param {ZdWsBoard} board */
function zdWsTwoTexts(board) {
  return zdWsLayoutNow(board).tiles.some((tile) =>
    zdWorkspace.layout.panes(tile).some((pane) => pane.params.source === 'b')
  );
}

/** The text a pane reads or edits ('a' or 'b'). @param {ZdWsPane} pane */
function zdWsSourceOf(pane) {
  return pane.params.source === 'b' ? 'b' : 'a';
}

/** Draws the tone contours once after the tiles of this frame have rendered. @param {ZdWsBoard} board */
function zdWsRequestDraw(board) {
  if (board.drawPending) return;
  board.drawPending = true;
  const later =
    typeof board.win.requestAnimationFrame === 'function'
      ? (/** @type {() => void} */ fn) => board.win.requestAnimationFrame(fn)
      : (/** @type {() => void} */ fn) => board.win.setTimeout(fn, 0);
  later(() => {
    board.drawPending = false;
    const engines = zdWorkspace.widgets.engines();
    if (!engines) return;
    try {
      engines.draw(board.el.board);
    } catch (error) {
      // The readings stay readable without their contours.
      console.warn('Workspace: tone contours were not drawn.', error);
    }
  });
}

/** Every mounted pane of the board. @param {ZdWsBoard} board */
function zdWsPaneEntries(board) {
  return Array.from(board.entries.values()).flatMap((entry) => Array.from(entry.panes.values()));
}

/** Sets text `source` (A or B); every tile re-renders once typing pauses. @param {ZdWsBoard} board @param {string} source @param {string} value */
function zdWsSetText(board, source, value) {
  board.texts[source] = value;
  board.win.clearTimeout(board.textTimer);
  board.textTimer = board.win.setTimeout(() => {
    for (const pane of zdWsPaneEntries(board)) if (pane.instance) pane.instance.update({ type: 'text' });
  }, ZD_WS_TEXT_DELAY);
}

/** @param {ZdWsBoard} board @param {ZdWsEntry} entry @param {ZdWsPaneEntry} paneEntry @returns {import('./ws-widgets').ZdWsContext} */
function zdWsContext(board, entry, paneEntry) {
  return {
    document: board.document,
    get params() {
      // Settings left out at their default (Text A) read as that default.
      const defaults = Object.fromEntries(
        Object.entries(paneEntry.widget.params || {}).map(([name, param]) => [name, param.default])
      );
      return { ...defaults, ...paneEntry.pane.params };
    },
    text: () => board.texts[zdWsSourceOf(paneEntry.pane)] || '',
    setText: (value) => zdWsSetText(board, zdWsSourceOf(paneEntry.pane), value),
    lookUp: (field) => zdWsKeyLookup(board, field),
    pron: (text) => zdWsPron(board, text),
    homophones: (text) => zdWsHomophones(board, text),
    format: (text, homophones) => {
      const engines = zdWorkspace.widgets.engines();
      return engines ? engines.format(text, homophones) : homophones;
    },
    requestDraw: () => zdWsRequestDraw(board),
    announce: (message) => zdWsAnnounce(board, message),
    section: entry.parts.section,
    pane: paneEntry.body,
    dictionary: () => zdWsDictionaryService(board),
    guidePage: () => board.data.guidePage(),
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
      ...board.dictionaryOptions,
      load: (url) => board.data.load(url),
      root: board.el.board,
    });
  }
  return board.dictionary;
}

/** A status line (and a Retry button after a failure) in a pane whose scripts are not loaded. @param {ZdWsPaneEntry} entry @param {boolean} failed */
function zdWsShowLoading(entry, failed) {
  const body = entry.body;
  const document = body.ownerDocument;
  body.textContent = '';
  const line = document.createElement('p');
  line.className = failed ? 'zd-ws-hint zd-ws-error' : 'zd-ws-hint';
  line.setAttribute('role', 'status');
  const names = /** @type {Record<string, string>} */ (zdWorkspace.widgets.GROUP_NAMES);
  const name = names[entry.widget.group || ''] || 'this tile';
  line.textContent = failed
    ? `${name.charAt(0).toUpperCase()}${name.slice(1)} could not be loaded.`
    : `Loading ${name}…`;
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

/** Loads a script group, then mounts the panes that waited for it. @param {ZdWsBoard} board @param {string} group */
function zdWsLoadGroup(board, group) {
  const waiting = () =>
    Array.from(board.entries.values())
      .flatMap((entry) => Array.from(entry.panes.values(), (pane) => ({ entry, pane })))
      .filter(({ pane }) => pane.widget.group === group && !pane.instance);
  for (const { pane } of waiting()) zdWsShowLoading(pane, false);
  return board.loader.load(group).then(
    () => {
      for (const { entry, pane } of waiting()) zdWsMountPane(board, entry, pane);
      zdWsRequestDraw(board);
    },
    () => {
      for (const { pane } of waiting()) zdWsShowLoading(pane, true);
    }
  );
}

/** Mounts a pane's widget, or waits for its script group first. @param {ZdWsBoard} board @param {ZdWsEntry} entry @param {ZdWsPaneEntry} pane */
function zdWsMountPane(board, entry, pane) {
  const group = pane.widget.group;
  if (group && !board.loader.loaded(group)) {
    zdWsLoadGroup(board, group);
    return;
  }
  pane.body.textContent = '';
  pane.instance = pane.widget.mount(pane.body, zdWsContext(board, entry, pane));
}

/** @param {ZdWsPaneEntry} pane */
function zdWsUnmountPane(pane) {
  if (pane.instance) pane.instance.unmount();
  pane.instance = null;
  pane.body.remove();
}

/** @param {ZdWsBoard} board @param {ZdWsEntry} entry */
function zdWsUnmountEntry(board, entry) {
  for (const pane of entry.panes.values()) zdWsUnmountPane(pane);
  entry.panes.clear();
  entry.parts.section.remove();
  board.entries.delete(entry.tile.id);
}

/** A new entry (its section built; its panes come from zdWsSyncPanes) for `tile`. @param {ZdWsBoard} board @param {ZdWsTile} tile */
function zdWsCreateEntry(board, tile) {
  const shown = zdWorkspace.layout.activePane(tile);
  const parts = zdWorkspace.tiles.build(
    board.document,
    tile,
    /** @type {ZdWsWidget} */ (zdWorkspace.widgets.get(shown.widget))
  );
  /** @type {ZdWsEntry} */
  const entry = { tile, parts, panes: new Map() };
  board.entries.set(tile.id, entry);
  return entry;
}

/**
 * Brings a tile's panes in step with its tabs: drops panes that left, mounts new ones (a pane whose widget
 * changed, when the tile's own pane was unstacked, is mounted afresh), tells those whose settings changed,
 * and keeps the bodies in tab order. A shown pane that was hidden redraws its contours.
 * @param {ZdWsBoard} board @param {ZdWsEntry} entry @param {ZdWsTile} tile
 */
function zdWsSyncPanes(board, entry, tile) {
  const panes = zdWorkspace.layout.panes(tile);
  const ids = new Set(panes.map((pane) => pane.id));
  for (const [id, pane] of Array.from(entry.panes)) {
    const now = panes.find((one) => one.id === id);
    if (!ids.has(id) || !now || now.widget !== pane.pane.widget) {
      zdWsUnmountPane(pane);
      entry.panes.delete(id);
    }
  }
  const body = entry.parts.body;
  panes.forEach((pane, index) => {
    let known = entry.panes.get(pane.id);
    const changed = known && JSON.stringify(known.pane.params) !== JSON.stringify(pane.params);
    if (!known) {
      known = {
        pane,
        widget: /** @type {ZdWsWidget} */ (zdWorkspace.widgets.get(pane.widget)),
        body: zdWorkspace.tiles.buildPane(board.document, pane),
        instance: null,
      };
      entry.panes.set(pane.id, known);
    }
    known.pane = pane;
    if (body.children[index] !== known.body) body.insertBefore(known.body, body.children[index] || null);
    if (!known.instance && !known.body.childNodes.length) zdWsMountPane(board, entry, known);
    else if (changed && known.instance) known.instance.update({ type: 'params' });
  });
}

/** The pane a tile's entry shows. @param {ZdWsEntry} entry */
function zdWsShownPane(entry) {
  const pane = zdWorkspace.layout.activePane(entry.tile);
  return /** @type {ZdWsPaneEntry} */ (entry.panes.get(pane.id));
}

/** Brings every tile's markup in step with the board state. @param {ZdWsBoard} board */
function zdWsRefreshAll(board) {
  const tiles = zdWsLayoutNow(board).tiles;
  const twoTexts = zdWsTwoTexts(board);
  const widget = (/** @type {string} */ id) => /** @type {ZdWsWidget} */ (zdWorkspace.widgets.get(id));
  tiles.forEach((tile, index) => {
    const entry = /** @type {ZdWsEntry} */ (board.entries.get(tile.id));
    const next = tiles[index + 1];
    zdWorkspace.tiles.refresh(entry.parts, tile, {
      index,
      count: tiles.length,
      open: board.openPanel === tile.id,
      arranging: board.arranging,
      columns: zdWorkspace.layout.MAX_COLUMNS,
      rows: zdWorkspace.layout.MAX_ROWS,
      widget,
      twoTexts,
      min: zdWorkspace.layout.tileMin(tile, board.specs),
      maxTabs: zdWorkspace.layout.MAX_TABS,
      nextPanes: next ? zdWorkspace.layout.panes(next).length : 0,
    });
  });
  board.el.empty.hidden = tiles.length > 0;
  zdWsRefreshReadingRail(board);
  zdWsRefreshSourceDock(board);
  board.el.board.classList.toggle(
    'has-dictionary',
    tiles.some((tile) =>
      zdWorkspace.layout.panes(tile).some((pane) => ['dictionary', 'glyph-galaxy'].includes(pane.widget))
    )
  );
}

/** Slides each moved tile from where it was (and fades new ones in), if motion is welcome. @param {ZdWsBoard} board @param {Map<string, DOMRect>} before */
function zdWsGlide(board, before) {
  if (!zdWsMotionOk(board.win)) return;
  for (const [id, entry] of board.entries) {
    const section = entry.parts.section;
    // The tile under the pointer follows it (ws-drag.js); only the others glide.
    if (typeof section.animate !== 'function' || id === board.dragging) continue;
    const old = before.get(id);
    const now = section.getBoundingClientRect();
    if (!old) {
      section.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ZD_WS_GLIDE_MS, easing: 'ease-out' });
    } else if (old.left !== now.left || old.top !== now.top) {
      section.animate(
        [{ transform: `translate(${old.left - now.left}px, ${old.top - now.top}px)` }, { transform: 'none' }],
        { duration: ZD_WS_GLIDE_MS, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' }
      );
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
    const entry = board.entries.get(tile.id) || zdWsCreateEntry(board, tile);
    entry.tile = tile;
    if (container.children[index] !== entry.parts.section)
      container.insertBefore(entry.parts.section, container.children[index] || null);
    zdWsSyncPanes(board, entry, tile);
  });
  zdWsRefreshAll(board);
  const focusable = /** @type {HTMLElement | null} */ (active);
  if (
    focusable &&
    focusable !== board.document.activeElement &&
    focusable.isConnected &&
    typeof focusable.focus === 'function'
  )
    focusable.focus({ preventScroll: true });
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

/** The name of the pane tile `id` shows ("Reading (Sài Gòn)"). @param {ZdWsBoard} board @param {string} id */
function zdWsTileNameById(board, id) {
  const entry = board.entries.get(id);
  const pane = entry ? zdWsShownPane(entry) : null;
  return pane ? zdWorkspace.tiles.name(pane.pane, pane.widget, zdWsTwoTexts(board)) : 'Tile';
}

/** Focuses `element`, or the tile itself when it can no longer take focus (a disabled button). @param {ZdWsBoard} board @param {string} id @param {string} [action] */
function zdWsFocusTile(board, id, action) {
  const entry = board.entries.get(id);
  if (!entry) return;
  const button = action
    ? /** @type {HTMLButtonElement | null} */ (entry.parts.section.querySelector(`[data-zd-ws-action="${action}"]`))
    : null;
  if (button && !button.disabled && !button.closest('[hidden]')) button.focus({ preventScroll: true });
  else entry.parts.section.focus({ preventScroll: true });
}

const ZD_WS_READING_RAIL_KEY = 'zoopdogWorkspaceReadingRail';
const ZD_WS_SOURCE_DOCK_KEY = 'zoopdogWorkspaceSourceDock';

/** Install the presentation switch without changing the board model. @param {ZdWsBoard} board @param {boolean} reset */
function zdWsInitBoardPresentations(board, reset) {
  const { document, el, storage } = board;
  const root = document.documentElement;
  try {
    if (reset) {
      storage?.removeItem(ZD_WS_READING_RAIL_KEY);
      storage?.removeItem(ZD_WS_SOURCE_DOCK_KEY);
    } else if (storage?.getItem(ZD_WS_SOURCE_DOCK_KEY) === 'on') root.classList.add('zd-ws-source-dock');
    else if (storage?.getItem(ZD_WS_READING_RAIL_KEY) === 'on') root.classList.add('zd-ws-reading-rail');
  } catch {
    /* Storage does not determine whether the current page can use the view. */
  }
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'zd-ws-menu-item';
  toggle.id = 'zd-ws-reading-rail-toggle';
  toggle.textContent = 'Reading Rail';
  toggle.title = 'Switch between the board grid and a reading column with a tile index';
  toggle.setAttribute('aria-pressed', String(root.classList.contains('zd-ws-reading-rail')));
  const dock = document.createElement('button');
  dock.type = 'button';
  dock.className = 'zd-ws-menu-item';
  dock.id = 'zd-ws-source-dock-toggle';
  dock.textContent = 'Source Dock';
  dock.title = 'Keep the first expanded Text tile beside the results on a wide screen';
  dock.setAttribute('aria-pressed', String(root.classList.contains('zd-ws-source-dock')));
  el['layout-menu'].querySelector('[data-zd-ws-command="reset"]')?.before(toggle, dock);

  const nav = document.createElement('nav');
  nav.id = 'zd-ws-reading-rail-index';
  nav.className = 'zd-ws-reading-rail-index';
  nav.setAttribute('aria-labelledby', 'zd-ws-reading-rail-heading');
  nav.hidden = true;
  const heading = document.createElement('h2');
  heading.id = 'zd-ws-reading-rail-heading';
  heading.textContent = 'Jump to tile';
  nav.append(heading, document.createElement('ol'));
  el.board.before(nav);

  /** @param {'rail' | 'dock'} choice */
  function choose(choice) {
    const rail = choice === 'rail' && !root.classList.contains('zd-ws-reading-rail');
    const source = choice === 'dock' && !root.classList.contains('zd-ws-source-dock');
    root.classList.toggle('zd-ws-reading-rail', rail);
    root.classList.toggle('zd-ws-source-dock', source);
    toggle.setAttribute('aria-pressed', String(rail));
    dock.setAttribute('aria-pressed', String(source));
    try {
      if (rail) storage?.setItem(ZD_WS_READING_RAIL_KEY, 'on');
      else storage?.removeItem(ZD_WS_READING_RAIL_KEY);
      if (source) storage?.setItem(ZD_WS_SOURCE_DOCK_KEY, 'on');
      else storage?.removeItem(ZD_WS_SOURCE_DOCK_KEY);
    } catch {
      /* Keep the view for this session even if saving fails. */
    }
    zdWsRefreshReadingRail(board);
    const docked = zdWsRefreshSourceDock(board);
    zdWsRequestDraw(board);
    zdWsSetPopover(board, 'layout-menu', false);
    el.layout.focus({ preventScroll: true });
    zdWsAnnounce(
      board,
      rail
        ? 'Reading Rail selected.'
        : source
          ? docked
            ? 'Source Dock selected.'
            : 'Source Dock selected. Put an expanded Text tile first, followed by your results.'
          : 'Board grid selected.'
    );
  }
  toggle.addEventListener('click', () => choose('rail'));
  dock.addEventListener('click', () => choose('dock'));
  nav.addEventListener('click', (event) => {
    const button = /** @type {Element} */ (event.target).closest('button[data-tile]');
    const id = button?.getAttribute('data-tile');
    const section = id ? board.entries.get(id)?.parts.section : null;
    if (!section) return;
    section.focus({ preventScroll: true });
    section.scrollIntoView?.({ block: 'start' });
  });
}

/** Keep the index in the real tile order, without re-creating existing controls or tiles. @param {ZdWsBoard} board */
function zdWsRefreshReadingRail(board) {
  const nav = board.document.getElementById('zd-ws-reading-rail-index');
  if (!nav) return;
  const tiles = zdWsLayoutNow(board).tiles;
  nav.hidden =
    !tiles.length || board.arranging || !board.document.documentElement.classList.contains('zd-ws-reading-rail');
  if (nav.hidden) return;
  const list = /** @type {HTMLOListElement} */ (nav.querySelector('ol'));
  const old = new Map(Array.from(list.children, (item) => [item.getAttribute('data-tile'), item]));
  tiles.forEach((tile, i) => {
    let item = old.get(tile.id);
    if (!item) {
      item = board.document.createElement('li');
      item.setAttribute('data-tile', tile.id);
      const button = board.document.createElement('button');
      button.type = 'button';
      button.setAttribute('data-tile', tile.id);
      item.appendChild(button);
    }
    old.delete(tile.id);
    const button = /** @type {HTMLButtonElement} */ (item.firstElementChild);
    const name = zdWsTileNameById(board, tile.id);
    if (button.textContent !== name) button.textContent = name;
    if (list.children[i] !== item) list.insertBefore(item, list.children[i] || null);
  });
  for (const item of old.values()) item.remove();
}

/**
 * Dock only the first expanded Text tile, keeping DOM, keyboard and visual order aligned.
 * A stacked first tile is a source only while its visible tab is Text.
 * @param {ZdWsBoard} board
 */
function zdWsRefreshSourceDock(board) {
  const tiles = zdWsLayoutNow(board).tiles;
  const first = tiles[0];
  const active = board.document.documentElement.classList.contains('zd-ws-source-dock');
  const dock =
    active &&
    !board.arranging &&
    tiles.length > 1 &&
    !!first &&
    !first.collapsed &&
    zdWorkspace.layout.activePane(first).widget === 'text';
  board.el.board.classList.toggle('has-source-dock', dock);
  if (dock) board.el.board.style.setProperty('--zd-ws-source-rows', String(tiles.length - 1));
  else board.el.board.style.removeProperty('--zd-ws-source-rows');
  return dock;
}
