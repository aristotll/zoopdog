'use strict';

// Shared by the website, its sandboxed dictionary iframe and the built popup userscripts.
const zdLooks = (() => {
  const options = Object.freeze([
    Object.freeze({ id: 'classic', label: 'Classic' }),
    Object.freeze({ id: 'reading-room', label: 'Reading Room' }),
    Object.freeze({ id: 'focus', label: 'Focus' }),
    Object.freeze({ id: 'reading-desk', label: 'Reading Desk' }),
    Object.freeze({ id: 'compact', label: 'Compact' }),
    Object.freeze({ id: 'gallery', label: 'Gallery' }),
    Object.freeze({ id: 'ledger', label: 'Ledger' }),
    Object.freeze({ id: 'conversation', label: 'Conversation' }),
    Object.freeze({ id: 'ledger-sheet', label: 'Ledger Sheet' }),
    Object.freeze({ id: 'split', label: 'Split' }),
    Object.freeze({ id: 'deck', label: 'Deck' }),
    Object.freeze({ id: 'glass', label: 'Glass' }),
    Object.freeze({ id: 'paper', label: 'Paper' }),
    Object.freeze({ id: 'lacquer', label: 'Lacquer' }),
    Object.freeze({ id: 'press', label: 'Press' }),
  ]);
  const defaultId = options[0].id;
  const popupStyles = Object.freeze([
    Object.freeze({ id: 'standard', label: 'Standard' }),
    Object.freeze({ id: 'pocket', label: 'Pocket' }),
    Object.freeze({ id: 'flashcard', label: 'Flashcard' }),
    Object.freeze({ id: 'glossary', label: 'Glossary' }),
    Object.freeze({ id: 'script-meaning', label: 'Script & Meaning' }),
  ]);
  const popupStyleKey = 'zd.popup-style';
  /** @param {HTMLElement} root @param {unknown} value */
  function paintPopupStyle(root, value) {
    root.dataset.zdPopupStyle = popupStyles.find(({ id }) => id === value)?.id ?? popupStyles[0].id;
  }

  /** @param {unknown} value */
  function isKnown(value) {
    return options.some(({ id }) => id === value);
  }

  /** @param {unknown} value */
  function normalize(value) {
    return typeof value === 'string' && isKnown(value) ? value : defaultId;
  }

  /** @param {HTMLElement} root @param {unknown} value */
  function paint(root, value) {
    root.dataset.appLook = normalize(value);
  }

  /**
   * @param {{read: () => unknown, write: (id: string) => void, subscribe?: (receive: (id: unknown) => void) => void}} storage
   * @param {(id: string) => void} apply
   * @param {ReadonlyArray<{id: string, label: string}>} [choices]
   */
  function create(storage, apply, choices = options) {
    /** @param {unknown} value */
    const known = (value) => choices.some(({ id }) => id === value);
    /** @param {unknown} value */
    const safe = (value) => choices.find(({ id }) => id === value)?.id ?? choices[0].id;
    /** @type {Set<HTMLSelectElement>} */
    const menus = new Set();
    /** @type {string} */
    let current = choices[0].id;
    /** @param {unknown} value */
    function refresh(value) {
      current = safe(value);
      apply(current);
      for (const menu of menus) menu.value = current;
    }
    try {
      current = safe(storage.read());
    } catch {
      /* transient or blocked storage */
    }
    refresh(current);
    try {
      storage.subscribe?.(refresh);
    } catch {
      /* persistence can still work without live sync */
    }
    return {
      get id() {
        return current;
      },
      /** @param {HTMLSelectElement} menu */
      bind(menu) {
        if (menus.has(menu)) return;
        menus.add(menu);
        const doc = menu.ownerDocument;
        menu.replaceChildren(
          ...choices.map(({ id, label }) => {
            const option = doc.createElement('option');
            option.value = id;
            option.textContent = label;
            return option;
          })
        );
        menu.value = current;
        menu.addEventListener('change', () => {
          if (!known(menu.value)) {
            menu.value = current;
            return;
          }
          refresh(menu.value);
          try {
            storage.write(current);
          } catch {
            /* keep the current page usable */
          }
        });
      },
    };
  }
  /** @param {HTMLElement} root @param {boolean} enabled */
  function paintSize(root, enabled) {
    root.toggleAttribute('data-large-type', enabled);
  }

  /**
   * @param {{read: () => unknown, write: (enabled: boolean) => void, subscribe?: (receive: (value: unknown) => void) => void}} storage
   * @param {(enabled: boolean) => void} apply
   */
  function createSize(storage, apply) {
    /** @type {Set<HTMLButtonElement>} */
    const buttons = new Set();
    let enabled = false;
    /** @param {unknown} value */
    function refresh(value) {
      enabled = value === true;
      apply(enabled);
      for (const button of buttons) button.setAttribute('aria-pressed', String(enabled));
    }
    try {
      enabled = storage.read() === true;
    } catch {
      /* storage is optional */
    }
    refresh(enabled);
    try {
      storage.subscribe?.(refresh);
    } catch {
      /* can still change this document */
    }
    return {
      get enabled() {
        return enabled;
      },
      /** @param {HTMLElement} anchor */
      mountAfter(anchor) {
        const button = anchor.ownerDocument.createElement('button');
        button.type = 'button';
        button.className = 'zd-large-type';
        button.textContent = 'Large Type';
        button.setAttribute('aria-pressed', String(enabled));
        button.addEventListener('click', () => {
          refresh(!enabled);
          try {
            storage.write(enabled);
          } catch {
            /* keep current document usable */
          }
        });
        buttons.add(button);
        anchor.after(button);
      },
    };
  }

  return Object.freeze({
    options,
    isKnown,
    paint,
    create,
    paintSize,
    createSize,
    popupStyles,
    popupStyleKey,
    paintPopupStyle,
  });
})();
