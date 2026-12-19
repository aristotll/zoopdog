'use strict';

// The Workspace's layout model (docs/2026-12-19-free-layout-shell-plan.md, Phase 1): the built-in
// presets, the saved-layout schema and its normaliser, the pure reducers the board applies (move,
// resize, add, remove, settings, collapse), localStorage read/write and the export file. Nothing
// here touches the DOM; the board (ws-board.js) renders what these functions answer.
//
// A layout is `{tiles: [{id, widget, params, w, h, collapsed?}]}`; tile order is array order, DOM
// order and visual order. The saved value is `{v: 1, current, layouts: {<preset id>: layout}}` under
// localStorage["zoopdogWorkspace"], this browser only, never sent anywhere (like `zoopdogLook`).
// Every reader normalises: unknown version, unknown widget, bad sizes, a throwing storage or a
// broken file give the preset back, never an exception.

/** @typedef {{values: string[], default: string, label?: string, labels?: Record<string, string>}} ZdWsParamSpec */
/** @typedef {{w: number, h: number}} ZdWsSize */
/** @typedef {{id: string, params?: Record<string, ZdWsParamSpec>, size?: {min?: ZdWsSize, default?: ZdWsSize}}} ZdWsWidgetSpec */
/** @typedef {Record<string, ZdWsWidgetSpec>} ZdWsSpecs */
/** @typedef {{id: string, widget: string, params: Record<string, string>, w: number, h: number, collapsed?: boolean}} ZdWsTile */
/** @typedef {{tiles: ZdWsTile[]}} ZdWsLayout */
/** @typedef {{v: number, current: string, layouts: Record<string, ZdWsLayout>}} ZdWsWorkspace */
/** @typedef {'empty' | 'ok' | 'repaired' | 'invalid' | 'unavailable'} ZdWsReadStatus */

const ZD_WS_VERSION = 1;
const ZD_WS_STORAGE_KEY = 'zoopdogWorkspace';
const ZD_WS_FILE_KIND = 'zoopdog-workspace';
const ZD_WS_MAX_COLUMNS = 4;
const ZD_WS_MAX_ROWS = 3;
const ZD_WS_MAX_TILES = 24;
// An exported layout is a few KB; anything far larger is not one of ours.
const ZD_WS_MAX_FILE_BYTES = 200000;
const ZD_WS_TILE_ID = /^[a-z0-9-]{1,40}$/;

/**
 * The built-in presets, in tab order (the default, opened first, is Pronunciation, which downloads no
 * dictionary). Ids are stored in browsers: keep them stable. `sample` is the
 * text the board starts with when that preset opens first (the matching Classic page's sample), and
 * `classic` the Classic page it corresponds to.
 */
const ZD_WS_PRESETS = Object.freeze([
  // Phase 2: the text, the dictionary to point at, a reading and a guide section side by side.
  Object.freeze({
    id: 'reading', label: 'Reading', classic: 'popupdict.html',
    sample: 'Buổi sáng khi thức dậy, ta biết rằng ta có hai mươi bốn giờ trước mặt để sống.',
    tiles: [
      {widget: 'text', w: 4, h: 1},
      {widget: 'dictionary', params: {dialect: 'saigon'}, w: 2, h: 3},
      {widget: 'reading', params: {dialect: 'saigon'}, w: 2, h: 1},
      {widget: 'guide', params: {section: 'vowels'}, w: 2, h: 2},
      {widget: 'about', w: 4, h: 1}
    ]
  }),
  Object.freeze({
    id: 'pronunciation', label: 'Pronunciation', classic: 'pronunciation.html',
    sample: 'Chào bạn! Bạn có khoẻ không?',
    tiles: [
      {widget: 'text', w: 2, h: 2},
      {widget: 'reading', params: {dialect: 'hanoi'}, w: 2, h: 2},
      {widget: 'reading', params: {dialect: 'quangnam'}, w: 2, h: 2},
      {widget: 'reading', params: {dialect: 'saigon'}, w: 2, h: 2},
      {widget: 'about', w: 4, h: 1}
    ]
  }),
  Object.freeze({
    id: 'homophones', label: 'Homophones', classic: 'homophones.html',
    sample: 'Giảm giá là gì? Nguyễn Hoàng là ai?',
    tiles: [
      {widget: 'text', w: 4, h: 1},
      {widget: 'homophones', params: {dialect: 'hanoi'}, w: 2, h: 3},
      {widget: 'homophones', params: {dialect: 'saigon'}, w: 2, h: 3},
      {widget: 'about', w: 4, h: 1}
    ]
  })
]);
const ZD_WS_DEFAULT_PRESET = 'pronunciation';

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function zdWsIsRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** An own property of `record` (never one from its prototype chain). @param {Record<string, unknown>} record @param {string} key */
function zdWsOwn(record, key) {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}

/** @param {string} id */
function zdWsPreset(id) {
  return ZD_WS_PRESETS.find((preset) => preset.id === id) || null;
}

/** @param {unknown} value @param {number} min @param {number} max @param {number} fallback */
function zdWsClampInt(value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** The smallest size `spec` allows. @param {ZdWsWidgetSpec} spec @returns {ZdWsSize} */
function zdWsMinSize(spec) {
  const min = spec.size && spec.size.min;
  return {w: min ? min.w : 1, h: min ? min.h : 1};
}

/** `params` reduced to the settings `spec` declares, each a listed value (else its default). @param {ZdWsWidgetSpec} spec @param {unknown} params */
function zdWsNormalizeParams(spec, params) {
  /** @type {Record<string, string>} */
  const result = {};
  const given = zdWsIsRecord(params) ? params : {};
  for (const [name, param] of Object.entries(spec.params || {})) {
    const value = zdWsOwn(given, name);
    result[name] = typeof value === 'string' && param.values.includes(value) ? value : param.default;
  }
  return result;
}

/** A tile id not in `taken`, built from the widget id. @param {string} widget @param {Set<string>} taken */
function zdWsFreshTileId(widget, taken) {
  for (let n = 1; ; n += 1) {
    const id = `${widget}-${n}`;
    if (!taken.has(id)) return id;
  }
}

/**
 * One tile, normalised against `specs`; null when its widget is unknown. `taken` collects the ids
 * already used in its layout, so a duplicate id is replaced.
 * @param {unknown} value @param {ZdWsSpecs} specs @param {Set<string>} taken @returns {ZdWsTile | null}
 */
function zdWsNormalizeTile(value, specs, taken) {
  if (!zdWsIsRecord(value)) return null;
  const widget = zdWsOwn(value, 'widget');
  if (typeof widget !== 'string' || !Object.prototype.hasOwnProperty.call(specs, widget)) return null;
  const spec = specs[widget];
  const min = zdWsMinSize(spec);
  const fallback = (spec.size && spec.size.default) || {w: Math.max(min.w, 2), h: Math.max(min.h, 1)};
  const given = zdWsOwn(value, 'id');
  const id = typeof given === 'string' && ZD_WS_TILE_ID.test(given) && !taken.has(given) ? given : zdWsFreshTileId(widget, taken);
  taken.add(id);
  /** @type {ZdWsTile} */
  const tile = {
    id, widget, params: zdWsNormalizeParams(spec, zdWsOwn(value, 'params')),
    w: zdWsClampInt(zdWsOwn(value, 'w'), min.w, ZD_WS_MAX_COLUMNS, fallback.w),
    h: zdWsClampInt(zdWsOwn(value, 'h'), min.h, ZD_WS_MAX_ROWS, fallback.h)
  };
  if (zdWsOwn(value, 'collapsed') === true) tile.collapsed = true;
  return tile;
}

/** A layout of valid tiles only (at most ZD_WS_MAX_TILES); null when `value` is no layout. @param {unknown} value @param {ZdWsSpecs} specs @returns {ZdWsLayout | null} */
function zdWsNormalizeLayout(value, specs) {
  if (!zdWsIsRecord(value)) return null;
  const tiles = zdWsOwn(value, 'tiles');
  if (!Array.isArray(tiles)) return null;
  const taken = new Set();
  /** @type {ZdWsTile[]} */
  const result = [];
  for (const item of tiles.slice(0, ZD_WS_MAX_TILES)) {
    const tile = zdWsNormalizeTile(item, specs, taken);
    if (tile) result.push(tile);
  }
  return {tiles: result};
}

/** The preset's own layout, freshly built (tile ids `<widget>-<n>`). @param {string} id @param {ZdWsSpecs} specs @returns {ZdWsLayout} */
function zdWsPresetLayout(id, specs) {
  const preset = zdWsPreset(id) || /** @type {NonNullable<ReturnType<typeof zdWsPreset>>} */ (zdWsPreset(ZD_WS_DEFAULT_PRESET));
  return /** @type {ZdWsLayout} */ (zdWsNormalizeLayout({tiles: preset.tiles}, specs));
}

/** Every preset at its built-in layout, the default one current. @param {ZdWsSpecs} specs @returns {ZdWsWorkspace} */
function zdWsDefaultWorkspace(specs) {
  /** @type {Record<string, ZdWsLayout>} */
  const layouts = {};
  for (const preset of ZD_WS_PRESETS) layouts[preset.id] = zdWsPresetLayout(preset.id, specs);
  return {v: ZD_WS_VERSION, current: ZD_WS_DEFAULT_PRESET, layouts};
}

/**
 * Runs `migrations[v]` (each answers the value one version up) until `value.v` is `target`. Null
 * when a step is missing, throws, or the version is newer than `target` (no downgrades).
 * @param {Record<string, unknown>} value @param {Record<number, (value: Record<string, unknown>) => unknown>} migrations @param {number} target
 * @returns {Record<string, unknown> | null}
 */
function zdWsMigrate(value, migrations, target) {
  let current = value;
  for (let guard = 0; guard <= target; guard += 1) {
    const v = zdWsOwn(current, 'v');
    if (v === target) return current;
    if (typeof v !== 'number' || !Number.isInteger(v) || v > target) return null;
    const step = Object.prototype.hasOwnProperty.call(migrations, v) ? migrations[v] : null;
    if (!step) return null;
    let next;
    try {
      next = step(current);
    } catch (error) {
      return null;
    }
    if (!zdWsIsRecord(next)) return null;
    current = next;
  }
  return null;
}

/** Schema steps, `{<from version>: value => value one version up}`; empty while v1 is the only one. */
const ZD_WS_MIGRATIONS = Object.freeze({});

/**
 * A valid workspace for any input, and whether it had to be repaired: `invalid` when nothing usable
 * was in it (the presets are answered), `repaired` when parts were dropped or fixed, else `ok`.
 * @param {unknown} value @param {ZdWsSpecs} specs @param {Record<number, (value: Record<string, unknown>) => unknown>} [migrations]
 * @returns {{workspace: ZdWsWorkspace, status: 'ok' | 'repaired' | 'invalid'}}
 */
function zdWsNormalizeWorkspace(value, specs, migrations = ZD_WS_MIGRATIONS) {
  const fallback = zdWsDefaultWorkspace(specs);
  const migrated = zdWsIsRecord(value) ? zdWsMigrate(value, migrations, ZD_WS_VERSION) : null;
  const layouts = migrated ? zdWsOwn(migrated, 'layouts') : null;
  if (!migrated || !zdWsIsRecord(layouts)) return {workspace: fallback, status: 'invalid'};
  let repaired = false;
  let usable = 0;
  for (const preset of ZD_WS_PRESETS) {
    const given = zdWsOwn(layouts, preset.id);
    const layout = given === undefined ? null : zdWsNormalizeLayout(given, specs);
    if (!layout) {
      if (given !== undefined) repaired = true;
      continue;
    }
    const givenTiles = /** @type {unknown[]} */ (/** @type {Record<string, unknown>} */ (given).tiles);
    // A layout whose every tile was dropped is no layout: its preset stays.
    if (!layout.tiles.length && givenTiles.length) {
      repaired = true;
      continue;
    }
    if (layout.tiles.length !== givenTiles.length) repaired = true;
    fallback.layouts[preset.id] = layout;
    usable += 1;
  }
  const current = zdWsOwn(migrated, 'current');
  if (typeof current === 'string' && zdWsPreset(current)) fallback.current = current;
  else repaired = true;
  if (!usable) return {workspace: zdWsDefaultWorkspace(specs), status: 'invalid'};
  return {workspace: fallback, status: repaired ? 'repaired' : 'ok'};
}

/**
 * The saved workspace, or the presets: `empty` when nothing is saved, `unavailable` when storage
 * is missing or throws, `invalid` when the saved text is not a layout.
 * @param {Storage | null | undefined} storage @param {ZdWsSpecs} specs
 * @returns {{workspace: ZdWsWorkspace, status: ZdWsReadStatus}}
 */
function zdWsReadWorkspace(storage, specs) {
  let text;
  try {
    if (!storage) return {workspace: zdWsDefaultWorkspace(specs), status: 'unavailable'};
    text = storage.getItem(ZD_WS_STORAGE_KEY);
  } catch (error) {
    return {workspace: zdWsDefaultWorkspace(specs), status: 'unavailable'};
  }
  if (text === null || text === undefined) return {workspace: zdWsDefaultWorkspace(specs), status: 'empty'};
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return {workspace: zdWsDefaultWorkspace(specs), status: 'invalid'};
  }
  return zdWsNormalizeWorkspace(value, specs);
}

/** Remembers `workspace`; false when storage is missing or denied (the board still works). @param {Storage | null | undefined} storage @param {ZdWsWorkspace} workspace */
function zdWsWriteWorkspace(storage, workspace) {
  try {
    if (!storage) return false;
    storage.setItem(ZD_WS_STORAGE_KEY, JSON.stringify(workspace));
    return true;
  } catch (error) {
    return false;
  }
}

/** Forgets the saved workspace (`workspace.html?reset`); false when storage is denied. @param {Storage | null | undefined} storage */
function zdWsClearWorkspace(storage) {
  try {
    if (!storage) return false;
    storage.removeItem(ZD_WS_STORAGE_KEY);
    return true;
  } catch (error) {
    return false;
  }
}

/** The export file's text: the workspace with a `kind` marker. @param {ZdWsWorkspace} workspace */
function zdWsExportText(workspace) {
  return JSON.stringify({kind: ZD_WS_FILE_KIND, v: workspace.v, current: workspace.current, layouts: workspace.layouts}, null, 2) + '\n';
}

/**
 * Reads an export file. `ok: false` with a reason a person can read for anything that is not a
 * Zoopdog workspace file (too large, not JSON, another kind, nothing usable); never throws.
 * @param {unknown} text @param {ZdWsSpecs} specs
 * @returns {{ok: true, workspace: ZdWsWorkspace, repaired: boolean} | {ok: false, reason: string}}
 */
function zdWsImportText(text, specs) {
  if (typeof text !== 'string' || !text.trim()) return {ok: false, reason: 'The file is empty.'};
  if (text.length > ZD_WS_MAX_FILE_BYTES) return {ok: false, reason: 'The file is too large to be a workspace layout.'};
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return {ok: false, reason: 'The file is not a workspace layout (it is not JSON).'};
  }
  if (!zdWsIsRecord(value) || zdWsOwn(value, 'kind') !== ZD_WS_FILE_KIND) {
    return {ok: false, reason: 'The file is not a Zoopdog workspace layout.'};
  }
  const {workspace, status} = zdWsNormalizeWorkspace(value, specs);
  if (status === 'invalid') return {ok: false, reason: 'The file has no layout this version can use.'};
  return {ok: true, workspace, repaired: status === 'repaired'};
}

/** A copy of `workspace` whose current layout is `layout`. @param {ZdWsWorkspace} workspace @param {ZdWsLayout} layout @returns {ZdWsWorkspace} */
function zdWsWithLayout(workspace, layout) {
  return {...workspace, layouts: {...workspace.layouts, [workspace.current]: layout}};
}

/** @param {ZdWsLayout} layout @param {string} id */
function zdWsTileIndex(layout, id) {
  return layout.tiles.findIndex((tile) => tile.id === id);
}

/** @param {ZdWsLayout} layout @param {number} index @param {(tile: ZdWsTile) => ZdWsTile} change @returns {ZdWsLayout} */
function zdWsReplaceTile(layout, index, change) {
  return {tiles: layout.tiles.map((tile, i) => (i === index ? change(tile) : tile))};
}

/** The layout with tile `id` moved `delta` places (clamped); unchanged when it cannot move. @param {ZdWsLayout} layout @param {string} id @param {number} delta */
function zdWsMoveTile(layout, id, delta) {
  const from = zdWsTileIndex(layout, id);
  if (from === -1) return layout;
  const to = Math.min(layout.tiles.length - 1, Math.max(0, from + delta));
  if (to === from) return layout;
  const tiles = layout.tiles.slice();
  const [tile] = tiles.splice(from, 1);
  tiles.splice(to, 0, tile);
  return {tiles};
}

/**
 * The layout with tile `id` `dw` columns wider and `dh` rows taller, within its widget's minimum
 * and the grid's 4 x 3; unchanged at a limit.
 * @param {ZdWsLayout} layout @param {string} id @param {number} dw @param {number} dh @param {ZdWsSpecs} specs
 */
function zdWsResizeTile(layout, id, dw, dh, specs) {
  const index = zdWsTileIndex(layout, id);
  if (index === -1) return layout;
  const tile = layout.tiles[index];
  const min = zdWsMinSize(specs[tile.widget]);
  const w = Math.min(ZD_WS_MAX_COLUMNS, Math.max(min.w, tile.w + dw));
  const h = Math.min(ZD_WS_MAX_ROWS, Math.max(min.h, tile.h + dh));
  if (w === tile.w && h === tile.h) return layout;
  return zdWsReplaceTile(layout, index, (old) => ({...old, w, h}));
}

/**
 * The layout with a new tile of `widget` at the end (or after tile `afterId`), and the new tile's
 * id; unchanged (id null) for an unknown widget or a full board.
 * @param {ZdWsLayout} layout @param {string} widget @param {ZdWsSpecs} specs @param {{params?: Record<string, string>, afterId?: string}} [options]
 * @returns {{layout: ZdWsLayout, id: string | null}}
 */
function zdWsAddTile(layout, widget, specs, options = {}) {
  if (!Object.prototype.hasOwnProperty.call(specs, widget) || layout.tiles.length >= ZD_WS_MAX_TILES) return {layout, id: null};
  const taken = new Set(layout.tiles.map((tile) => tile.id));
  const tile = /** @type {ZdWsTile} */ (zdWsNormalizeTile({widget, params: options.params}, specs, taken));
  const tiles = layout.tiles.slice();
  const after = options.afterId ? zdWsTileIndex(layout, options.afterId) : -1;
  tiles.splice(after === -1 ? tiles.length : after + 1, 0, tile);
  return {layout: {tiles}, id: tile.id};
}

/** The layout without tile `id`. @param {ZdWsLayout} layout @param {string} id */
function zdWsRemoveTile(layout, id) {
  const tiles = layout.tiles.filter((tile) => tile.id !== id);
  return tiles.length === layout.tiles.length ? layout : {tiles};
}

/** The layout with setting `name` of tile `id` set to `value`, if its widget lists that value. @param {ZdWsLayout} layout @param {string} id @param {string} name @param {string} value @param {ZdWsSpecs} specs */
function zdWsSetParam(layout, id, name, value, specs) {
  const index = zdWsTileIndex(layout, id);
  if (index === -1) return layout;
  const tile = layout.tiles[index];
  const param = (specs[tile.widget].params || {})[name];
  if (!param || !param.values.includes(value) || tile.params[name] === value) return layout;
  return zdWsReplaceTile(layout, index, (old) => ({...old, params: {...old.params, [name]: value}}));
}

/** The layout with tile `id` collapsed (or expanded). @param {ZdWsLayout} layout @param {string} id @param {boolean} collapsed */
function zdWsSetCollapsed(layout, id, collapsed) {
  const index = zdWsTileIndex(layout, id);
  if (index === -1 || Boolean(layout.tiles[index].collapsed) === collapsed) return layout;
  return zdWsReplaceTile(layout, index, (old) => {
    const tile = {...old};
    if (collapsed) tile.collapsed = true;
    else delete tile.collapsed;
    return tile;
  });
}

const zdWsLayout = {
  DEFAULT_PRESET: ZD_WS_DEFAULT_PRESET,
  FILE_KIND: ZD_WS_FILE_KIND,
  MAX_COLUMNS: ZD_WS_MAX_COLUMNS,
  MAX_ROWS: ZD_WS_MAX_ROWS,
  MAX_TILES: ZD_WS_MAX_TILES,
  MAX_FILE_BYTES: ZD_WS_MAX_FILE_BYTES,
  PRESETS: ZD_WS_PRESETS,
  STORAGE_KEY: ZD_WS_STORAGE_KEY,
  VERSION: ZD_WS_VERSION,
  addTile: zdWsAddTile,
  clear: zdWsClearWorkspace,
  defaultWorkspace: zdWsDefaultWorkspace,
  exportText: zdWsExportText,
  importText: zdWsImportText,
  migrate: zdWsMigrate,
  moveTile: zdWsMoveTile,
  normalizeLayout: zdWsNormalizeLayout,
  normalizeWorkspace: zdWsNormalizeWorkspace,
  preset: zdWsPreset,
  presetLayout: zdWsPresetLayout,
  read: zdWsReadWorkspace,
  removeTile: zdWsRemoveTile,
  resizeTile: zdWsResizeTile,
  setCollapsed: zdWsSetCollapsed,
  setParam: zdWsSetParam,
  withLayout: zdWsWithLayout,
  write: zdWsWriteWorkspace
};

if (typeof globalThis !== 'undefined') {
  const scope = /** @type {any} */ (globalThis);
  scope.zdWorkspace = Object.assign(scope.zdWorkspace || {}, {layout: zdWsLayout});
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = zdWsLayout;
}
