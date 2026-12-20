'use strict';

// The website's Look picker (docs/look.md): one registry of display styles, the choice kept in this
// browser's localStorage only (never sent anywhere), applied as `data-zd-display` on <html>. Classic
// is the default and sets no attribute, so a Classic page is exactly today's page. css/look.css
// scopes every look's tokens and arrangement under `html[data-zd-display="<id>"]`.
//
// Loaded as a plain script in <head> without `defer`, so a saved look is on <html> before the first
// paint; the picker itself (look-picker.pug, a labelled <select data-zd-look>) is wired once the
// document is parsed. The popup frame (zd-extension/frame.html) loads it too, for `normalize` and
// `apply`: it is sandboxed, has no storage, and gets the page's look in a `look` message.
//
// A look the reader picks cross-fades in (View Transitions) where the browser has them and motion is allowed;
// the saved look on load, a change from another tab and the frame's look switch at once.

/** @typedef {{id: string, label: string}} ZdLook */

/** @type {ReadonlyArray<Readonly<ZdLook>>} Ids are published (stored in browsers): keep them stable. */
const ZD_LOOKS = Object.freeze([
  {id: 'classic', label: 'Classic'},
  {id: 'conversation', label: 'Conversation'},
  {id: 'ledger', label: 'Ledger'},
  {id: 'split', label: 'Split'},
  {id: 'deck', label: 'Deck'},
  {id: 'glass', label: 'Glass'},
  {id: 'paper', label: 'Paper'},
  {id: 'lacquer', label: 'Lacquer'},
  {id: 'press', label: 'Press'},
  {id: 'specimen', label: 'Specimen'},
  {id: 'exhibit', label: 'Exhibit'},
  {id: 'dongho', label: 'Đông Hồ'},
  {id: 'northsouth', label: 'North to south'},
  {id: 'calm', label: 'Calm reading'},
  {id: 'chunky', label: 'Chunky'}
].map((look) => Object.freeze(look)));
const ZD_DEFAULT_LOOK = 'classic';
const ZD_LOOK_STORAGE_KEY = 'zoopdogLook';
const ZD_LOOK_ATTRIBUTE = 'data-zd-display';

/** A registered look id for `value`; anything else (missing, stale, foreign) is Classic. @param {unknown} value */
function zdNormalizeLook(value) {
  return ZD_LOOKS.some((look) => look.id === value) ? /** @type {string} */ (value) : ZD_DEFAULT_LOOK;
}

/** The stored look, or Classic when nothing is stored or storage is denied. @param {Storage | null | undefined} storage */
function zdReadLook(storage) {
  try {
    return zdNormalizeLook(storage ? storage.getItem(ZD_LOOK_STORAGE_KEY) : null);
  } catch (error) {
    return ZD_DEFAULT_LOOK;
  }
}

/** Remembers `id`; false when storage is denied (the page still switches). @param {Storage | null | undefined} storage @param {string} id */
function zdWriteLook(storage, id) {
  try {
    if (!storage) return false;
    storage.setItem(ZD_LOOK_STORAGE_KEY, zdNormalizeLook(id));
    return true;
  } catch (error) {
    return false;
  }
}

/** Puts `id` on `root`; Classic removes the attribute. Returns the look applied. @param {Element} root @param {unknown} id */
function zdApplyLook(root, id) {
  const look = zdNormalizeLook(id);
  if (look === ZD_DEFAULT_LOOK) root.removeAttribute(ZD_LOOK_ATTRIBUTE);
  else root.setAttribute(ZD_LOOK_ATTRIBUTE, look);
  return look;
}

/** The look `root` shows now. @param {Element} root */
function zdCurrentLook(root) {
  return zdNormalizeLook(root.getAttribute(ZD_LOOK_ATTRIBUTE) || ZD_DEFAULT_LOOK);
}

/** `window.localStorage`, or null where reading it throws (a sandboxed frame, blocked storage). @param {Window} win */
function zdLookStorage(win) {
  try {
    return win.localStorage;
  } catch (error) {
    return null;
  }
}

/**
 * Runs `update` (a look change the reader picked) as a cross-fade of the page where the browser has
 * same-document View Transitions and the reader has not asked for less motion; anywhere else, or when starting
 * one throws, at once, as before. Either way `update` runs exactly once and the result (the attribute, the
 * picker, the stored id) is the same; only the cross-fade differs. Returns whether a transition was started.
 * docs/2026-12-20-style-ideas-research.md, M1.
 * @param {Window} win @param {() => void} update
 */
function zdMorphLook(win, update) {
  const document = /** @type {any} */ (win.document);
  let motion = false;
  try {
    motion = typeof document.startViewTransition === 'function' && typeof win.matchMedia === 'function' &&
      win.matchMedia('(prefers-reduced-motion: no-preference)').matches === true;
  } catch (error) {
    motion = false;
  }
  if (!motion) {
    update();
    return false;
  }
  let ran = false;
  const once = () => {
    if (ran) return;
    ran = true;
    update();
  };
  try {
    const transition = document.startViewTransition(once);
    // A skipped transition (a hidden tab, a newer change) rejects `ready`; the change itself still runs.
    if (transition && transition.ready && typeof transition.ready.catch === 'function') transition.ready.catch(() => {});
    return true;
  } catch (error) {
    once();
    return false;
  }
}

/**
 * Applies the stored look to `win`'s document now, wires every `select[data-zd-look]` once the
 * document is parsed, and follows changes made in other same-origin tabs.
 * @param {Window} win
 */
function zdStartLook(win) {
  const document = win.document;
  const root = document.documentElement;
  const storage = zdLookStorage(win);
  /** @type {HTMLSelectElement[]} */
  const pickers = [];
  /** @param {unknown} id */
  const show = (id) => {
    const look = zdApplyLook(root, id);
    for (const picker of pickers) picker.value = look;
    return look;
  };
  show(zdReadLook(storage));
  // Connected before the pickers so a change in another tab during load is not missed.
  win.addEventListener('storage', (event) => {
    if (event.key !== ZD_LOOK_STORAGE_KEY && event.key !== null) return;
    if (storage && event.storageArea && event.storageArea !== storage) return;
    show(zdReadLook(storage));
  });
  const mount = () => {
    for (const element of Array.from(document.querySelectorAll('select[data-zd-look]'))) {
      const picker = /** @type {HTMLSelectElement} */ (element);
      pickers.push(picker);
      picker.value = zdCurrentLook(root);
      // The stored id is written at once; only the page's change may wait for the cross-fade (zdMorphLook).
      picker.addEventListener('change', () => {
        const look = zdNormalizeLook(picker.value);
        zdWriteLook(storage, look);
        zdMorphLook(win, () => { show(look); });
      });
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, {once: true});
  else mount();
  return {show, pickers};
}

const zdLook = {
  ATTRIBUTE: ZD_LOOK_ATTRIBUTE,
  DEFAULT: ZD_DEFAULT_LOOK,
  LOOKS: ZD_LOOKS,
  STORAGE_KEY: ZD_LOOK_STORAGE_KEY,
  apply: zdApplyLook,
  current: zdCurrentLook,
  morph: zdMorphLook,
  normalize: zdNormalizeLook,
  read: zdReadLook,
  start: zdStartLook,
  write: zdWriteLook
};

if (typeof globalThis !== 'undefined') {
  /** @type {any} */ (globalThis).zdLook = zdLook;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = zdLook;
} else if (typeof window !== 'undefined' && window.document) {
  // In the sandboxed popup frame storage is denied, so this shows Classic until the page's `look` message.
  zdStartLook(window);
}
