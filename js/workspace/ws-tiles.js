'use strict';

// One Workspace tile's markup (docs/2026-12-19-free-layout-shell-plan.md, "Accessibility"): a
// <section> named by its heading, a settings chip per setting of the pane it shows, a collapse button,
// and the tile's arrange panel (Move earlier / later, Narrower / Wider, Shorter / Taller, Stack with the
// next tile / Unstack, Remove) behind its "Arrange" button, or open on every tile in Arrange mode. A
// tile with stacked panes (Phase 3) shows a tab list in its header in place of the heading (the tabs
// pattern: arrows, Home, End), over one tab panel per pane; a grip in the header is the pointer's
// handle in Arrange mode (ws-drag.js). The
// buttons carry `data-zd-ws-action`; the board (ws-board.js) handles them by delegation and owns the state.

/** @typedef {import('./ws-layout').ZdWsTile} ZdWsTile */
/** @typedef {import('./ws-layout').ZdWsPane} ZdWsTilePane */
/** @typedef {import('./ws-widgets').ZdWsWidget} ZdWsWidget */
/**
 * @typedef {{
 *   section: HTMLElement, body: HTMLElement, panel: HTMLElement, chips: HTMLElement, tabs: HTMLElement,
 *   arrange: HTMLButtonElement, collapse: HTMLButtonElement, title: HTMLElement
 * }} ZdWsTileParts
 */

// The keys every tile's controls answer (ws-board.js, zdWsTileKey), for aria-keyshortcuts.
const ZD_WS_TILE_KEYS =
  'Alt+ArrowLeft Alt+ArrowRight Alt+Shift+ArrowLeft Alt+Shift+ArrowRight Alt+Shift+ArrowUp Alt+Shift+ArrowDown';

/** A setting's value as people read it ("Sài Gòn", "Vowels"). @param {import('./ws-layout').ZdWsParamSpec} param @param {string} value */
function zdWsParamLabel(param, value) {
  return param.labels && Object.prototype.hasOwnProperty.call(param.labels, value) ? param.labels[value] : value;
}

/** A pane's setting, its default when left out (Text A). @param {ZdWsTilePane} pane @param {ZdWsWidget} widget @param {string} name */
function zdWsPaneValue(pane, widget, name) {
  const param = (widget.params || {})[name];
  return Object.prototype.hasOwnProperty.call(pane.params, name) ? pane.params[name] : param ? param.default : '';
}

/**
 * A pane's name in announcements, labels and tabs: "Reading (Sài Gòn)", "Guide (Vowels)"; on a board with
 * two texts the text it reads too ("Reading (Sài Gòn, Text B)"), and a Text tile is "Text A" or "Text B".
 * @param {ZdWsTilePane} pane @param {ZdWsWidget} widget @param {boolean} [twoTexts]
 */
function zdWsTileName(pane, widget, twoTexts = false) {
  const params = widget.params || {};
  const source = params.source && twoTexts ? zdWsParamLabel(params.source, zdWsPaneValue(pane, widget, 'source')) : '';
  if (pane.widget === 'text') return source || widget.title;
  const parts = Object.keys(params)
    .filter((name) => name !== 'source')
    .slice(0, 1)
    .map((name) => zdWsParamLabel(params[name], zdWsPaneValue(pane, widget, name)));
  if (source) parts.push(source);
  return parts.length ? `${widget.title} (${parts.join(', ')})` : widget.title;
}

/** @param {Document} document @param {string} action @param {string} glyph @param {string} [className] */
function zdWsActionButton(document, action, glyph, className = 'zd-ws-icon') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `zd-ws-button ${className}`;
  button.dataset.zdWsAction = action;
  button.setAttribute('aria-keyshortcuts', ZD_WS_TILE_KEYS);
  const mark = document.createElement('span');
  mark.setAttribute('aria-hidden', 'true');
  mark.textContent = glyph;
  button.appendChild(mark);
  return button;
}

/** A labelled pair of buttons in the arrange panel ("Move ← →"). @param {Document} document @param {string} name @param {[string, string][]} buttons */
function zdWsActionGroup(document, name, buttons) {
  const group = document.createElement('div');
  group.className = 'zd-ws-arrange-group';
  group.dataset.zdWsGroup = name;
  const label = document.createElement('span');
  label.className = 'zd-ws-arrange-label';
  label.setAttribute('aria-hidden', 'true');
  group.appendChild(label);
  for (const [action, glyph] of buttons) group.appendChild(zdWsActionButton(document, action, glyph));
  return group;
}

/** The arrange panel of one tile. @param {Document} document @param {string} id */
function zdWsArrangePanel(document, id) {
  const panel = document.createElement('div');
  panel.className = 'zd-ws-arrange';
  panel.id = `zd-ws-arrange-${id}`;
  panel.setAttribute('role', 'group');
  panel.append(
    zdWsActionGroup(document, 'move', [
      ['earlier', '←'],
      ['later', '→'],
    ]),
    zdWsActionGroup(document, 'width', [
      ['narrower', '−'],
      ['wider', '+'],
    ]),
    zdWsActionGroup(document, 'height', [
      ['shorter', '−'],
      ['taller', '+'],
    ]),
    zdWsActionButton(document, 'stack', 'Stack', 'zd-ws-text-action'),
    zdWsActionButton(document, 'unstack', 'Unstack', 'zd-ws-text-action'),
    zdWsActionButton(document, 'remove', 'Remove', 'zd-ws-remove')
  );
  return panel;
}

/** A settings chip: a native <select> (keyboard, screen readers, the phone's own picker). @param {Document} document @param {string} name @param {import('./ws-layout').ZdWsParamSpec} param */
function zdWsParamChip(document, name, param) {
  const select = document.createElement('select');
  select.className = 'zd-ws-chip';
  select.dataset.zdWsParam = name;
  if (name === 'dialect') select.lang = 'vi';
  for (const value of param.values) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = zdWsParamLabel(param, value);
    select.appendChild(option);
  }
  return select;
}

/** Fills `chips` with a chip per setting of `widget` (the pane the tile shows). @param {HTMLElement} chips @param {ZdWsWidget} widget */
function zdWsFillChips(chips, widget) {
  chips.textContent = '';
  chips.dataset.widget = widget.id;
  for (const [name, param] of Object.entries(widget.params || {}))
    chips.appendChild(zdWsParamChip(chips.ownerDocument, name, param));
}

/** The tile header: grip, heading, chips, collapse and arrange buttons. @param {Document} document @param {ZdWsTile} tile @param {ZdWsWidget} widget */
function zdWsTileHeader(document, tile, widget) {
  const header = document.createElement('header');
  header.className = 'zd-ws-tile-head';
  // The pointer's handle in Arrange mode (ws-drag.js); keyboard moves are the panel's buttons and Alt+arrows.
  const grip = document.createElement('span');
  grip.className = 'zd-ws-grip';
  grip.dataset.zdWsGrip = '';
  grip.setAttribute('aria-hidden', 'true');
  grip.textContent = '⠿';
  const title = document.createElement('h2');
  title.className = 'zd-ws-tile-title';
  title.id = `zd-ws-title-${tile.id}`;
  title.textContent = widget.title;
  const chips = document.createElement('div');
  chips.className = 'zd-ws-chips';
  zdWsFillChips(chips, widget);
  header.append(grip, title, chips);
  const tools = document.createElement('div');
  tools.className = 'zd-ws-tile-tools';
  const collapse = zdWsActionButton(document, 'collapse', '⌃', 'zd-ws-icon zd-ws-collapse');
  collapse.setAttribute('aria-controls', `zd-ws-body-${tile.id}`);
  const arrange = zdWsActionButton(document, 'arrange', '⋯', 'zd-ws-icon zd-ws-tile-arrange');
  arrange.setAttribute('aria-controls', `zd-ws-arrange-${tile.id}`);
  tools.append(collapse, arrange);
  header.appendChild(tools);
  return { header, title, chips, collapse, arrange };
}

/** Builds one tile's section; `refresh` then fills in its state. @param {Document} document @param {ZdWsTile} tile @param {ZdWsWidget} widget @returns {ZdWsTileParts} */
function zdWsBuildTile(document, tile, widget) {
  const section = document.createElement('section');
  section.className = 'zd-ws-tile';
  section.dataset.tileId = tile.id;
  section.dataset.widget = tile.widget;
  section.tabIndex = -1;
  section.setAttribute('aria-labelledby', `zd-ws-title-${tile.id}`);
  const { header, title, chips, collapse, arrange } = zdWsTileHeader(document, tile, widget);
  const panel = zdWsArrangePanel(document, tile.id);
  // In the header, after the (then visually hidden) heading: the tabs name the panes.
  const tabs = document.createElement('div');
  tabs.className = 'zd-ws-tabs';
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-labelledby', title.id);
  tabs.hidden = true;
  header.insertBefore(tabs, chips);
  const body = document.createElement('div');
  body.className = 'zd-ws-tile-body';
  body.id = `zd-ws-body-${tile.id}`;
  section.append(header, panel, body);
  return { section, body, panel, chips, tabs, arrange, collapse, title };
}

/** One pane's body in its tile (a tab panel when the tile has tabs); the board mounts the widget in it. @param {Document} document @param {ZdWsTilePane} pane */
function zdWsBuildPane(document, pane) {
  const element = document.createElement('div');
  element.className = 'zd-ws-pane';
  element.id = `zd-ws-pane-${pane.id}`;
  element.dataset.paneId = pane.id;
  element.dataset.widget = pane.widget;
  return element;
}

/**
 * The tab list and tab panels in step with the tile's panes: one tab per pane (kept, so focus stays on
 * it), the shown one selected and the only tab stop; hidden, with no tab roles, for a single pane. A tab
 * says its widget ("Dictionary"), or its full name when two panes share a widget ("Reading (Hà Nội)").
 * @param {ZdWsTileParts} parts @param {ZdWsTilePane[]} panes @param {string} activeId
 * @param {(pane: ZdWsTilePane) => string} name @param {(pane: ZdWsTilePane) => string} title
 */
function zdWsRefreshTabs(parts, panes, activeId, name, title) {
  const { tabs, body } = parts;
  const document = tabs.ownerDocument;
  const stacked = panes.length > 1;
  tabs.hidden = !stacked;
  parts.section.classList.toggle('is-stacked', stacked);
  const shared = (/** @type {ZdWsTilePane} */ pane) => panes.filter((one) => one.widget === pane.widget).length > 1;
  /** @type {Map<string, HTMLButtonElement>} */
  const known = new Map();
  for (const node of Array.from(tabs.children))
    known.set(/** @type {HTMLElement} */ (node).dataset.paneId || '', /** @type {HTMLButtonElement} */ (node));
  panes.forEach((pane, index) => {
    let tab = known.get(pane.id);
    known.delete(pane.id);
    if (!tab) {
      tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'zd-ws-tab';
      tab.id = `zd-ws-tab-${pane.id}`;
      tab.dataset.paneId = pane.id;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', `zd-ws-pane-${pane.id}`);
    }
    if (tabs.children[index] !== tab) tabs.insertBefore(tab, tabs.children[index] || null);
    const selected = pane.id === activeId;
    const full = name(pane);
    tab.textContent = shared(pane) ? full : title(pane);
    tab.title = full;
    tab.setAttribute('aria-selected', String(selected));
    // Roving: the selected tab is the tile's one tab stop (a button's own), the others are reached by arrows.
    if (selected) tab.removeAttribute('tabindex');
    else tab.tabIndex = -1;
  });
  for (const tab of known.values()) tab.remove();
  for (const node of Array.from(body.children)) {
    const element = /** @type {HTMLElement} */ (node);
    if (!element.dataset.paneId) continue;
    element.hidden = element.dataset.paneId !== activeId;
    if (stacked) {
      element.setAttribute('role', 'tabpanel');
      element.setAttribute('aria-labelledby', `zd-ws-tab-${element.dataset.paneId}`);
    } else {
      element.removeAttribute('role');
      element.removeAttribute('aria-labelledby');
    }
  }
}

/** @param {HTMLElement} root @param {string} action @param {boolean} disabled @param {string} label */
function zdWsSetAction(root, action, disabled, label) {
  const button = /** @type {HTMLButtonElement | null} */ (root.querySelector(`[data-zd-ws-action="${action}"]`));
  if (!button) return;
  button.disabled = disabled;
  button.setAttribute('aria-label', label);
  button.title = label;
}

/**
 * The chips of the pane on show: rebuilt when that pane's widget changed, each set to its value; the
 * Text A / Text B chip only on a board with two texts.
 * @param {ZdWsTileParts} parts @param {ZdWsTilePane} pane @param {ZdWsWidget} widget @param {boolean} twoTexts
 */
function zdWsRefreshChips(parts, pane, widget, twoTexts) {
  if (parts.chips.dataset.widget !== widget.id) zdWsFillChips(parts.chips, widget);
  for (const select of Array.from(parts.chips.querySelectorAll('select[data-zd-ws-param]'))) {
    const chip = /** @type {HTMLSelectElement} */ (select);
    const param = chip.dataset.zdWsParam || '';
    const value = zdWsPaneValue(pane, widget, param);
    chip.value = value;
    chip.dataset.value = value;
    chip.hidden = param === 'source' && !twoTexts;
    const spec = (widget.params || {})[param];
    chip.setAttribute('aria-label', `${widget.title}: ${(spec && spec.label) || param}`);
  }
}

/**
 * Brings a tile's markup in step with its state: sizes, the title, chips and tabs of the pane on show,
 * labels naming the tile, the buttons that cannot act at a limit disabled, collapse and arrange states.
 * `state.widget` finds a pane's widget, `state.min` is the smallest size all its panes allow.
 * @param {ZdWsTileParts} parts @param {ZdWsTile} tile
 * @param {{index: number, count: number, open: boolean, arranging: boolean, columns: number, rows: number,
 *   widget: (id: string) => ZdWsWidget, min: {w: number, h: number}, twoTexts: boolean, maxTabs: number,
 *   nextPanes: number}} state
 */
function zdWsRefreshTile(parts, tile, state) {
  const { section, panel, arrange, collapse } = parts;
  const panes = [{ id: tile.id, widget: tile.widget, params: tile.params }, ...(tile.tabs || [])];
  const pane = panes[Math.min(tile.active || 0, panes.length - 1)];
  const widget = state.widget(pane.widget);
  const paneName = (/** @type {ZdWsTilePane} */ one) => zdWsTileName(one, state.widget(one.widget), state.twoTexts);
  const name = paneName(pane);
  const min = state.min;
  section.style.setProperty('--zd-ws-w', String(tile.w));
  section.style.setProperty('--zd-ws-h', String(tile.h));
  section.dataset.w = String(tile.w);
  section.dataset.h = String(tile.h);
  section.dataset.widget = pane.widget;
  // The heading names the widget; its chips (dialect, section, Text A / B) say the rest.
  parts.title.textContent = widget.title;
  if (pane.params.dialect) section.dataset.dialect = pane.params.dialect;
  else delete section.dataset.dialect;
  zdWsRefreshChips(parts, pane, widget, state.twoTexts);
  zdWsRefreshTabs(parts, panes, pane.id, paneName, (one) => state.widget(one.widget).title);
  const collapsed = Boolean(tile.collapsed);
  section.classList.toggle('is-collapsed', collapsed);
  parts.body.hidden = collapsed;
  collapse.setAttribute('aria-expanded', String(!collapsed));
  zdWsSetAction(section, 'collapse', false, `${collapsed ? 'Expand' : 'Collapse'} ${name}`);
  const open = state.open || state.arranging;
  panel.hidden = !open;
  arrange.setAttribute('aria-expanded', String(open));
  zdWsSetAction(section, 'arrange', state.arranging, `Arrange ${name}`);
  panel.setAttribute('aria-label', `Arrange ${name}`);
  zdWsSetAction(panel, 'earlier', state.index === 0, `Move ${name} earlier`);
  zdWsSetAction(panel, 'later', state.index === state.count - 1, `Move ${name} later`);
  zdWsSetAction(panel, 'narrower', tile.w <= min.w, `Make ${name} narrower`);
  zdWsSetAction(panel, 'wider', tile.w >= state.columns, `Make ${name} wider`);
  zdWsSetAction(panel, 'shorter', tile.h <= min.h, `Make ${name} shorter`);
  zdWsSetAction(panel, 'taller', tile.h >= state.rows, `Make ${name} taller`);
  zdWsSetAction(
    panel,
    'stack',
    state.index === state.count - 1 || panes.length + state.nextPanes > state.maxTabs,
    `Stack the next tile into ${name} as a tab`
  );
  zdWsSetAction(panel, 'unstack', panes.length < 2, `Unstack ${name} into a tile of its own`);
  zdWsSetAction(
    panel,
    'remove',
    false,
    panes.length > 1
      ? `Remove ${name} and its ${panes.length - 1} other tab${panes.length > 2 ? 's' : ''}`
      : `Remove ${name}`
  );
  const labels = { move: `${state.index + 1} of ${state.count}`, width: `Width ${tile.w}`, height: `Height ${tile.h}` };
  for (const [group, text] of Object.entries(labels)) {
    const label = panel.querySelector(`[data-zd-ws-group="${group}"] .zd-ws-arrange-label`);
    if (label) label.textContent = text;
  }
}

const zdWsTiles = {
  KEYS: ZD_WS_TILE_KEYS,
  build: zdWsBuildTile,
  buildPane: zdWsBuildPane,
  name: zdWsTileName,
  refresh: zdWsRefreshTile,
};

if (typeof globalThis !== 'undefined') {
  const scope = /** @type {any} */ (globalThis);
  scope.zdWorkspace = Object.assign(scope.zdWorkspace || {}, { tiles: zdWsTiles });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = zdWsTiles;
}
