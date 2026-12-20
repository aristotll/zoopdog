'use strict';

// The Workspace's layout model (docs/2026-12-19-free-layout-shell-plan.md, Phase 1): the built-in
// presets, the saved-layout schema and its normaliser, the pure reducers the board applies (move,
// resize, add, remove, settings, collapse), localStorage read/write and the export file. Nothing
// here touches the DOM; the board (ws-board.js) renders what these functions answer.
//
// A layout is `{tiles: [{id, widget, params, w, h, collapsed?, tabs?, active?}], name?}`; tile order is
// array order, DOM order and visual order. A tile is its first pane (`widget`, `params`, id = the tile's)
// plus, stacked as tabs (Phase 3), more panes `tabs: [{id, widget, params}]`, `active` naming the one
// shown (0 = the tile's own). The saved value is `{v: 2, current, layouts: {<id>: layout}}` under
// localStorage["zoopdogWorkspace"], this browser only, never sent anywhere (like `zoopdogLook`): the
// built-in presets by their ids, and the reader's named layouts (`my-<n>`, with a `name`), Phase 3.
// Every reader normalises: unknown version, unknown widget, bad sizes, a throwing storage or a
// broken file give the preset back, never an exception.

/** @typedef {{values: string[], default: string, label?: string, labels?: Record<string, string>, omitDefault?: boolean}} ZdWsParamSpec */
/** @typedef {{w: number, h: number}} ZdWsSize */
/** @typedef {{id: string, params?: Record<string, ZdWsParamSpec>, size?: {min?: ZdWsSize, default?: ZdWsSize}}} ZdWsWidgetSpec */
/** @typedef {Record<string, ZdWsWidgetSpec>} ZdWsSpecs */
/** @typedef {{id: string, widget: string, params: Record<string, string>}} ZdWsPane */
/** @typedef {ZdWsPane & {w: number, h: number, collapsed?: boolean, tabs?: ZdWsPane[], active?: number}} ZdWsTile */
/** @typedef {{tiles: ZdWsTile[], name?: string}} ZdWsLayout */
/** @typedef {{v: number, current: string, layouts: Record<string, ZdWsLayout>}} ZdWsWorkspace */
/** @typedef {'empty' | 'ok' | 'repaired' | 'invalid' | 'unavailable'} ZdWsReadStatus */
/**
 * @typedef {{id: string, label: string, classic: string, sample: string, sampleB?: string,
 *   tiles: {widget: string, params?: Record<string, string>, w: number, h: number}[]}} ZdWsPreset
 */

const ZD_WS_VERSION = 2;
const ZD_WS_STORAGE_KEY = 'zoopdogWorkspace';
const ZD_WS_FILE_KIND = 'zoopdog-workspace';
const ZD_WS_MAX_COLUMNS = 4;
const ZD_WS_MAX_ROWS = 3;
const ZD_WS_MAX_TILES = 24;
// An exported layout is a few KB; anything far larger is not one of ours.
const ZD_WS_MAX_FILE_BYTES = 200000;
const ZD_WS_TILE_ID = /^[a-z0-9-]{1,40}$/;
// Panes stacked in one tile, the tile's own included (Phase 3).
const ZD_WS_MAX_TABS = 6;
// The reader's named layouts (Phase 3): ids `my-<n>`, at most this many, each name at most 40 characters.
const ZD_WS_CUSTOM_ID = /^my-[0-9]{1,3}$/;
const ZD_WS_MAX_CUSTOM = 8;
const ZD_WS_MAX_NAME = 40;

/**
 * The built-in presets, in tab order (the default, opened first, is Pronunciation, which downloads no
 * dictionary). Ids are stored in browsers: keep them stable. `sample` is the
 * text the board starts with when that preset opens first (the matching Classic page's sample), and
 * `classic` the Classic page it corresponds to.
 */
const ZD_WS_PRESETS = /** @type {ReadonlyArray<ZdWsPreset>} */ (
  /** @type {unknown} */ (
    Object.freeze([
      // Phase 2: the text, the dictionary to point at, a reading and a guide section side by side.
      Object.freeze({
        id: 'reading',
        label: 'Reading',
        classic: 'popupdict.html',
        sample: 'Buổi sáng khi thức dậy, ta biết rằng ta có hai mươi bốn giờ trước mặt để sống.',
        tiles: [
          { widget: 'text', w: 4, h: 1 },
          { widget: 'dictionary', params: { dialect: 'saigon' }, w: 2, h: 3 },
          { widget: 'reading', params: { dialect: 'saigon' }, w: 2, h: 1 },
          { widget: 'guide', params: { section: 'vowels' }, w: 2, h: 2 },
          { widget: 'about', w: 4, h: 1 },
        ],
      }),
      Object.freeze({
        id: 'pronunciation',
        label: 'Pronunciation',
        classic: 'pronunciation.html',
        sample: 'Chào bạn! Bạn có khoẻ không?',
        tiles: [
          { widget: 'text', w: 2, h: 2 },
          { widget: 'reading', params: { dialect: 'hanoi' }, w: 2, h: 2 },
          { widget: 'reading', params: { dialect: 'quangnam' }, w: 2, h: 2 },
          { widget: 'reading', params: { dialect: 'saigon' }, w: 2, h: 2 },
          { widget: 'about', w: 4, h: 1 },
        ],
      }),
      Object.freeze({
        id: 'homophones',
        label: 'Homophones',
        classic: 'homophones.html',
        sample: 'Giảm giá là gì? Nguyễn Hoàng là ai?',
        tiles: [
          { widget: 'text', w: 4, h: 1 },
          { widget: 'homophones', params: { dialect: 'hanoi' }, w: 2, h: 3 },
          { widget: 'homophones', params: { dialect: 'saigon' }, w: 2, h: 3 },
          { widget: 'about', w: 4, h: 1 },
        ],
      }),
      // Phase 3: two texts side by side, each read by its own tiles (Text A, Text B).
      Object.freeze({
        id: 'compare',
        label: 'Compare',
        classic: 'pronunciation.html',
        sample: 'Chào bạn! Bạn có khoẻ không?',
        sampleB: 'Cảm ơn bạn, tôi khoẻ.',
        tiles: [
          { widget: 'text', w: 2, h: 1 },
          { widget: 'text', params: { source: 'b' }, w: 2, h: 1 },
          { widget: 'reading', params: { dialect: 'hanoi' }, w: 2, h: 2 },
          { widget: 'reading', params: { dialect: 'hanoi', source: 'b' }, w: 2, h: 2 },
          { widget: 'about', w: 4, h: 1 },
        ],
      }),
    ])
  )
);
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
  return { w: min ? min.w : 1, h: min ? min.h : 1 };
}

/** A tile's panes in tab order: its own first, then its stacked tabs. @param {ZdWsTile} tile @returns {ZdWsPane[]} */
function zdWsPanes(tile) {
  return [{ id: tile.id, widget: tile.widget, params: tile.params }, ...(tile.tabs || [])];
}

/** The pane a tile shows. @param {ZdWsTile} tile */
function zdWsActivePane(tile) {
  const panes = zdWsPanes(tile);
  return panes[Math.min(tile.active || 0, panes.length - 1)];
}

/** The smallest size every pane of `tile` allows. @param {ZdWsTile} tile @param {ZdWsSpecs} specs @returns {ZdWsSize} */
function zdWsTileMin(tile, specs) {
  const size = { w: 1, h: 1 };
  for (const pane of zdWsPanes(tile)) {
    const min = zdWsMinSize(specs[pane.widget]);
    size.w = Math.max(size.w, min.w);
    size.h = Math.max(size.h, min.h);
  }
  return size;
}

/**
 * `params` reduced to the settings `spec` declares, each a listed value (else its default). A setting
 * marked `omitDefault` (Text A / Text B) is left out at its default, so older layouts read the same.
 * @param {ZdWsWidgetSpec} spec @param {unknown} params
 */
function zdWsNormalizeParams(spec, params) {
  /** @type {Record<string, string>} */
  const result = {};
  const given = zdWsIsRecord(params) ? params : {};
  for (const [name, param] of Object.entries(spec.params || {})) {
    const value = zdWsOwn(given, name);
    const chosen = typeof value === 'string' && param.values.includes(value) ? value : param.default;
    if (!(param.omitDefault && chosen === param.default)) result[name] = chosen;
  }
  return result;
}

/** A setting's value, its default when left out. @param {ZdWsPane} pane @param {string} name @param {ZdWsSpecs} specs */
function zdWsParam(pane, name, specs) {
  if (Object.prototype.hasOwnProperty.call(pane.params, name)) return pane.params[name];
  const param = (specs[pane.widget].params || {})[name];
  return param ? param.default : '';
}

/** A layout name as stored: control characters dropped, spaces collapsed, at most 40 characters ('' when none). @param {unknown} value */
function zdWsLayoutName(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, ZD_WS_MAX_NAME)
    .trim();
}

/** A tile id not in `taken`, built from the widget id. @param {string} widget @param {Set<string>} taken */
function zdWsFreshTileId(widget, taken) {
  for (let n = 1; ; n += 1) {
    const id = `${widget}-${n}`;
    if (!taken.has(id)) return id;
  }
}

/**
 * One pane (a tile's own widget, or a tab), normalised against `specs`; null when its widget is unknown.
 * `taken` collects the ids already used in its layout (tiles and tabs share them), so a duplicate is replaced.
 * @param {unknown} value @param {ZdWsSpecs} specs @param {Set<string>} taken @returns {ZdWsPane | null}
 */
function zdWsNormalizePane(value, specs, taken) {
  if (!zdWsIsRecord(value)) return null;
  const widget = zdWsOwn(value, 'widget');
  if (typeof widget !== 'string' || !Object.prototype.hasOwnProperty.call(specs, widget)) return null;
  const given = zdWsOwn(value, 'id');
  const id =
    typeof given === 'string' && ZD_WS_TILE_ID.test(given) && !taken.has(given)
      ? given
      : zdWsFreshTileId(widget, taken);
  taken.add(id);
  return { id, widget, params: zdWsNormalizeParams(specs[widget], zdWsOwn(value, 'params')) };
}

/**
 * One tile, normalised against `specs`; null when its widget is unknown. Its tabs keep the panes whose
 * widget is known (at most ZD_WS_MAX_TABS in all), and its size respects every pane's minimum.
 * @param {unknown} value @param {ZdWsSpecs} specs @param {Set<string>} taken @returns {ZdWsTile | null}
 */
function zdWsNormalizeTile(value, specs, taken) {
  const pane = zdWsNormalizePane(value, specs, taken);
  if (!pane || !zdWsIsRecord(value)) return null;
  /** @type {ZdWsTile} */
  const tile = { ...pane, w: 0, h: 0 };
  const tabs = zdWsOwn(value, 'tabs');
  if (Array.isArray(tabs)) {
    const panes = [];
    for (const item of tabs) {
      if (panes.length >= ZD_WS_MAX_TABS - 1) break;
      const tab = zdWsNormalizePane(item, specs, taken);
      if (tab) panes.push(tab);
    }
    if (panes.length) {
      tile.tabs = panes;
      const active = zdWsClampInt(zdWsOwn(value, 'active'), 0, panes.length, 0);
      if (active) tile.active = active;
    }
  }
  const spec = specs[pane.widget];
  const min = zdWsTileMin(tile, specs);
  const fallback = (spec.size && spec.size.default) || { w: 2, h: 1 };
  tile.w = zdWsClampInt(zdWsOwn(value, 'w'), min.w, ZD_WS_MAX_COLUMNS, Math.max(min.w, fallback.w));
  tile.h = zdWsClampInt(zdWsOwn(value, 'h'), min.h, ZD_WS_MAX_ROWS, Math.max(min.h, fallback.h));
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
  return { tiles: result };
}

/** The preset's own layout, freshly built (tile ids `<widget>-<n>`). @param {string} id @param {ZdWsSpecs} specs @returns {ZdWsLayout} */
function zdWsPresetLayout(id, specs) {
  const preset =
    zdWsPreset(id) || /** @type {NonNullable<ReturnType<typeof zdWsPreset>>} */ (zdWsPreset(ZD_WS_DEFAULT_PRESET));
  return /** @type {ZdWsLayout} */ (zdWsNormalizeLayout({ tiles: preset.tiles }, specs));
}

/** Every preset at its built-in layout, the default one current. @param {ZdWsSpecs} specs @returns {ZdWsWorkspace} */
function zdWsDefaultWorkspace(specs) {
  /** @type {Record<string, ZdWsLayout>} */
  const layouts = {};
  for (const preset of ZD_WS_PRESETS) layouts[preset.id] = zdWsPresetLayout(preset.id, specs);
  return { v: ZD_WS_VERSION, current: ZD_WS_DEFAULT_PRESET, layouts };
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

/**
 * Schema steps, `{<from version>: value => value one version up}`. v1 → v2 (Phase 3): v2 only adds
 * optional parts (tabs, named layouts, Text B), so a v1 value is a v2 value.
 */
const ZD_WS_MIGRATIONS = Object.freeze({
  1: (/** @type {Record<string, unknown>} */ value) => ({ ...value, v: 2 }),
});

/**
 * The reader's named layouts of `layouts` (keys `my-<n>`, in their order, at most ZD_WS_MAX_CUSTOM), each
 * with its name; `repaired` when one was dropped (no name, nothing usable, an unknown key).
 * @param {Record<string, unknown>} layouts @param {ZdWsSpecs} specs
 */
function zdWsNormalizeCustom(layouts, specs) {
  /** @type {Record<string, ZdWsLayout>} */
  const custom = {};
  let repaired = false;
  let count = 0;
  for (const key of Object.keys(layouts)) {
    if (zdWsPreset(key)) continue;
    const given = layouts[key];
    const layout = ZD_WS_CUSTOM_ID.test(key) && count < ZD_WS_MAX_CUSTOM ? zdWsNormalizeLayout(given, specs) : null;
    const name = layout && zdWsIsRecord(given) ? zdWsLayoutName(zdWsOwn(given, 'name')) : '';
    const givenTiles = layout ? /** @type {unknown[]} */ (/** @type {Record<string, unknown>} */ (given).tiles) : [];
    if (!layout || !name || (!layout.tiles.length && givenTiles.length)) {
      repaired = true;
      continue;
    }
    if (layout.tiles.length !== givenTiles.length) repaired = true;
    custom[key] = { name, tiles: layout.tiles };
    count += 1;
  }
  return { custom, repaired };
}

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
  if (!migrated || !zdWsIsRecord(layouts)) return { workspace: fallback, status: 'invalid' };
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
  const { custom, repaired: customRepaired } = zdWsNormalizeCustom(layouts, specs);
  Object.assign(fallback.layouts, custom);
  usable += Object.keys(custom).length;
  if (customRepaired) repaired = true;
  const current = zdWsOwn(migrated, 'current');
  if (typeof current === 'string' && Object.prototype.hasOwnProperty.call(fallback.layouts, current))
    fallback.current = current;
  else repaired = true;
  if (!usable) return { workspace: zdWsDefaultWorkspace(specs), status: 'invalid' };
  return { workspace: fallback, status: repaired ? 'repaired' : 'ok' };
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
    if (!storage) return { workspace: zdWsDefaultWorkspace(specs), status: 'unavailable' };
    text = storage.getItem(ZD_WS_STORAGE_KEY);
  } catch (error) {
    return { workspace: zdWsDefaultWorkspace(specs), status: 'unavailable' };
  }
  if (text === null || text === undefined) return { workspace: zdWsDefaultWorkspace(specs), status: 'empty' };
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return { workspace: zdWsDefaultWorkspace(specs), status: 'invalid' };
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
  return (
    JSON.stringify(
      { kind: ZD_WS_FILE_KIND, v: workspace.v, current: workspace.current, layouts: workspace.layouts },
      null,
      2
    ) + '\n'
  );
}

/**
 * Reads an export file. `ok: false` with a reason a person can read for anything that is not a
 * Zoopdog workspace file (too large, not JSON, another kind, nothing usable); never throws.
 * @param {unknown} text @param {ZdWsSpecs} specs
 * @returns {{ok: true, workspace: ZdWsWorkspace, repaired: boolean} | {ok: false, reason: string}}
 */
function zdWsImportText(text, specs) {
  if (typeof text !== 'string' || !text.trim()) return { ok: false, reason: 'The file is empty.' };
  if (text.length > ZD_WS_MAX_FILE_BYTES)
    return { ok: false, reason: 'The file is too large to be a workspace layout.' };
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return { ok: false, reason: 'The file is not a workspace layout (it is not JSON).' };
  }
  if (!zdWsIsRecord(value) || zdWsOwn(value, 'kind') !== ZD_WS_FILE_KIND) {
    return { ok: false, reason: 'The file is not a Zoopdog workspace layout.' };
  }
  const { workspace, status } = zdWsNormalizeWorkspace(value, specs);
  if (status === 'invalid') return { ok: false, reason: 'The file has no layout this version can use.' };
  return { ok: true, workspace, repaired: status === 'repaired' };
}

/** A copy of `workspace` whose current layout has the tiles of `layout` (a named layout keeps its name). @param {ZdWsWorkspace} workspace @param {ZdWsLayout} layout @returns {ZdWsWorkspace} */
function zdWsWithLayout(workspace, layout) {
  const old = workspace.layouts[workspace.current];
  const next = old && old.name ? { name: old.name, tiles: layout.tiles } : layout;
  return { ...workspace, layouts: { ...workspace.layouts, [workspace.current]: next } };
}

/** @param {ZdWsLayout} layout @param {string} id */
function zdWsTileIndex(layout, id) {
  return layout.tiles.findIndex((tile) => tile.id === id);
}

/** @param {ZdWsLayout} layout @param {number} index @param {(tile: ZdWsTile) => ZdWsTile} change @returns {ZdWsLayout} */
function zdWsReplaceTile(layout, index, change) {
  return { tiles: layout.tiles.map((tile, i) => (i === index ? change(tile) : tile)) };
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
  return { tiles };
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
  const min = zdWsTileMin(tile, specs);
  const w = Math.min(ZD_WS_MAX_COLUMNS, Math.max(min.w, tile.w + dw));
  const h = Math.min(ZD_WS_MAX_ROWS, Math.max(min.h, tile.h + dh));
  if (w === tile.w && h === tile.h) return layout;
  return zdWsReplaceTile(layout, index, (old) => ({ ...old, w, h }));
}

/**
 * The layout with a new tile of `widget` at the end (or after tile `afterId`), and the new tile's
 * id; unchanged (id null) for an unknown widget or a full board.
 * @param {ZdWsLayout} layout @param {string} widget @param {ZdWsSpecs} specs @param {{params?: Record<string, string>, afterId?: string}} [options]
 * @returns {{layout: ZdWsLayout, id: string | null}}
 */
function zdWsAddTile(layout, widget, specs, options = {}) {
  if (!Object.prototype.hasOwnProperty.call(specs, widget) || layout.tiles.length >= ZD_WS_MAX_TILES)
    return { layout, id: null };
  const taken = new Set(layout.tiles.map((tile) => tile.id));
  const tile = /** @type {ZdWsTile} */ (zdWsNormalizeTile({ widget, params: options.params }, specs, taken));
  const tiles = layout.tiles.slice();
  const after = options.afterId ? zdWsTileIndex(layout, options.afterId) : -1;
  tiles.splice(after === -1 ? tiles.length : after + 1, 0, tile);
  return { layout: { tiles }, id: tile.id };
}

/** The layout without tile `id`. @param {ZdWsLayout} layout @param {string} id */
function zdWsRemoveTile(layout, id) {
  const tiles = layout.tiles.filter((tile) => tile.id !== id);
  return tiles.length === layout.tiles.length ? layout : { tiles };
}

/**
 * The layout with setting `name` of the pane tile `id` shows set to `value`, if its widget lists that value.
 * @param {ZdWsLayout} layout @param {string} id @param {string} name @param {string} value @param {ZdWsSpecs} specs
 */
function zdWsSetParam(layout, id, name, value, specs) {
  const index = zdWsTileIndex(layout, id);
  if (index === -1) return layout;
  const tile = layout.tiles[index];
  const pane = zdWsActivePane(tile);
  const param = (specs[pane.widget].params || {})[name];
  if (!param || !param.values.includes(value) || zdWsParam(pane, name, specs) === value) return layout;
  const params = zdWsNormalizeParams(specs[pane.widget], { ...pane.params, [name]: value });
  if (pane.id === tile.id) return zdWsReplaceTile(layout, index, (old) => ({ ...old, params }));
  return zdWsReplaceTile(layout, index, (old) => ({
    ...old,
    tabs: (old.tabs || []).map((tab) => (tab.id === pane.id ? { ...tab, params } : tab)),
  }));
}

/** The layout with tile `id` collapsed (or expanded). @param {ZdWsLayout} layout @param {string} id @param {boolean} collapsed */
function zdWsSetCollapsed(layout, id, collapsed) {
  const index = zdWsTileIndex(layout, id);
  if (index === -1 || Boolean(layout.tiles[index].collapsed) === collapsed) return layout;
  return zdWsReplaceTile(layout, index, (old) => {
    const tile = { ...old };
    if (collapsed) tile.collapsed = true;
    else delete tile.collapsed;
    return tile;
  });
}

const zdWsLayout = {
  CUSTOM_ID: ZD_WS_CUSTOM_ID,
  DEFAULT_PRESET: ZD_WS_DEFAULT_PRESET,
  MAX_CUSTOM: ZD_WS_MAX_CUSTOM,
  MAX_NAME: ZD_WS_MAX_NAME,
  MAX_TABS: ZD_WS_MAX_TABS,
  FILE_KIND: ZD_WS_FILE_KIND,
  MAX_COLUMNS: ZD_WS_MAX_COLUMNS,
  MAX_ROWS: ZD_WS_MAX_ROWS,
  MAX_TILES: ZD_WS_MAX_TILES,
  MAX_FILE_BYTES: ZD_WS_MAX_FILE_BYTES,
  PRESETS: ZD_WS_PRESETS,
  STORAGE_KEY: ZD_WS_STORAGE_KEY,
  VERSION: ZD_WS_VERSION,
  activePane: zdWsActivePane,
  addTile: zdWsAddTile,
  clear: zdWsClearWorkspace,
  defaultWorkspace: zdWsDefaultWorkspace,
  exportText: zdWsExportText,
  freshTileId: zdWsFreshTileId,
  importText: zdWsImportText,
  layoutName: zdWsLayoutName,
  normalizeParams: zdWsNormalizeParams,
  panes: zdWsPanes,
  param: zdWsParam,
  tileMin: zdWsTileMin,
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
  write: zdWsWriteWorkspace,
};

if (typeof globalThis !== 'undefined') {
  const scope = /** @type {any} */ (globalThis);
  scope.zdWorkspace = Object.assign(scope.zdWorkspace || {}, { layout: zdWsLayout });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = zdWsLayout;
}
