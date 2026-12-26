'use strict';

// The Workspace's Tile style (docs/2026-12-20-style-ideas-research.md, "2026-12-23 round", W1-W4, and "2026-12-26
// round", G7-G10): how every tile is drawn, chosen in the Layout menu. Board is the default (the Workspace's own
// "light studio" tiles); each other style only sets `data-zd-ws-skin` on <html>, and css/workspace.styl draws the
// tiles under it. Nothing about the board changes: the same tiles, order, sizes, focus and layout; the choice is
// kept in this browser apart from the layouts (so an exported layout carries none) and `?reset` clears it. A plain
// script after ws-board.js.

const ZD_WS_TILE_STYLE_KEY = 'zoopdogWorkspaceTileStyle';
const ZD_WS_TILE_STYLES = Object.freeze([
  Object.freeze({ id: 'board', label: 'Board' }),
  Object.freeze({ id: 'window', label: 'Window' }),
  Object.freeze({ id: 'sticky', label: 'Sticky wall' }),
  Object.freeze({ id: 'cork', label: 'Cork board' }),
  Object.freeze({ id: 'folder', label: 'Folder' }),
  Object.freeze({ id: 'pixel', label: 'Pixel' }),
  Object.freeze({ id: 'dashboard', label: 'Dashboard' }),
  Object.freeze({ id: 'callout', label: 'Callout' }),
  Object.freeze({ id: 'luna', label: 'Luna window' }),
]);

/** A known tile style id, else Board. @param {unknown} value @returns {string} */
function zdWsTileStyle(value) {
  return ZD_WS_TILE_STYLES.find(({ id }) => id === value)?.id ?? ZD_WS_TILE_STYLES[0].id;
}

/** Paints `id` on <html> (Board removes the attribute, so the Workspace's own rules apply). @param {Document} document @param {string} id */
function zdWsPaintTileStyle(document, id) {
  if (id === ZD_WS_TILE_STYLES[0].id) document.documentElement.removeAttribute('data-zd-ws-skin');
  else document.documentElement.setAttribute('data-zd-ws-skin', id);
}

/**
 * Puts the Tile style menu into the Layout menu (before Reset), applies the stored style, and keeps a change.
 * @param {ZdWsBoard} board @param {boolean} reset
 */
function zdWsInitTileStyle(board, reset) {
  const { document, el, storage } = board;
  /** @type {string} */
  let current = ZD_WS_TILE_STYLES[0].id;
  try {
    if (reset) storage?.removeItem(ZD_WS_TILE_STYLE_KEY);
    else current = zdWsTileStyle(storage?.getItem(ZD_WS_TILE_STYLE_KEY));
  } catch {
    // Storage only decides what the page starts with; without it the menu still works, from Board.
    current = ZD_WS_TILE_STYLES[0].id;
  }
  zdWsPaintTileStyle(document, current);
  const label = document.createElement('label');
  label.className = 'zd-ws-tile-style';
  label.htmlFor = 'zd-ws-tile-style';
  label.textContent = 'Tile style';
  const select = document.createElement('select');
  select.id = 'zd-ws-tile-style';
  select.className = 'zd-ws-tile-style-menu';
  for (const { id, label: name } of ZD_WS_TILE_STYLES) select.appendChild(new Option(name, id, false, id === current));
  select.value = current;
  label.appendChild(select);
  el['layout-menu'].querySelector('[data-zd-ws-command="reset"]')?.before(label);
  select.addEventListener('change', () => {
    current = zdWsTileStyle(select.value);
    select.value = current;
    zdWsPaintTileStyle(document, current);
    let kept = true;
    try {
      if (current === ZD_WS_TILE_STYLES[0].id) storage?.removeItem(ZD_WS_TILE_STYLE_KEY);
      else storage?.setItem(ZD_WS_TILE_STYLE_KEY, current);
    } catch {
      kept = false; // the style stays for this visit
    }
    const name = select.selectedOptions[0]?.textContent ?? 'Board';
    zdWsAnnounce(board, kept ? `${name} tile style.` : `${name} tile style, for this visit only.`);
  });
}

if (typeof globalThis !== 'undefined') {
  const scope = /** @type {any} */ (globalThis);
  scope.zdWorkspace = Object.assign(scope.zdWorkspace || {}, {
    tileStyle: { KEY: ZD_WS_TILE_STYLE_KEY, STYLES: ZD_WS_TILE_STYLES, normalize: zdWsTileStyle },
  });
}
