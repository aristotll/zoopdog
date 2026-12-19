'use strict';

// One Workspace tile's markup (docs/2026-12-19-free-layout-shell-plan.md, "Accessibility"): a
// <section> named by its heading, a settings chip per widget setting, a collapse button, and the
// tile's arrange panel (Move earlier / later, Narrower / Wider, Shorter / Taller, Remove) behind
// its "Arrange" button, or open on every tile in Arrange mode. The buttons carry
// `data-zd-ws-action`; the board (ws-board.js) handles them by delegation and owns the state.

/** @typedef {import('./ws-layout').ZdWsTile} ZdWsTile */
/** @typedef {import('./ws-widgets').ZdWsWidget} ZdWsWidget */
/**
 * @typedef {{
 *   section: HTMLElement, body: HTMLElement, panel: HTMLElement,
 *   arrange: HTMLButtonElement, collapse: HTMLButtonElement, title: HTMLElement
 * }} ZdWsTileParts
 */

// The keys every tile's controls answer (ws-board.js, zdWsTileKey), for aria-keyshortcuts.
const ZD_WS_TILE_KEYS = 'Alt+ArrowLeft Alt+ArrowRight Alt+Shift+ArrowLeft Alt+Shift+ArrowRight Alt+Shift+ArrowUp Alt+Shift+ArrowDown';

/** A setting's value as people read it ("Sài Gòn", "Vowels"). @param {import('./ws-layout').ZdWsParamSpec} param @param {string} value */
function zdWsParamLabel(param, value) {
  return (param.labels && Object.prototype.hasOwnProperty.call(param.labels, value)) ? param.labels[value] : value;
}

/** The tile's name in announcements and labels: "Reading (Sài Gòn)", "Guide (Vowels)". @param {ZdWsTile} tile @param {ZdWsWidget} widget */
function zdWsTileName(tile, widget) {
  const [name, param] = Object.entries(widget.params || {})[0] || [];
  return name && param ? `${widget.title} (${zdWsParamLabel(param, tile.params[name])})` : widget.title;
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
    zdWsActionGroup(document, 'move', [['earlier', '←'], ['later', '→']]),
    zdWsActionGroup(document, 'width', [['narrower', '−'], ['wider', '+']]),
    zdWsActionGroup(document, 'height', [['shorter', '−'], ['taller', '+']]),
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

/** The tile header: heading, chips, collapse and arrange buttons. @param {Document} document @param {ZdWsTile} tile @param {ZdWsWidget} widget */
function zdWsTileHeader(document, tile, widget) {
  const header = document.createElement('header');
  header.className = 'zd-ws-tile-head';
  const title = document.createElement('h2');
  title.className = 'zd-ws-tile-title';
  title.id = `zd-ws-title-${tile.id}`;
  title.textContent = widget.title;
  header.appendChild(title);
  for (const [name, param] of Object.entries(widget.params || {})) header.appendChild(zdWsParamChip(document, name, param));
  const tools = document.createElement('div');
  tools.className = 'zd-ws-tile-tools';
  const collapse = zdWsActionButton(document, 'collapse', '⌃', 'zd-ws-icon zd-ws-collapse');
  collapse.setAttribute('aria-controls', `zd-ws-body-${tile.id}`);
  const arrange = zdWsActionButton(document, 'arrange', '⋯', 'zd-ws-icon zd-ws-tile-arrange');
  arrange.setAttribute('aria-controls', `zd-ws-arrange-${tile.id}`);
  tools.append(collapse, arrange);
  header.appendChild(tools);
  return {header, title, collapse, arrange};
}

/** Builds one tile's section; `refresh` then fills in its state. @param {Document} document @param {ZdWsTile} tile @param {ZdWsWidget} widget @returns {ZdWsTileParts} */
function zdWsBuildTile(document, tile, widget) {
  const section = document.createElement('section');
  section.className = 'zd-ws-tile';
  section.dataset.tileId = tile.id;
  section.dataset.widget = tile.widget;
  section.tabIndex = -1;
  section.setAttribute('aria-labelledby', `zd-ws-title-${tile.id}`);
  const {header, title, collapse, arrange} = zdWsTileHeader(document, tile, widget);
  const panel = zdWsArrangePanel(document, tile.id);
  const body = document.createElement('div');
  body.className = 'zd-ws-tile-body';
  body.id = `zd-ws-body-${tile.id}`;
  section.append(header, panel, body);
  return {section, body, panel, arrange, collapse, title};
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
 * Brings a tile's markup in step with its state: sizes, chip values, labels naming the tile, the
 * buttons that cannot act at a limit disabled, collapse and arrange states.
 * @param {ZdWsTileParts} parts @param {ZdWsTile} tile @param {ZdWsWidget} widget
 * @param {{index: number, count: number, open: boolean, arranging: boolean, columns: number, rows: number}} state
 */
function zdWsRefreshTile(parts, tile, widget, state) {
  const {section, panel, arrange, collapse} = parts;
  const name = zdWsTileName(tile, widget);
  const min = (widget.size && widget.size.min) || {w: 1, h: 1};
  section.style.setProperty('--zd-ws-w', String(tile.w));
  section.style.setProperty('--zd-ws-h', String(tile.h));
  section.dataset.w = String(tile.w);
  section.dataset.h = String(tile.h);
  if (tile.params.dialect) section.dataset.dialect = tile.params.dialect;
  for (const select of Array.from(section.querySelectorAll('select[data-zd-ws-param]'))) {
    const chip = /** @type {HTMLSelectElement} */ (select);
    const param = chip.dataset.zdWsParam || '';
    chip.value = tile.params[param];
    chip.dataset.value = tile.params[param];
    const spec = (widget.params || {})[param];
    chip.setAttribute('aria-label', `${widget.title}: ${(spec && spec.label) || param}`);
  }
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
  zdWsSetAction(panel, 'remove', false, `Remove ${name}`);
  const labels = {move: `${state.index + 1} of ${state.count}`, width: `Width ${tile.w}`, height: `Height ${tile.h}`};
  for (const [group, text] of Object.entries(labels)) {
    const label = panel.querySelector(`[data-zd-ws-group="${group}"] .zd-ws-arrange-label`);
    if (label) label.textContent = text;
  }
}

const zdWsTiles = {KEYS: ZD_WS_TILE_KEYS, build: zdWsBuildTile, name: zdWsTileName, refresh: zdWsRefreshTile};

if (typeof globalThis !== 'undefined') {
  const scope = /** @type {any} */ (globalThis);
  scope.zdWorkspace = Object.assign(scope.zdWorkspace || {}, {tiles: zdWsTiles});
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = zdWsTiles;
}
