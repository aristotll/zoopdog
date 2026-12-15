'use strict';

// Shared by the website, its sandboxed dictionary iframe and the built popup userscripts.
const zdLooks = (() => {
  const options = Object.freeze([
    Object.freeze({id: 'classic', label: 'Classic'}),
    Object.freeze({id: 'reading-room', label: 'Reading Room'}),
    Object.freeze({id: 'focus', label: 'Focus'}),
    Object.freeze({id: 'reading-desk', label: 'Reading Desk'}),
    Object.freeze({id: 'compact', label: 'Compact'}),
    Object.freeze({id: 'gallery', label: 'Gallery'})
  ]);
  const defaultId = options[0].id;

  /** @param {unknown} value */
  function isKnown(value) { return options.some(({id}) => id === value); }

  /** @param {unknown} value */
  function normalize(value) { return typeof value === 'string' && isKnown(value) ? value : defaultId; }

  /** @param {HTMLElement} root @param {unknown} value */
  function paint(root, value) { root.dataset.appLook = normalize(value); }

  /**
   * @param {{read: () => unknown, write: (id: string) => void, subscribe?: (receive: (id: unknown) => void) => void}} storage
   * @param {(id: string) => void} apply
   */
  function create(storage, apply) {
    /** @type {Set<HTMLSelectElement>} */
    const menus = new Set();
    /** @type {string} */
    let current = defaultId;
    /** @param {unknown} value */
    function refresh(value) {
      current = normalize(value);
      apply(current);
      for (const menu of menus) menu.value = current;
    }
    try { current = normalize(storage.read()); } catch { /* transient or blocked storage */ }
    refresh(current);
    try { storage.subscribe?.(refresh); } catch { /* persistence can still work without live sync */ }
    return {
      get id() { return current; },
      /** @param {HTMLSelectElement} menu */
      bind(menu) {
        if (menus.has(menu)) return;
        menus.add(menu);
        const doc = menu.ownerDocument;
        menu.replaceChildren(...options.map(({id, label}) => {
          const option = doc.createElement('option');
          option.value = id;
          option.textContent = label;
          return option;
        }));
        menu.value = current;
        menu.addEventListener('change', () => {
          if (!isKnown(menu.value)) {
            menu.value = current;
            return;
          }
          refresh(menu.value);
          try { storage.write(current); } catch { /* keep the current page usable */ }
        });
      }
    };
  }
  return Object.freeze({isKnown, paint, create});
})();
