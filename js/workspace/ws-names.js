'use strict';

// The reader's named layouts in the Layout menu (docs/2026-12-19-free-layout-shell-plan.md, Phase 3):
// "Save as a new layout…" keeps a copy of the board under a name, "Rename this layout…" and "Delete this
// layout" act on a layout of the reader's (the built-in ones are reset instead). Names are typed in a
// small form inside the menu (a labelled field, its error said in the field's description); deleting
// takes a second press. The layouts live in this browser with the rest (ws-layout.js) and in the export
// file. A plain script after ws-board.js; the reducers are ws-edit.js's.

/** The Layout menu's items for the current layout: Reset for a preset, Rename and Delete for one of the reader's. @param {ZdWsBoard} board */
function zdWsRefreshLayoutMenu(board) {
  const menu = board.el['layout-menu'];
  const own = zdWorkspace.layout.CUSTOM_ID.test(board.workspace.current);
  const label = zdWorkspace.edit.layoutLabel(board.workspace, board.workspace.current);
  /** @param {string} command @param {boolean} hidden @param {string} [text] */
  const item = (command, hidden, text) => {
    const button = /** @type {HTMLElement | null} */ (menu.querySelector(`[data-zd-ws-command="${command}"]`));
    if (!button) return;
    button.hidden = hidden;
    if (text !== undefined) button.textContent = text;
  };
  item('reset', own);
  item('rename', !own, `Rename “${label}”…`);
  const del = /** @type {HTMLElement | null} */ (menu.querySelector('[data-zd-ws-command="delete"]'));
  const confirming = Boolean(del && del.dataset.confirm === board.workspace.current);
  item('delete', !own, confirming ? `Press again to delete “${label}”` : `Delete “${label}”`);
}

/** Hides the name form (and, with `refocus`, puts focus back on the menu's first item). @param {ZdWsBoard} board @param {boolean} [refocus] */
function zdWsCloseNameForm(board, refocus = false) {
  const form = board.el['name-form'];
  form.hidden = true;
  delete form.dataset.mode;
  board.el['name-error'].textContent = '';
  board.el['name-input'].removeAttribute('aria-invalid');
  if (refocus) {
    const first = /** @type {HTMLElement | null} */ (board.el['layout-menu'].querySelector('button:not([hidden])'));
    if (first) first.focus();
  }
}

/**
 * Opens the name form for a new layout (a free name offered: "My layout", "My layout 2", ...) or for
 * renaming the current one (its name offered), and focuses the field.
 * @param {ZdWsBoard} board @param {'save-as' | 'rename'} mode
 */
function zdWsOpenNameForm(board, mode) {
  const form = board.el['name-form'];
  const input = /** @type {HTMLInputElement} */ (board.el['name-input']);
  form.dataset.mode = mode;
  form.hidden = false;
  board.el['name-error'].textContent = '';
  input.removeAttribute('aria-invalid');
  board.el['name-label'].textContent = mode === 'rename' ? 'New name for this layout' : 'Name of the new layout';
  board.el['name-submit'].textContent = mode === 'rename' ? 'Rename' : 'Save';
  if (mode === 'rename') input.value = zdWorkspace.edit.layoutLabel(board.workspace, board.workspace.current);
  else {
    let n = 1;
    const free = () => !zdWorkspace.edit.nameProblem(board.workspace, n === 1 ? 'My layout' : `My layout ${n}`);
    while (!free() && n < 100) n += 1;
    input.value = n === 1 ? 'My layout' : `My layout ${n}`;
  }
  input.focus();
  input.select();
}

/** Says why the name was refused, in the field's description. @param {ZdWsBoard} board @param {string} reason */
function zdWsNameRefused(board, reason) {
  board.el['name-error'].textContent = reason;
  board.el['name-input'].setAttribute('aria-invalid', 'true');
  board.el['name-input'].focus();
  zdWsAnnounce(board, reason);
}

/** The name form was sent: save the board as a new layout, or rename the current one. @param {ZdWsBoard} board @param {Event} event */
function zdWsOnNameSubmit(board, event) {
  event.preventDefault();
  const form = board.el['name-form'];
  const name = /** @type {HTMLInputElement} */ (board.el['name-input']).value;
  const result =
    form.dataset.mode === 'rename'
      ? zdWorkspace.edit.renameLayout(board.workspace, board.workspace.current, name)
      : zdWorkspace.edit.saveLayoutAs(board.workspace, name);
  if (!result.ok) {
    zdWsNameRefused(board, result.reason);
    return;
  }
  const renamed = form.dataset.mode === 'rename';
  board.workspace = result.workspace;
  zdWsSave(board);
  zdWsCloseNameForm(board);
  zdWsSetPopover(board, 'layout-menu', false);
  zdWsRefreshBar(board);
  const label = zdWorkspace.edit.layoutLabel(board.workspace, board.workspace.current);
  zdWsAnnounce(board, renamed ? `Layout renamed “${label}”.` : `Saved as “${label}”; changes now go to this layout.`);
  const tab = /** @type {HTMLElement | null} */ (
    board.el.presets.querySelector(`[data-zd-ws-preset="${board.workspace.current}"]`)
  );
  if (tab) tab.focus();
}

/** Deletes the current layout of the reader's on a second press (the first asks); the default preset opens. @param {ZdWsBoard} board */
function zdWsDeleteCurrent(board) {
  const id = board.workspace.current;
  const del = /** @type {HTMLElement | null} */ (
    board.el['layout-menu'].querySelector('[data-zd-ws-command="delete"]')
  );
  if (!del || !zdWorkspace.layout.CUSTOM_ID.test(id)) return;
  const label = zdWorkspace.edit.layoutLabel(board.workspace, id);
  if (del.dataset.confirm !== id) {
    del.dataset.confirm = id;
    zdWsRefreshLayoutMenu(board);
    zdWsAnnounce(board, `Press again to delete “${label}”. This cannot be undone.`);
    return;
  }
  delete del.dataset.confirm;
  board.workspace = zdWorkspace.edit.deleteLayout(board.workspace, id);
  zdWsSave(board);
  zdWsSetPopover(board, 'layout-menu', false);
  zdWsRebuild(board);
  zdWsAnnounce(
    board,
    `Deleted “${label}”. ${zdWorkspace.edit.layoutLabel(board.workspace, board.workspace.current)} layout.`
  );
  board.el.layout.focus();
}

/** Wires the name form; leaving the menu forgets a half-done delete. @param {ZdWsBoard} board */
function zdWsWireNames(board) {
  board.el['name-form'].addEventListener('submit', (event) => zdWsOnNameSubmit(board, event));
  board.el.layout.addEventListener('click', () => {
    const del = /** @type {HTMLElement | null} */ (
      board.el['layout-menu'].querySelector('[data-zd-ws-command="delete"]')
    );
    if (del) delete del.dataset.confirm;
    zdWsCloseNameForm(board);
    zdWsRefreshLayoutMenu(board);
  });
}

const zdWsNames = { refreshMenu: zdWsRefreshLayoutMenu };

if (typeof globalThis !== 'undefined') {
  const scope = /** @type {any} */ (globalThis);
  scope.zdWorkspace = Object.assign(scope.zdWorkspace || {}, { names: zdWsNames });
}
