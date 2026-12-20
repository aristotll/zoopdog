'use strict';

// The Workspace's Phase 3 reducers (docs/2026-12-19-free-layout-shell-plan.md, Phase 3), pure like those
// of ws-layout.js and built on it: a tile moved to a place (pointer drag), tiles stacked as tabs in one
// tile and split apart again, the tab a tile shows, and the reader's named layouts (save as, rename,
// delete). Each answers a new value, or the same one when nothing changed. Nothing here touches the DOM.
// A plain script after ws-layout.js in the page; under Node it requires ws-layout.js itself.

/** @typedef {import('./ws-layout').ZdWsLayout} ZdWsEditLayout */
/** @typedef {import('./ws-layout').ZdWsTile} ZdWsEditTile */
/** @typedef {import('./ws-layout').ZdWsWorkspace} ZdWsEditWorkspace */
/** @typedef {import('./ws-layout').ZdWsSpecs} ZdWsEditSpecs */

/** ws-layout.js, loaded first (a page-wide name in the browser, a module under Node). */
function zdWsEditApi() {
  return zdWorkspace.layout;
}

/** The layout with tile `id` at place `index` (clamped); unchanged when it is there already. @param {ZdWsEditLayout} layout @param {string} id @param {number} index */
function zdWsMoveTileTo(layout, id, index) {
  const from = layout.tiles.findIndex((tile) => tile.id === id);
  if (from === -1) return layout;
  return zdWsEditApi().moveTile(layout, id, Math.round(index) - from);
}

/** Every tile and tab id of `layout`. @param {ZdWsEditLayout} layout */
function zdWsTakenIds(layout) {
  const taken = new Set();
  for (const tile of layout.tiles) for (const pane of zdWsEditApi().panes(tile)) taken.add(pane.id);
  return taken;
}

/**
 * The layout with the tile after `id` stacked into it as tabs (its panes after this tile's, the first of
 * them shown), the size the larger of the two; unchanged for the last tile or past ZD_WS_MAX_TABS panes.
 * @param {ZdWsEditLayout} layout @param {string} id @param {ZdWsEditSpecs} specs
 */
function zdWsStackWithNext(layout, id, specs) {
  const api = zdWsEditApi();
  const index = layout.tiles.findIndex((tile) => tile.id === id);
  const tile = layout.tiles[index];
  const next = layout.tiles[index + 1];
  if (!tile || !next) return layout;
  const panes = [...api.panes(tile), ...api.panes(next)];
  if (panes.length > api.MAX_TABS) return layout;
  /** @type {ZdWsEditTile} */
  const stacked = {
    ...tile,
    tabs: panes.slice(1),
    active: api.panes(tile).length,
    w: Math.max(tile.w, next.w),
    h: Math.max(tile.h, next.h),
  };
  if (tile.collapsed && next.collapsed) stacked.collapsed = true;
  else delete stacked.collapsed;
  const min = api.tileMin(stacked, specs);
  stacked.w = Math.max(stacked.w, min.w);
  stacked.h = Math.max(stacked.h, min.h);
  const tiles = layout.tiles.slice();
  tiles.splice(index, 2, stacked);
  return { tiles };
}

/**
 * The layout with the pane tile `id` shows split out into a tile of its own right after it (the tile's
 * size, at least the pane's minimum), and that tile's id; unchanged (id null) for a tile with one pane.
 * Splitting out the tile's own pane makes its first tab the tile's own and gives the new tile a fresh id.
 * @param {ZdWsEditLayout} layout @param {string} id @param {ZdWsEditSpecs} specs
 * @returns {{layout: ZdWsEditLayout, id: string | null}}
 */
function zdWsUnstack(layout, id, specs) {
  const api = zdWsEditApi();
  const index = layout.tiles.findIndex((tile) => tile.id === id);
  const tile = layout.tiles[index];
  if (!tile || !tile.tabs || !tile.tabs.length) return { layout, id: null };
  const panes = api.panes(tile);
  const active = Math.min(tile.active || 0, panes.length - 1);
  const pane = panes[active];
  const rest = panes.filter((_, i) => i !== active);
  const outId = active === 0 ? api.freshTileId(pane.widget, zdWsTakenIds(layout)) : pane.id;
  /** @type {ZdWsEditTile} */
  const kept = { id: tile.id, widget: rest[0].widget, params: rest[0].params, w: tile.w, h: tile.h };
  if (rest.length > 1) {
    kept.tabs = rest.slice(1);
    const shown = Math.min(active, rest.length - 1);
    if (shown) kept.active = shown;
  }
  if (tile.collapsed) kept.collapsed = true;
  const keptMin = api.tileMin(kept, specs);
  kept.w = Math.max(kept.w, keptMin.w);
  kept.h = Math.max(kept.h, keptMin.h);
  const outMin = api.tileMin({ ...pane, id: outId, w: 1, h: 1 }, specs);
  /** @type {ZdWsEditTile} */
  const out = {
    id: outId,
    widget: pane.widget,
    params: pane.params,
    w: Math.max(tile.w, outMin.w),
    h: Math.max(tile.h, outMin.h),
  };
  const tiles = layout.tiles.slice();
  tiles.splice(index, 1, kept, out);
  return { layout: { tiles }, id: outId };
}

/** The layout with tile `id` showing its pane `index`; unchanged when it shows it already or has no such pane. @param {ZdWsEditLayout} layout @param {string} id @param {number} index */
function zdWsSetActiveTab(layout, id, index) {
  const at = layout.tiles.findIndex((tile) => tile.id === id);
  const tile = layout.tiles[at];
  if (
    !tile ||
    !Number.isInteger(index) ||
    index < 0 ||
    index > (tile.tabs || []).length ||
    (tile.active || 0) === index
  )
    return layout;
  const next = { ...tile };
  if (index) next.active = index;
  else delete next.active;
  const tiles = layout.tiles.slice();
  tiles[at] = next;
  return { tiles };
}

/** Every layout id in tab order: the presets, then the reader's named layouts. @param {ZdWsEditWorkspace} workspace */
function zdWsLayoutIds(workspace) {
  const api = zdWsEditApi();
  const presets = api.PRESETS.map((preset) => preset.id);
  return [...presets, ...Object.keys(workspace.layouts).filter((id) => api.CUSTOM_ID.test(id))];
}

/** A layout's name as shown: the preset's label, or the name the reader gave it. @param {ZdWsEditWorkspace} workspace @param {string} id */
function zdWsLayoutLabel(workspace, id) {
  const preset = zdWsEditApi().preset(id);
  if (preset) return preset.label;
  const layout = workspace.layouts[id];
  return layout && layout.name ? layout.name : id;
}

/**
 * Why `name` cannot name a layout ('' when it can): empty, or already the name of another layout (any
 * case; a preset's label counts).
 * @param {ZdWsEditWorkspace} workspace @param {string} name @param {string} [except] the layout being renamed
 */
function zdWsNameProblem(workspace, name, except) {
  const clean = zdWsEditApi().layoutName(name);
  if (!clean) return 'Give the layout a name.';
  const taken = zdWsLayoutIds(workspace).some(
    (id) => id !== except && zdWsLayoutLabel(workspace, id).toLowerCase() === clean.toLowerCase()
  );
  return taken ? `There is a layout called “${clean}” already.` : '';
}

/**
 * The workspace with a new named layout holding a copy of the current one's tiles, made current.
 * @param {ZdWsEditWorkspace} workspace @param {string} name
 * @returns {{ok: true, workspace: ZdWsEditWorkspace, id: string} | {ok: false, reason: string}}
 */
function zdWsSaveLayoutAs(workspace, name) {
  const api = zdWsEditApi();
  const problem = zdWsNameProblem(workspace, name);
  if (problem) return { ok: false, reason: problem };
  const custom = zdWsLayoutIds(workspace).filter((id) => api.CUSTOM_ID.test(id));
  if (custom.length >= api.MAX_CUSTOM)
    return { ok: false, reason: `You can keep ${api.MAX_CUSTOM} layouts of your own; delete one first.` };
  let n = 1;
  while (Object.prototype.hasOwnProperty.call(workspace.layouts, `my-${n}`)) n += 1;
  const id = `my-${n}`;
  const tiles = JSON.parse(JSON.stringify(workspace.layouts[workspace.current].tiles));
  return {
    ok: true,
    id,
    workspace: {
      ...workspace,
      current: id,
      layouts: { ...workspace.layouts, [id]: { name: api.layoutName(name), tiles } },
    },
  };
}

/**
 * The workspace with named layout `id` renamed.
 * @param {ZdWsEditWorkspace} workspace @param {string} id @param {string} name
 * @returns {{ok: true, workspace: ZdWsEditWorkspace} | {ok: false, reason: string}}
 */
function zdWsRenameLayout(workspace, id, name) {
  const api = zdWsEditApi();
  const layout = workspace.layouts[id];
  if (!api.CUSTOM_ID.test(id) || !layout) return { ok: false, reason: 'Only your own layouts can be renamed.' };
  const problem = zdWsNameProblem(workspace, name, id);
  if (problem) return { ok: false, reason: problem };
  return {
    ok: true,
    workspace: { ...workspace, layouts: { ...workspace.layouts, [id]: { ...layout, name: api.layoutName(name) } } },
  };
}

/** The workspace without named layout `id` (the default preset current if it was); unchanged for a preset. @param {ZdWsEditWorkspace} workspace @param {string} id */
function zdWsDeleteLayout(workspace, id) {
  const api = zdWsEditApi();
  if (!api.CUSTOM_ID.test(id) || !Object.prototype.hasOwnProperty.call(workspace.layouts, id)) return workspace;
  const layouts = { ...workspace.layouts };
  delete layouts[id];
  return { ...workspace, layouts, current: workspace.current === id ? api.DEFAULT_PRESET : workspace.current };
}

const zdWsEdit = {
  deleteLayout: zdWsDeleteLayout,
  layoutIds: zdWsLayoutIds,
  layoutLabel: zdWsLayoutLabel,
  moveTileTo: zdWsMoveTileTo,
  nameProblem: zdWsNameProblem,
  renameLayout: zdWsRenameLayout,
  saveLayoutAs: zdWsSaveLayoutAs,
  setActiveTab: zdWsSetActiveTab,
  stackWithNext: zdWsStackWithNext,
  unstack: zdWsUnstack,
};

if (typeof globalThis !== 'undefined') {
  const scope = /** @type {any} */ (globalThis);
  scope.zdWorkspace = Object.assign(scope.zdWorkspace || {}, { edit: zdWsEdit });
}

if (typeof module !== 'undefined' && module.exports) {
  require('./ws-layout.js');
  module.exports = zdWsEdit;
}
