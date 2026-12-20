'use strict';

// Pointer drag in Arrange mode (docs/2026-12-19-free-layout-shell-plan.md, Phase 3): press a tile's grip
// (⠿, shown only in Arrange mode, so a touch screen cannot drag a tile by accident) and move: the tile
// follows the pointer, and when it is over another tile it takes that tile's place; the others glide out
// of the way (ws-board.js, zdWsGlide; no motion for readers who ask for less). Letting go keeps the
// order and says where the tile went; Escape (or a cancelled pointer) puts every tile back. Near the top
// or bottom of the window the page scrolls. Keyboard moves stay as they were (the arrange panel's
// buttons, Alt+arrows). A plain script after ws-board.js.

// The pointer must move this far (px) before a press on the grip becomes a drag.
const ZD_WS_DRAG_SLOP = 4;
// Within this distance (px) of the window's top or bottom edge, a drag scrolls the page.
const ZD_WS_DRAG_EDGE = 56;
const ZD_WS_DRAG_SCROLL = 14;

/**
 * The index of the tile (other than `skip`) whose box holds `point`, or -1.
 * @param {{left: number, top: number, right: number, bottom: number}[]} rects @param {{x: number, y: number}} point @param {number} skip
 */
function zdWsDropTarget(rects, point, skip) {
  return rects.findIndex(
    (rect, index) =>
      index !== skip && point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom
  );
}

/**
 * @typedef {{
 *   id: string, pointerId: number, start: {x: number, y: number}, grab: {x: number, y: number},
 *   started: boolean, original: import('./ws-layout').ZdWsLayout, over: string | null, grip: HTMLElement
 * }} ZdWsDrag
 */

/** The dragged tile's section. @param {ZdWsBoard} board @param {ZdWsDrag} drag */
function zdWsDragSection(board, drag) {
  const entry = board.entries.get(drag.id);
  return entry ? entry.parts.section : null;
}

/** Puts the dragged tile under the pointer (a translation from where the grid lays it). @param {ZdWsBoard} board @param {ZdWsDrag} drag @param {{x: number, y: number}} point */
function zdWsFollow(board, drag, point) {
  const section = zdWsDragSection(board, drag);
  if (!section) return;
  section.style.transform = '';
  const box = section.getBoundingClientRect();
  section.style.transform = `translate(${point.x - drag.grab.x - box.left}px, ${point.y - drag.grab.y - box.top}px)`;
}

/** Moves the dragged tile to the place of the tile under the pointer, if any (once per tile entered). @param {ZdWsBoard} board @param {ZdWsDrag} drag @param {{x: number, y: number}} point */
function zdWsDragOver(board, drag, point) {
  const tiles = zdWsLayoutNow(board).tiles;
  const from = tiles.findIndex((tile) => tile.id === drag.id);
  const rects = tiles.map((tile) => {
    const entry = board.entries.get(tile.id);
    return entry ? entry.parts.section.getBoundingClientRect() : { left: 0, top: 0, right: -1, bottom: -1 };
  });
  const target = zdWsDropTarget(rects, point, from);
  const over = target === -1 ? null : tiles[target].id;
  // A tile that just moved under the pointer is not taken again until the pointer leaves it.
  if (over === drag.over) return;
  drag.over = over;
  if (target === -1) return;
  zdWsCommit(board, zdWorkspace.edit.moveTileTo(zdWsLayoutNow(board), drag.id, target), '');
}

/** Scrolls the page while the pointer is near the window's top or bottom edge. @param {ZdWsBoard} board @param {{x: number, y: number}} point */
function zdWsDragScroll(board, point) {
  const win = board.win;
  if (typeof win.scrollBy !== 'function') return;
  if (point.y < ZD_WS_DRAG_EDGE) win.scrollBy(0, -ZD_WS_DRAG_SCROLL);
  else if (point.y > win.innerHeight - ZD_WS_DRAG_EDGE) win.scrollBy(0, ZD_WS_DRAG_SCROLL);
}

/**
 * Ends a drag: the tile glides from under the pointer into its place (motion allowed), the board leaves
 * the dragging state, and the live region says where it went; `cancel` puts the original order back.
 * @param {ZdWsBoard} board @param {ZdWsDrag} drag @param {boolean} cancel
 */
function zdWsEndDrag(board, drag, cancel) {
  const section = zdWsDragSection(board, drag);
  const name = zdWsTileNameById(board, drag.id);
  board.dragging = null;
  board.el.board.classList.remove('is-dragging-tile');
  if (drag.grip.releasePointerCapture && drag.grip.hasPointerCapture && drag.grip.hasPointerCapture(drag.pointerId))
    drag.grip.releasePointerCapture(drag.pointerId);
  if (!section) return;
  const offset = section.style.transform;
  section.style.transform = '';
  section.classList.remove('is-dragging');
  if (!drag.started) return;
  if (cancel) {
    zdWsCommit(board, drag.original, `${name} put back.`);
    return;
  }
  if (offset && zdWsMotionOk(board.win) && typeof section.animate === 'function') {
    section.animate([{ transform: offset }, { transform: 'none' }], {
      duration: ZD_WS_GLIDE_MS,
      easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)',
    });
  }
  const tiles = zdWsLayoutNow(board).tiles;
  const index = tiles.findIndex((tile) => tile.id === drag.id);
  zdWsAnnounce(board, `${name} moved to ${index + 1} of ${tiles.length}.`);
}

/**
 * Wires pointer drag on the board: a press on a grip in Arrange mode starts it; moves and the release are
 * read on the document (the grip captures the pointer where the browser can).
 * @param {ZdWsBoard} board
 */
function zdWsWireDrag(board) {
  const { document } = board;
  /** @type {ZdWsDrag | null} */
  let drag = null;
  board.el.board.addEventListener('pointerdown', (event) => {
    const grip = /** @type {HTMLElement | null} */ (/** @type {Element} */ (event.target).closest('[data-zd-ws-grip]'));
    const section = grip ? /** @type {HTMLElement | null} */ (grip.closest('.zd-ws-tile')) : null;
    if (!grip || !section || !board.arranging || drag || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    const box = section.getBoundingClientRect();
    drag = {
      id: section.dataset.tileId || '',
      pointerId: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      grab: { x: event.clientX - box.left, y: event.clientY - box.top },
      started: false,
      original: zdWsLayoutNow(board),
      over: null,
      grip,
    };
    if (typeof grip.setPointerCapture === 'function') grip.setPointerCapture(event.pointerId);
  });
  document.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const point = { x: event.clientX, y: event.clientY };
    if (!drag.started) {
      if (Math.hypot(point.x - drag.start.x, point.y - drag.start.y) < ZD_WS_DRAG_SLOP) return;
      drag.started = true;
      board.dragging = drag.id;
      board.el.board.classList.add('is-dragging-tile');
      const section = zdWsDragSection(board, drag);
      if (section) section.classList.add('is-dragging');
    }
    event.preventDefault();
    zdWsDragOver(board, drag, point);
    zdWsFollow(board, drag, point);
    zdWsDragScroll(board, point);
  });
  /** @param {Event} event @param {boolean} cancel */
  const finish = (event, cancel) => {
    const pointer = /** @type {PointerEvent} */ (event);
    if (!drag || (pointer.pointerId !== undefined && pointer.pointerId !== drag.pointerId)) return;
    const done = drag;
    drag = null;
    zdWsEndDrag(board, done, cancel);
  };
  document.addEventListener('pointerup', (event) => finish(event, false));
  document.addEventListener('pointercancel', (event) => finish(event, true));
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && drag && drag.started) {
        event.preventDefault();
        event.stopImmediatePropagation();
        finish(event, true);
      }
    },
    true
  );
}

const zdWsDrag = { dropTarget: zdWsDropTarget, SLOP: ZD_WS_DRAG_SLOP };

if (typeof globalThis !== 'undefined') {
  const scope = /** @type {any} */ (globalThis);
  scope.zdWorkspace = Object.assign(scope.zdWorkspace || {}, { drag: zdWsDrag });
}
