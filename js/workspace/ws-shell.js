'use strict';

// The Workspace's controls and boot (docs/2026-12-19-free-layout-shell-plan.md, Phase 1): the top
// bar (preset tabs, Add, Arrange, Layout, Classic; on a phone the last four sit in a bottom bar),
// the tiles' buttons and keys, export to and import from a file, and `zdWsStart`, which reads the
// saved layout (or the presets) and renders the board. A plain script after ws-board.js.

/** @typedef {import('./ws-layout').ZdWsLayout} ZdWsShellLayout */

// Alt with the arrow keys on a tile's controls, as listed in each control's aria-keyshortcuts.
const ZD_WS_KEY_ACTIONS = Object.freeze({
  'Alt+ArrowLeft': 'earlier',
  'Alt+ArrowRight': 'later',
  'Alt+Shift+ArrowLeft': 'narrower',
  'Alt+Shift+ArrowRight': 'wider',
  'Alt+Shift+ArrowUp': 'shorter',
  'Alt+Shift+ArrowDown': 'taller',
});

/** The Classic page for the pane of the tile last focused, or for the current preset. @param {ZdWsBoard} board */
function zdWsClassicHref(board) {
  const entry = board.lastTile ? board.entries.get(board.lastTile) : null;
  const pane = entry ? zdWsShownPane(entry) : null;
  // A Guide tile opens the guide at its section (pronguide.html#vowels).
  if (pane && pane.widget.classic) {
    const value = pane.widget.classicParam ? pane.pane.params[pane.widget.classicParam] : '';
    return value ? `${pane.widget.classic}#${value}` : pane.widget.classic;
  }
  const preset = zdWorkspace.layout.preset(board.workspace.current);
  return preset ? preset.classic : 'index.html';
}

/** The layout buttons of the bar: the presets, then the reader's named layouts (rebuilt when they change). @param {ZdWsBoard} board */
function zdWsBuildLayoutTabs(board) {
  const presets = board.el.presets;
  presets.textContent = '';
  for (const id of zdWorkspace.edit.layoutIds(board.workspace)) {
    const button = board.document.createElement('button');
    button.type = 'button';
    button.className = zdWorkspace.layout.preset(id) ? 'zd-ws-preset' : 'zd-ws-preset zd-ws-preset-own';
    button.dataset.zdWsPreset = id;
    button.textContent = zdWorkspace.edit.layoutLabel(board.workspace, id);
    presets.appendChild(button);
  }
}

/** Preset tabs, Arrange, the Layout menu and the Classic link in step with the state. @param {ZdWsBoard} board */
function zdWsRefreshBar(board) {
  const ids = zdWorkspace.edit.layoutIds(board.workspace);
  const shown = Array.from(board.el.presets.querySelectorAll('[data-zd-ws-preset]'));
  if (
    shown.length !== ids.length ||
    shown.some(
      (button, i) =>
        button.getAttribute('data-zd-ws-preset') !== ids[i] ||
        button.textContent !== zdWorkspace.edit.layoutLabel(board.workspace, ids[i])
    )
  )
    zdWsBuildLayoutTabs(board);
  for (const button of Array.from(board.el.presets.querySelectorAll('[data-zd-ws-preset]'))) {
    const pressed = button.getAttribute('data-zd-ws-preset') === board.workspace.current;
    button.setAttribute('aria-pressed', String(pressed));
    // On a phone the layouts scroll sideways: keep the current one in view.
    if (pressed && typeof button.scrollIntoView === 'function')
      button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  zdWsRefreshLayoutMenu(board);
  board.el.arrange.setAttribute('aria-pressed', String(board.arranging));
  board.el.board.classList.toggle('is-arranging', board.arranging);
  board.document.documentElement.classList.toggle('zd-ws-arranging', board.arranging);
  board.el.hint.hidden = !board.arranging;
  board.el.classic.setAttribute('href', zdWsClassicHref(board));
}

/**
 * A move or resize from a tile button or key. A button keeps focus (or hands it to its tile at a
 * limit); a key leaves focus on the control it was pressed on, which moved with its tile.
 * @param {ZdWsBoard} board @param {string} id @param {string} action @param {boolean} [fromKey]
 */
function zdWsArrangeTile(board, id, action, fromKey = false) {
  const api = zdWorkspace.layout;
  const layout = zdWsLayoutNow(board);
  const name = zdWsTileNameById(board, id);
  /** @type {Record<string, () => ZdWsShellLayout>} */
  const reducers = {
    earlier: () => api.moveTile(layout, id, -1),
    later: () => api.moveTile(layout, id, 1),
    narrower: () => api.resizeTile(layout, id, -1, 0, board.specs),
    wider: () => api.resizeTile(layout, id, 1, 0, board.specs),
    shorter: () => api.resizeTile(layout, id, 0, -1, board.specs),
    taller: () => api.resizeTile(layout, id, 0, 1, board.specs),
  };
  const next = reducers[action]();
  const tiles = next.tiles;
  const index = tiles.findIndex((tile) => tile.id === id);
  const tile = tiles[index];
  const message =
    action === 'earlier' || action === 'later'
      ? `${name} moved to ${index + 1} of ${tiles.length}.`
      : `${name}: width ${tile.w} of ${api.MAX_COLUMNS}, height ${tile.h} of ${api.MAX_ROWS}.`;
  if (!zdWsCommit(board, next, message)) zdWsAnnounce(board, `${name} cannot go further.`);
  const active = board.document.activeElement;
  if (!fromKey || !active || active === board.document.body) zdWsFocusTile(board, id, action);
}

/** Removes a tile and puts focus on its neighbour (or on Add when the board is empty). @param {ZdWsBoard} board @param {string} id */
function zdWsRemove(board, id) {
  const layout = zdWsLayoutNow(board);
  const index = layout.tiles.findIndex((tile) => tile.id === id);
  const name = zdWsTileNameById(board, id);
  if (board.openPanel === id) board.openPanel = null;
  if (board.lastTile === id) board.lastTile = null;
  zdWsCommit(board, zdWorkspace.layout.removeTile(layout, id), `Removed ${name}.`);
  zdWsRefreshBar(board);
  const tiles = zdWsLayoutNow(board).tiles;
  const next = tiles[Math.min(index, tiles.length - 1)];
  if (next) zdWsFocusTile(board, next.id);
  else board.el.add.focus();
}

/** Opens or closes one tile's arrange panel (outside Arrange mode). @param {ZdWsBoard} board @param {string} id */
function zdWsTogglePanel(board, id) {
  board.openPanel = board.openPanel === id ? null : id;
  zdWsRefreshAll(board);
  const entry = board.entries.get(id);
  if (!entry) return;
  if (board.openPanel === id) {
    const first = /** @type {HTMLButtonElement | null} */ (entry.parts.panel.querySelector('button:not([disabled])'));
    if (first) first.focus();
  } else entry.parts.arrange.focus();
}

/** A click on any tile button (by its data-zd-ws-action). @param {ZdWsBoard} board @param {Event} event */
function zdWsOnTileClick(board, event) {
  const target = /** @type {Element} */ (event.target);
  const button = target.closest('[data-zd-ws-action]');
  const section = target.closest('.zd-ws-tile');
  if (!button || !section) return;
  const id = /** @type {string} */ (/** @type {HTMLElement} */ (section).dataset.tileId);
  const action = /** @type {string} */ (/** @type {HTMLElement} */ (button).dataset.zdWsAction);
  const entry = board.entries.get(id);
  if (!entry) return;
  const paneElement = /** @type {HTMLElement | null} */ (target.closest('.zd-ws-pane'));
  const pane = paneElement ? entry.panes.get(paneElement.dataset.paneId || '') : null;
  if (action === 'remove') zdWsRemove(board, id);
  else if (action === 'arrange') zdWsTogglePanel(board, id);
  else if (action === 'retry' && pane && pane.widget.group) zdWsLoadGroup(board, pane.widget.group);
  else if (action === 'stack' || action === 'unstack') zdWsStackAction(board, id, action);
  else if (action === 'collapse') {
    const collapsed = !entry.tile.collapsed;
    zdWsCommit(
      board,
      zdWorkspace.layout.setCollapsed(zdWsLayoutNow(board), id, collapsed),
      `${zdWsTileNameById(board, id)} ${collapsed ? 'collapsed' : 'expanded'}.`
    );
  } else if (/** @type {string[]} */ (Object.values(ZD_WS_KEY_ACTIONS)).includes(action))
    zdWsArrangeTile(board, id, action);
}

/**
 * Stacks the next tile into tile `id` as tabs, or splits the tab on show into a tile of its own; focus
 * stays on the button (or the tile at a limit) and the live region says what happened.
 * @param {ZdWsBoard} board @param {string} id @param {'stack' | 'unstack'} action
 */
function zdWsStackAction(board, id, action) {
  const layout = zdWsLayoutNow(board);
  const name = zdWsTileNameById(board, id);
  if (action === 'stack') {
    const index = layout.tiles.findIndex((tile) => tile.id === id);
    const next = layout.tiles[index + 1];
    const nextName = next ? zdWsTileNameById(board, next.id) : '';
    if (
      !zdWsCommit(
        board,
        zdWorkspace.edit.stackWithNext(layout, id, board.specs),
        `${nextName} stacked into ${name} as a tab.`
      )
    ) {
      zdWsAnnounce(board, `${name} cannot take another tab.`);
    }
  } else {
    const result = zdWorkspace.edit.unstack(layout, id, board.specs);
    if (result.id && zdWsCommit(board, result.layout, '')) zdWsAnnounce(board, `${name} is a tile of its own again.`);
  }
  zdWsFocusTile(board, id, action);
}

/** Shows pane `paneId` of tile `id` (a tab picked); focus goes to its tab. @param {ZdWsBoard} board @param {string} id @param {string} paneId */
function zdWsShowTab(board, id, paneId) {
  const entry = board.entries.get(id);
  if (!entry) return;
  const index = zdWorkspace.layout.panes(entry.tile).findIndex((pane) => pane.id === paneId);
  zdWsCommit(board, zdWorkspace.edit.setActiveTab(zdWsLayoutNow(board), id, index), '');
  const tab = /** @type {HTMLElement | null} */ (entry.parts.tabs.querySelector(`[data-pane-id="${paneId}"]`));
  if (tab) tab.focus({ preventScroll: true });
}

/** A click on a tab, or the tabs pattern's keys on one (arrows, Home, End: the tab is shown at once). @param {ZdWsBoard} board @param {Event} event */
function zdWsOnTabEvent(board, event) {
  const tab = /** @type {HTMLElement | null} */ (/** @type {Element} */ (event.target).closest('[role="tab"]'));
  const section = tab ? /** @type {HTMLElement | null} */ (tab.closest('.zd-ws-tile')) : null;
  if (!tab || !section) return false;
  const id = section.dataset.tileId || '';
  if (event.type === 'click') {
    zdWsShowTab(board, id, tab.dataset.paneId || '');
    return true;
  }
  const keyEvent = /** @type {KeyboardEvent} */ (event);
  if (keyEvent.altKey || keyEvent.ctrlKey || keyEvent.metaKey) return false;
  const tabs = Array.from(/** @type {HTMLElement} */ (tab.parentElement).children);
  const at = tabs.indexOf(tab);
  /** @type {Record<string, number>} */
  const moves = {
    ArrowLeft: at - 1,
    ArrowUp: at - 1,
    ArrowRight: at + 1,
    ArrowDown: at + 1,
    Home: 0,
    End: tabs.length - 1,
  };
  if (!Object.prototype.hasOwnProperty.call(moves, keyEvent.key)) return false;
  event.preventDefault();
  const target = /** @type {HTMLElement} */ (tabs[(moves[keyEvent.key] + tabs.length) % tabs.length]);
  zdWsShowTab(board, id, target.dataset.paneId || '');
  return true;
}

/** A settings chip changed. @param {ZdWsBoard} board @param {Event} event */
function zdWsOnTileChange(board, event) {
  const chip = /** @type {HTMLSelectElement} */ (event.target);
  const section = chip.closest('.zd-ws-tile');
  const param = chip.dataset ? chip.dataset.zdWsParam : undefined;
  if (!section || !param) return;
  const id = /** @type {string} */ (/** @type {HTMLElement} */ (section).dataset.tileId);
  const next = zdWorkspace.layout.setParam(zdWsLayoutNow(board), id, param, chip.value, board.specs);
  if (zdWsCommit(board, next, '')) zdWsAnnounce(board, `${zdWsTileNameById(board, id)} shown.`);
}

/** Alt+arrows on a tile's controls (not in a text field or a menu, which use the arrows themselves). @param {ZdWsBoard} board @param {KeyboardEvent} event */
function zdWsOnTileKey(board, event) {
  if (!event.altKey || event.ctrlKey || event.metaKey) return;
  const target = /** @type {Element} */ (event.target);
  if (target.closest('textarea, input, select, [contenteditable="true"]')) return;
  const section = target.closest('.zd-ws-tile');
  const combo = `Alt+${event.shiftKey ? 'Shift+' : ''}${event.key}`;
  const action = /** @type {Record<string, string>} */ (ZD_WS_KEY_ACTIONS)[combo];
  if (!section || !action) return;
  event.preventDefault();
  zdWsArrangeTile(board, /** @type {string} */ (/** @type {HTMLElement} */ (section).dataset.tileId), action, true);
}

/** Shows or hides a bar popover (the Add tray, the Layout menu). @param {ZdWsBoard} board @param {'tray' | 'layout-menu'} name @param {boolean} open */
function zdWsSetPopover(board, name, open) {
  const button = name === 'tray' ? board.el.add : board.el.layout;
  board.el[name].hidden = !open;
  button.setAttribute('aria-expanded', String(open));
  if (open) {
    const other = name === 'tray' ? 'layout-menu' : 'tray';
    if (!board.el[other].hidden) zdWsSetPopover(board, other, false);
    const first = /** @type {HTMLElement | null} */ (board.el[name].querySelector('button'));
    if (first) first.focus();
  }
}

/** Escape closes the open popover or tile panel and returns focus to its button. @param {ZdWsBoard} board @param {KeyboardEvent} event */
function zdWsOnEscape(board, event) {
  if (event.key !== 'Escape') return;
  for (const name of /** @type {('tray' | 'layout-menu')[]} */ (['tray', 'layout-menu'])) {
    if (!board.el[name].hidden) {
      zdWsSetPopover(board, name, false);
      (name === 'tray' ? board.el.add : board.el.layout).focus();
      event.preventDefault();
      return;
    }
  }
  if (board.openPanel && !board.arranging) {
    event.preventDefault();
    zdWsTogglePanel(board, board.openPanel);
  }
}

/**
 * Adds a tile of `widget` at the end of the board and focuses it. A second Text tile edits Text B, so
 * adding one is how a comparison starts (Phase 3).
 * @param {ZdWsBoard} board @param {string} widget @param {Record<string, string>} [params]
 */
function zdWsAdd(board, widget, params) {
  const layout = zdWsLayoutNow(board);
  const texts = layout.tiles.flatMap((tile) => zdWorkspace.layout.panes(tile)).filter((pane) => pane.widget === 'text');
  const chosen =
    params ||
    (widget === 'text' && texts.length && !texts.some((pane) => pane.params.source === 'b')
      ? { source: 'b' }
      : undefined);
  const result = zdWorkspace.layout.addTile(layout, widget, board.specs, { params: chosen });
  zdWsSetPopover(board, 'tray', false);
  if (!result.id) {
    zdWsAnnounce(board, `The board is full (${zdWorkspace.layout.MAX_TILES} tiles).`);
    board.el.add.focus();
    return;
  }
  const id = result.id;
  zdWsCommit(board, result.layout, '');
  zdWsAnnounce(
    board,
    `Added ${zdWsTileNameById(board, id)}, ${result.layout.tiles.length} of ${result.layout.tiles.length}.`
  );
  zdWsFocusTile(board, id);
  const entry = board.entries.get(id);
  if (entry && typeof entry.parts.section.scrollIntoView === 'function')
    entry.parts.section.scrollIntoView({ block: 'nearest' });
}

/**
 * Switches to a layout (a preset or one of the reader's). The reader's texts stay; the previous preset's
 * samples, untouched, give way to this preset's (a homophone list of a greeting shows little).
 * @param {ZdWsBoard} board @param {string} id
 */
function zdWsSwitchPreset(board, id) {
  if (!Object.prototype.hasOwnProperty.call(board.workspace.layouts, id) || board.workspace.current === id) return;
  const preset = zdWorkspace.layout.preset(id);
  const previous = zdWorkspace.layout.preset(board.workspace.current);
  if (preset && previous) {
    if (board.texts.a === previous.sample) board.texts.a = preset.sample;
    if (board.texts.b === (previous.sampleB || '') && preset.sampleB) board.texts.b = preset.sampleB;
  }
  board.workspace = { ...board.workspace, current: id };
  zdWsSave(board);
  zdWsRebuild(board);
  zdWsAnnounce(board, `${zdWorkspace.edit.layoutLabel(board.workspace, id)} layout.`);
}

/** Toggles Arrange mode. @param {ZdWsBoard} board */
function zdWsToggleArrange(board) {
  board.arranging = !board.arranging;
  board.openPanel = null;
  zdWsRefreshAll(board);
  zdWsRefreshBar(board);
  const root = board.document.documentElement;
  if (root.classList.contains('zd-ws-reading-rail') || root.classList.contains('zd-ws-source-dock'))
    zdWsRequestDraw(board);
  zdWsAnnounce(
    board,
    board.arranging
      ? 'Arrange mode on. Move and resize tiles with the buttons on each tile, or with Alt and the arrow keys.'
      : 'Arrange mode off.'
  );
}

/** Downloads the workspace as a JSON file (nothing is sent anywhere). @param {ZdWsBoard} board */
function zdWsExport(board) {
  const document = board.document;
  // The page's own Blob and URL (a jsdom window in the tests has its own).
  const win = /** @type {Window & {Blob: typeof Blob, URL: typeof URL}} */ (/** @type {unknown} */ (board.win));
  if (typeof win.Blob !== 'function' || !win.URL || typeof win.URL.createObjectURL !== 'function') {
    zdWsAnnounce(board, 'This browser cannot save files from the page.');
    return;
  }
  const url = win.URL.createObjectURL(
    new win.Blob([zdWorkspace.layout.exportText(board.workspace)], { type: 'application/json' })
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = 'zoopdog-workspace.json';
  link.hidden = true;
  document.body.appendChild(link);
  link.click();
  link.remove();
  win.setTimeout(() => win.URL.revokeObjectURL(url), 1000);
  zdWsSetPopover(board, 'layout-menu', false);
  zdWsAnnounce(board, 'Layout saved as zoopdog-workspace.json.');
}

/** Says why a file was not imported. @param {ZdWsBoard} board @param {string} reason */
function zdWsImportFailed(board, reason) {
  zdWsNotice(board, `Layout not imported: ${reason}`);
  zdWsAnnounce(board, `Layout not imported: ${reason}`);
  return false;
}

/** Applies an imported file's text: the whole workspace, or a notice saying why not. @param {ZdWsBoard} board @param {string} text */
function zdWsApplyImport(board, text) {
  const result = zdWorkspace.layout.importText(text, board.specs);
  if (!result.ok) return zdWsImportFailed(board, result.reason);
  board.workspace = result.workspace;
  zdWsSave(board);
  zdWsRebuild(board);
  zdWsNotice(board, result.repaired ? 'Layout imported; tiles this version does not know were left out.' : '');
  zdWsAnnounce(board, 'Layout imported.');
  return true;
}

/** A picked file's text (FileReader where File#text is missing). @param {Window} win @param {Blob} file @returns {Promise<string>} */
function zdWsReadFile(win, file) {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new /** @type {Window & {FileReader: typeof FileReader}} */ (
      /** @type {unknown} */ (win)
    ).FileReader();
    reader.addEventListener('load', () => resolve(String(reader.result)));
    reader.addEventListener('error', () => reject(reader.error));
    reader.readAsText(file);
  });
}

/** Reads the file the reader picked. @param {ZdWsBoard} board */
function zdWsOnImportFile(board) {
  const input = /** @type {HTMLInputElement} */ (board.el['import-file']);
  const file = input.files && input.files[0];
  input.value = '';
  zdWsSetPopover(board, 'layout-menu', false);
  if (!file) return Promise.resolve(false);
  if (file.size > zdWorkspace.layout.MAX_FILE_BYTES)
    return Promise.resolve(zdWsImportFailed(board, 'The file is too large to be a workspace layout.'));
  return zdWsReadFile(board.win, file).then(
    (text) => zdWsApplyImport(board, text),
    () => zdWsImportFailed(board, 'The file could not be read.')
  );
}

/** Puts the current preset back to its built-in layout. @param {ZdWsBoard} board */
function zdWsResetPreset(board) {
  const id = board.workspace.current;
  const preset = zdWorkspace.layout.preset(id);
  board.workspace = zdWorkspace.layout.withLayout(board.workspace, zdWorkspace.layout.presetLayout(id, board.specs));
  zdWsSave(board);
  zdWsRebuild(board);
  zdWsSetPopover(board, 'layout-menu', false);
  zdWsAnnounce(board, `${preset ? preset.label : 'The'} layout is back to its built-in tiles.`);
}

/** The preset tabs and the Add tray's buttons, from the registries. @param {ZdWsBoard} board */
function zdWsBuildBar(board) {
  const document = board.document;
  zdWsBuildLayoutTabs(board);
  for (const widget of zdWorkspace.widgets.list()) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'zd-ws-tray-item';
    button.dataset.zdWsAdd = widget.id;
    const title = document.createElement('span');
    title.className = 'zd-ws-tray-title';
    title.textContent = widget.title;
    const text = document.createElement('span');
    text.className = 'zd-ws-tray-text';
    text.textContent = widget.description;
    button.append(title, text);
    board.el.tray.appendChild(button);
  }
}

/** Wires the bar, the board and the keys. @param {ZdWsBoard} board */
function zdWsWire(board) {
  const { el, document } = board;
  el.presets.addEventListener('click', (event) => {
    const button = /** @type {Element} */ (event.target).closest('[data-zd-ws-preset]');
    if (button) zdWsSwitchPreset(board, /** @type {string} */ (button.getAttribute('data-zd-ws-preset')));
  });
  el.add.addEventListener('click', () => zdWsSetPopover(board, 'tray', el.tray.hidden));
  el.tray.addEventListener('click', (event) => {
    const button = /** @type {Element} */ (event.target).closest('[data-zd-ws-add]');
    if (button) zdWsAdd(board, /** @type {string} */ (button.getAttribute('data-zd-ws-add')));
  });
  el.arrange.addEventListener('click', () => zdWsToggleArrange(board));
  el.layout.addEventListener('click', () => zdWsSetPopover(board, 'layout-menu', el['layout-menu'].hidden));
  el['layout-menu'].addEventListener('click', (event) => {
    const command = /** @type {Element} */ (event.target).closest('[data-zd-ws-command]');
    const name = command ? command.getAttribute('data-zd-ws-command') : null;
    if (name === 'export') zdWsExport(board);
    else if (name === 'import') el['import-file'].click();
    else if (name === 'reset') zdWsResetPreset(board);
    else if (name === 'save-as' || name === 'rename') zdWsOpenNameForm(board, name);
    else if (name === 'delete') zdWsDeleteCurrent(board);
    else if (name === 'name-cancel') zdWsCloseNameForm(board, true);
  });
  el['import-file'].addEventListener('change', () => {
    zdWsOnImportFile(board);
  });
  el.board.addEventListener('click', (event) => {
    if (!zdWsOnTabEvent(board, event)) zdWsOnTileClick(board, event);
  });
  el.board.addEventListener('change', (event) => zdWsOnTileChange(board, event));
  el.board.addEventListener('keydown', (event) => {
    if (!zdWsOnTabEvent(board, event)) zdWsOnTileKey(board, event);
  });
  el.board.addEventListener('focusin', (event) => {
    const section = /** @type {Element} */ (event.target).closest('.zd-ws-tile');
    if (!section) return;
    board.lastTile = /** @type {HTMLElement} */ (section).dataset.tileId || null;
    el.classic.setAttribute('href', zdWsClassicHref(board));
  });
  el.board.addEventListener('focusin', (event) => {
    const field = /** @type {Element} */ (event.target).closest('.zd-ws-text');
    if (field) board.lastField = /** @type {HTMLTextAreaElement} */ (field);
  });
  zdWsWireNames(board);
  zdWsWireDrag(board);
  zdWsWirePalette(board);
  const dismiss = el.notice.querySelector('[data-zd-ws-command="dismiss"]');
  if (dismiss) dismiss.addEventListener('click', () => zdWsNotice(board, ''));
  document.addEventListener('keydown', (event) => zdWsOnEscape(board, event));
}

/** The message for how the saved layout was read (nothing for a normal start). @param {string} status @param {boolean} reset */
function zdWsStartNotice(status, reset) {
  if (reset) return 'The saved layout was cleared; the built-in layouts are shown.';
  if (status === 'invalid') return 'The saved layout could not be read, so the built-in layouts are shown.';
  if (status === 'unavailable')
    return 'This browser is not keeping layouts (storage is blocked), so changes last until you leave the page.';
  return '';
}

/** `?reset` in the address clears the saved layout (a way back that always works), then leaves the address. @param {Window} win @param {Storage | null} storage */
function zdWsResetFromAddress(win, storage) {
  if (!/(?:^\?|&)reset(?:=|&|$)/.test(win.location.search)) return false;
  zdWorkspace.layout.clear(storage);
  try {
    win.history.replaceState(null, '', win.location.pathname + win.location.hash);
  } catch (error) {
    // A file:// page may refuse; the reset is done either way.
    return true;
  }
  return true;
}

/**
 * Boots the Workspace in `win`: reads the saved layout (or the presets), builds the bar and renders
 * the board. `options.loadScript` replaces the <script> loader (tests); `options.storage` the storage;
 * `options.loadText` the reader of the site's files and `options.dictionary` parts of the dictionary
 * service (ws-dictionary.js: its database, adapter or digest), both for the tests.
 * @param {Window} win
 * @param {{loadScript?: (src: string) => Promise<void>, storage?: Storage | null, loadText?: (url: string) => Promise<string>,
 *   dictionary?: Record<string, unknown>}} [options]
 * @returns {ZdWsBoard}
 */
function zdWsStart(win, options = {}) {
  const document = win.document;
  const storage = options.storage !== undefined ? options.storage : zdWsStorage(win);
  const reset = zdWsResetFromAddress(win, storage);
  const specs = zdWorkspace.widgets.specs();
  const read = zdWorkspace.layout.read(storage, specs);
  /** @type {Record<string, HTMLElement>} */
  const el = {};
  for (const name of ZD_WS_ELEMENT_IDS)
    el[name] = /** @type {HTMLElement} */ (document.getElementById(`zd-ws-${name}`));
  // The current preset's samples; a layout of the reader's starts with Pronunciation's and Compare's.
  const preset = zdWorkspace.layout.preset(read.workspace.current);
  const compare = zdWorkspace.layout.preset('compare');
  const texts = {
    a: (preset || zdWorkspace.layout.preset(zdWorkspace.layout.DEFAULT_PRESET) || { sample: '' }).sample,
    b: preset ? preset.sampleB || '' : (compare && compare.sampleB) || '',
  };
  /** @type {ZdWsBoard} */
  const board = {
    win,
    document,
    storage,
    specs,
    workspace: read.workspace,
    texts,
    arranging: false,
    openPanel: null,
    entries: new Map(),
    lastTile: null,
    textTimer: undefined,
    drawPending: false,
    pronCache: new Map(),
    homophoneCache: new Map(),
    savingWarned: read.status === 'unavailable',
    el,
    dragging: null,
    lastField: null,
    palette: null,
    data: zdWorkspace.data.create(win, options.loadText),
    dictionary: null,
    dictionaryOptions: options.dictionary || {},
    loader: zdWorkspace.widgets.createLoader(
      options.loadScript || ((src) => zdWorkspace.widgets.appendScript(document, src))
    ),
  };
  zdWsInitBoardPresentations(board, reset);
  zdWsInitTileStyle(board, reset);
  zdWsBuildBar(board);
  zdWsWire(board);
  zdWsNotice(board, zdWsStartNotice(read.status, reset));
  zdWsRender(board);
  zdWsRefreshBar(board);
  document.documentElement.classList.add('zd-ws-ready');
  zdWorkspace.current = board;
  return board;
}

if (typeof globalThis !== 'undefined') {
  const scope = /** @type {any} */ (globalThis);
  scope.zdWorkspace = Object.assign(scope.zdWorkspace || {}, { start: zdWsStart });
}

if (
  typeof window !== 'undefined' &&
  window.document &&
  window.document.getElementById('zd-ws-board') &&
  !(/** @type {any} */ (window).zdWorkspaceManualStart)
) {
  zdBrowserRuntime.runWhenReady(window.document, () => zdWsStart(window));
}
