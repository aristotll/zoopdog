'use strict';

// The Find palette (docs/2026-12-19-free-layout-shell-plan.md, Phase 3; direction E's command palette on
// the Board): Ctrl+K (⌘K on a Mac) or the bar's Find button opens a dialog with one field; typing narrows
// a list of commands (add a tile, open a layout, go to a tile or tab, Arrange, look up the word at the
// caret, save / rename / delete / reset a layout, export, import, Classic). It follows the combobox and
// listbox pattern: the field keeps focus, ↑ / ↓ move the active option (aria-activedescendant), Enter
// runs it, Escape closes and puts focus back where it was. Matching ignores case and Vietnamese marks
// ("sai gon" finds "Sài Gòn"). A plain script after ws-board.js.

/** @typedef {{id: string, label: string, hint: string, run: () => void}} ZdWsCommand */

// The list shows at most this many matches.
const ZD_WS_PALETTE_MAX = 40;

/** `text` lower-cased without Vietnamese marks (đ → d), for matching. @param {string} text */
function zdWsFold(text) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase();
}

/**
 * The commands that match `query` (every word of it inside the label or hint), best first: label starts
 * with the query, then a word of it does, then the rest in list order. An empty query keeps them all.
 * @param {ZdWsCommand[]} commands @param {string} query
 */
function zdWsFilterCommands(commands, query) {
  const folded = zdWsFold(query).trim();
  if (!folded) return commands.slice(0, ZD_WS_PALETTE_MAX);
  const words = folded.split(/\s+/);
  /** @type {{command: ZdWsCommand, rank: number, index: number}[]} */
  const scored = [];
  for (const [index, command] of commands.entries()) {
    const label = zdWsFold(command.label);
    const haystack = `${label} ${zdWsFold(command.hint)}`;
    if (!words.every((word) => haystack.includes(word))) continue;
    let rank = 2;
    if (label.startsWith(folded)) rank = 0;
    else if (label.split(/[\s(·:,]+/).some((part) => part.startsWith(words[0]))) rank = 1;
    scored.push({ command, rank, index });
  }
  scored.sort((a, b) => a.rank - b.rank || a.index - b.index);
  return scored.slice(0, ZD_WS_PALETTE_MAX).map((item) => item.command);
}

/** The Add commands: one per widget, and one per value of its first setting ("Add Reading · Sài Gòn"). @param {ZdWsBoard} board */
function zdWsAddCommands(board) {
  /** @type {ZdWsCommand[]} */
  const commands = [];
  for (const widget of zdWorkspace.widgets.list()) {
    const [name, param] = Object.entries(widget.params || {}).find(([key]) => key !== 'source') || [];
    if (!name || !param) {
      commands.push({
        id: `add-${widget.id}`,
        label: `Add ${widget.title}`,
        hint: 'New tile',
        run: () => zdWsAdd(board, widget.id),
      });
      continue;
    }
    for (const value of param.values) {
      const label = (param.labels && param.labels[value]) || value;
      commands.push({
        id: `add-${widget.id}-${value}`,
        label: `Add ${widget.title} · ${label}`,
        hint: 'New tile',
        run: () => zdWsAdd(board, widget.id, { [name]: value }),
      });
    }
  }
  return commands;
}

/** Go-to commands: one per tile, one per tab of a stacked tile (which it shows). @param {ZdWsBoard} board */
function zdWsGoCommands(board) {
  /** @type {ZdWsCommand[]} */
  const commands = [];
  const twoTexts = zdWsTwoTexts(board);
  for (const tile of zdWsLayoutNow(board).tiles) {
    const panes = zdWorkspace.layout.panes(tile);
    panes.forEach((pane, index) => {
      const widget = zdWorkspace.widgets.get(pane.widget);
      if (!widget) return;
      const name = zdWorkspace.tiles.name(pane, widget, twoTexts);
      commands.push({
        id: `go-${pane.id}`,
        label: `Go to ${name}`,
        hint: panes.length > 1 ? 'Tab' : 'Tile',
        run: () => {
          let layout = zdWorkspace.edit.setActiveTab(zdWsLayoutNow(board), tile.id, index);
          layout = zdWorkspace.layout.setCollapsed(layout, tile.id, false);
          zdWsCommit(board, layout, '');
          zdWsFocusTile(board, tile.id);
          const entry = board.entries.get(tile.id);
          if (entry && typeof entry.parts.section.scrollIntoView === 'function')
            entry.parts.section.scrollIntoView({ block: 'nearest' });
          zdWsAnnounce(board, `${name}.`);
        },
      });
    });
  }
  return commands;
}

/** Every command the palette offers now. @param {ZdWsBoard} board @param {HTMLElement | null} opener @returns {ZdWsCommand[]} */
function zdWsCommands(board, opener) {
  const own = zdWorkspace.layout.CUSTOM_ID.test(board.workspace.current);
  const field = opener && opener.matches('.zd-ws-text') ? /** @type {HTMLTextAreaElement} */ (opener) : null;
  const menu = (/** @type {string} */ command) => () => {
    zdWsSetPopover(board, 'layout-menu', true);
    const item = /** @type {HTMLElement | null} */ (
      board.el['layout-menu'].querySelector(`[data-zd-ws-command="${command}"]`)
    );
    if (item) item.click();
  };
  const layouts = zdWorkspace.edit
    .layoutIds(board.workspace)
    .filter((id) => id !== board.workspace.current)
    .map((id) => ({
      id: `layout-${id}`,
      label: `Open ${zdWorkspace.edit.layoutLabel(board.workspace, id)}`,
      hint: 'Layout',
      run: () => zdWsSwitchPreset(board, id),
    }));
  /** @type {(ZdWsCommand | null)[]} */
  const actions = [
    zdWsHasDictionary(board)
      ? {
          id: 'lookup',
          label: 'Look up the word at the caret',
          hint: 'Dictionary',
          run: () => {
            zdWsKeyLookup(board, field);
          },
        }
      : null,
    {
      id: 'arrange',
      label: board.arranging ? 'Leave Arrange mode' : 'Arrange tiles',
      hint: 'Board',
      run: () => zdWsToggleArrange(board),
    },
    { id: 'save-as', label: 'Save as a new layout…', hint: 'Layout', run: menu('save-as') },
    own ? { id: 'rename', label: 'Rename this layout…', hint: 'Layout', run: menu('rename') } : null,
    own ? { id: 'delete', label: 'Delete this layout…', hint: 'Layout', run: menu('delete') } : null,
    own ? null : { id: 'reset', label: 'Reset this layout', hint: 'Layout', run: () => zdWsResetPreset(board) },
    { id: 'export', label: 'Export layouts to a file', hint: 'Layout', run: () => zdWsExport(board) },
    { id: 'import', label: 'Import layouts from a file', hint: 'Layout', run: () => board.el['import-file'].click() },
    { id: 'classic', label: 'Open the Classic page', hint: 'Classic', run: () => board.el.classic.click() },
  ];
  return [...layouts, ...zdWsGoCommands(board), ...zdWsAddCommands(board), ...actions.filter((item) => item !== null)];
}

/**
 * The palette of one board: open / close, the list for the field's text, the keys.
 * @param {ZdWsBoard} board
 */
function zdWsCreatePalette(board) {
  const { document } = board;
  const root = board.el.palette;
  const input = /** @type {HTMLInputElement} */ (document.getElementById('zd-ws-palette-input'));
  const list = /** @type {HTMLElement} */ (document.getElementById('zd-ws-palette-list'));
  const empty = /** @type {HTMLElement} */ (document.getElementById('zd-ws-palette-empty'));
  /** @type {{all: ZdWsCommand[], shown: ZdWsCommand[], active: number, opener: HTMLElement | null}} */
  const state = { all: [], shown: [], active: 0, opener: null };
  const setActive = (/** @type {number} */ index) => {
    state.active = state.shown.length ? (index + state.shown.length) % state.shown.length : 0;
    Array.from(list.children).forEach((option, i) => option.setAttribute('aria-selected', String(i === state.active)));
    const current = list.children[state.active];
    if (current) {
      input.setAttribute('aria-activedescendant', current.id);
      if (typeof current.scrollIntoView === 'function') current.scrollIntoView({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
  };
  const showMatches = () => {
    state.shown = zdWsFilterCommands(state.all, input.value);
    list.textContent = '';
    state.shown.forEach((command, index) => {
      const option = document.createElement('li');
      option.id = `zd-ws-palette-option-${index}`;
      option.className = 'zd-ws-palette-option';
      option.setAttribute('role', 'option');
      option.dataset.index = String(index);
      const label = document.createElement('span');
      label.textContent = command.label;
      const hint = document.createElement('span');
      hint.className = 'zd-ws-palette-hint';
      hint.textContent = command.hint;
      option.append(label, hint);
      list.appendChild(option);
    });
    empty.hidden = state.shown.length > 0;
    setActive(0);
  };
  const close = (/** @type {boolean} */ refocus) => {
    if (root.hidden) return;
    root.hidden = true;
    board.el.find.setAttribute('aria-expanded', 'false');
    if (refocus && state.opener && state.opener.isConnected) state.opener.focus();
  };
  const run = (/** @type {number} */ index) => {
    const command = state.shown[index];
    if (!command) return;
    close(true);
    command.run();
  };
  const open = () => {
    const active = /** @type {HTMLElement | null} */ (document.activeElement);
    state.opener = active && active !== document.body && !root.contains(active) ? active : board.el.find;
    for (const name of /** @type {('tray' | 'layout-menu')[]} */ (['tray', 'layout-menu']))
      if (!board.el[name].hidden) zdWsSetPopover(board, name, false);
    state.all = zdWsCommands(board, state.opener);
    input.value = '';
    root.hidden = false;
    board.el.find.setAttribute('aria-expanded', 'true');
    showMatches();
    input.focus();
  };
  zdWsPaletteEvents({ root, input, list }, { state, showMatches, setActive, run, close });
  return {
    open,
    close,
    get isOpen() {
      return !root.hidden;
    },
    commands: () => state.all,
    shown: () => state.shown,
  };
}

/**
 * The palette's events: typing narrows the list; ↑ / ↓ move, Enter runs, Escape closes (Tab stays in the
 * field); the pointer picks an option; a press on the backdrop closes.
 * @param {{root: HTMLElement, input: HTMLInputElement, list: HTMLElement}} parts
 * @param {{state: {active: number}, showMatches: () => void, setActive: (index: number) => void, run: (index: number) => void, close: (refocus: boolean) => void}} api
 */
function zdWsPaletteEvents(parts, api) {
  const { root, input, list } = parts;
  input.addEventListener('input', api.showMatches);
  input.addEventListener('keydown', (event) => {
    /** @type {Record<string, () => void>} */
    const keys = {
      ArrowDown: () => api.setActive(api.state.active + 1),
      ArrowUp: () => api.setActive(api.state.active - 1),
      Enter: () => api.run(api.state.active),
      Escape: () => api.close(true),
      Tab: () => {},
    };
    if (!Object.prototype.hasOwnProperty.call(keys, event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    keys[event.key]();
  });
  const optionOf = (/** @type {Event} */ event) =>
    /** @type {HTMLElement | null} */ (/** @type {Element} */ (event.target).closest('[role="option"]'));
  list.addEventListener('mousemove', (event) => {
    const option = optionOf(event);
    if (option && Number(option.dataset.index) !== api.state.active) api.setActive(Number(option.dataset.index));
  });
  list.addEventListener('click', (event) => {
    const option = optionOf(event);
    if (option) api.run(Number(option.dataset.index));
  });
  root.addEventListener('click', (event) => {
    if (/** @type {Element} */ (event.target).closest('[data-zd-ws-command="palette-close"]')) api.close(true);
  });
}

/** Wires the Find button and Ctrl+K / ⌘K (anywhere on the page, even in a text field). @param {ZdWsBoard} board */
function zdWsWirePalette(board) {
  const palette = zdWsCreatePalette(board);
  board.palette = palette;
  board.el.find.addEventListener('click', () => (palette.isOpen ? palette.close(true) : palette.open()));
  board.document.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    event.preventDefault();
    if (palette.isOpen) palette.close(true);
    else palette.open();
  });
}

const zdWsPalette = { filter: zdWsFilterCommands, fold: zdWsFold, MAX: ZD_WS_PALETTE_MAX };

if (typeof globalThis !== 'undefined') {
  const scope = /** @type {any} */ (globalThis);
  scope.zdWorkspace = Object.assign(scope.zdWorkspace || {}, { palette: zdWsPalette });
}
