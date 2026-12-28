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
    Object.freeze({ id: 'specimen', label: 'Specimen' }),
    Object.freeze({ id: 'exhibit', label: 'Exhibit' }),
    Object.freeze({ id: 'dongho', label: 'Đông Hồ' }),
    Object.freeze({ id: 'northsouth', label: 'North to south' }),
    Object.freeze({ id: 'calm', label: 'Calm reading' }),
    Object.freeze({ id: 'chunky', label: 'Chunky' }),
    Object.freeze({ id: 'bento', label: 'Bento' }),
    Object.freeze({ id: 'airmail', label: 'Air mail' }),
    Object.freeze({ id: 'gachbong', label: 'Gạch bông' }),
    Object.freeze({ id: 'highlighter', label: 'Highlighter' }),
    Object.freeze({ id: 'tufte', label: 'Tufte' }),
  ]);
  const defaultId = options[0].id;
  const popupStyles = Object.freeze([
    Object.freeze({ id: 'standard', label: 'Standard' }),
    Object.freeze({ id: 'pocket', label: 'Pocket' }),
    Object.freeze({ id: 'flashcard', label: 'Flashcard' }),
    Object.freeze({ id: 'glossary', label: 'Glossary' }),
    Object.freeze({ id: 'script-meaning', label: 'Script & Meaning' }),
    Object.freeze({ id: 'hanging', label: 'Hanging' }),
    Object.freeze({ id: 'chips', label: 'Chips' }),
    Object.freeze({ id: 'sense-line', label: 'Sense line' }),
    Object.freeze({ id: 'receipt', label: 'Receipt' }),
    Object.freeze({ id: 'eink', label: 'E-ink' }),
    Object.freeze({ id: 'handout', label: 'Handout' }),
    Object.freeze({ id: 'pixel', label: 'Pixel frame' }),
    Object.freeze({ id: 'sense-mosaic', label: 'Sense Mosaic' }),
    Object.freeze({ id: 'interlinear', label: 'Interlinear Ledger' }),
    Object.freeze({ id: 'anchor-reader', label: 'Anchor Reader' }),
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
   * Runs `update` (a look change the reader picked) as a cross-fade of the page where the browser has
   * same-document View Transitions and the reader has not asked for less motion; anywhere else, or when starting
   * one throws, at once. Either way `update` runs exactly once and the result is the same; only the cross-fade
   * differs. Returns whether a transition was started. docs/2026-12-20-style-ideas-research.md, M1.
   * @param {Window | null | undefined} win @param {() => void} update
   */
  function morph(win, update) {
    const doc = /** @type {any} */ (win?.document);
    let motion = false;
    try {
      motion =
        typeof doc?.startViewTransition === 'function' &&
        typeof win?.matchMedia === 'function' &&
        win.matchMedia('(prefers-reduced-motion: no-preference)').matches === true;
    } catch {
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
      const transition = doc.startViewTransition(once);
      // A skipped transition (a hidden tab, a newer change) rejects `ready`; the change itself still runs.
      if (transition?.ready && typeof transition.ready.catch === 'function') transition.ready.catch(() => {});
      return true;
    } catch {
      once();
      return false;
    }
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
        // apply, not spread syntax: this file is inlined into the popup userscript, and Stay (iOS Safari) runs a
        // script that has three dots before a name in the page world (docs/stay-safari.md).
        menu.replaceChildren.apply(
          menu,
          choices.map(({ id, label }) => {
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
          const picked = menu.value;
          // The stored id is written at once; only the page's change may wait for the cross-fade (morph).
          try {
            storage.write(picked);
          } catch {
            /* keep the current page usable */
          }
          // Only the website's own pages cross-fade; a userscript's popup never animates the host page.
          if (doc.documentElement.hasAttribute('data-zd-site')) morph(doc.defaultView, () => refresh(picked));
          else refresh(picked);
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
    morph,
    create,
    paintSize,
    createSize,
    popupStyles,
    popupStyleKey,
    paintPopupStyle,
  });
})();
