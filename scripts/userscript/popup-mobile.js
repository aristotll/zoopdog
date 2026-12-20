// Shared by the public and Local userscripts. The presentation never changes the lookup,
// retargets actions, or asks the dictionary for pronunciation/example data it did not return.
const zooMobileLayouts = [
  { id: 'classic', label: 'Classic' },
  { id: 'quick-sheet', label: 'Quick Sheet' },
  { id: 'inline-gloss', label: 'Inline Gloss' },
  { id: 'word-chip', label: 'Word Chip' },
  { id: 'study-card', label: 'Study Card' },
  { id: 'compare', label: 'Compare' },
];
const zooMobileReadings = [
  { id: 'classic', label: 'All (existing)' },
  { id: 'kana', label: 'Kana only' },
  { id: 'jyutping', label: 'Jyutping only' },
  { id: 'nom', label: 'Hán–Nôm only' },
  { id: 'tap', label: 'Reveal on tap' },
  { id: 'off', label: 'Off' },
];
const zooMobileMedia = '(pointer: coarse)';

function zooIsTouchLayout() {
  return window.matchMedia?.(zooMobileMedia).matches === true;
}

/** @param {string} id @param {string} value @param {Array<{id: string, label: string}>} options @param {(id: string) => void} apply */
function zooMobilePreference(id, value, options, apply) {
  const read = () => (typeof GM_getValue === 'function' ? GM_getValue(id, value) : value);
  return zdLooks.create(
    {
      read,
      write(next) {
        if (typeof GM_setValue === 'function') GM_setValue(id, next);
      },
      subscribe(receive) {
        if (typeof GM_addValueChangeListener === 'function') {
          GM_addValueChangeListener(id, () => {
            try {
              receive(read());
            } catch {
              /* keep the usable in-memory preference */
            }
          });
        }
      },
    },
    apply,
    options
  );
}

let zooMobileReading = /** @type {ReturnType<typeof zooMobilePreference> | null} */ (null);

function zooStartMobileReading() {
  if (!zooIsTouchLayout() || zooMobileReading) return;
  const marker = document.createElement('span');
  marker.id = 'zoopdog-userscript-mobile-reading';
  marker.hidden = true;
  const options = Array.from(zooMobileReadings);
  let revealed = /** @type {Element | null} */ (null);
  zooMobileReading = zooMobilePreference('zd.mobile-reading', 'classic', options, (id) => {
    marker.dataset.zdReading = id;
    revealed?.removeAttribute('data-zd-revealed');
    revealed = null;
  });
  document.documentElement.appendChild(marker);
  // Capture the original touch target before the popup can cover it. Defer
  // the visual change until the normal lookup has read the word's coordinates.
  /** @param {Event} event */
  function reveal(event) {
    if (!marker.isConnected) document.documentElement.appendChild(marker);
    if (
      marker.dataset.zdReading !== 'tap' ||
      !(event.target instanceof Element) ||
      event.target.closest('#zoopdog-userscript-popup')
    )
      return;
    const target = event.target.closest('ruby.zoopdog-nom-ruby, ruby.zd-cjk-ruby');
    const next = target && !target.closest('a,button,nav,header,[role="button"],[contenteditable]') ? target : null;
    window.requestAnimationFrame(() => {
      if (marker.dataset.zdReading !== 'tap' || next === revealed) return;
      revealed?.removeAttribute('data-zd-revealed');
      next?.setAttribute('data-zd-revealed', '');
      revealed = next;
    });
  }
  if ('PointerEvent' in window) {
    document.addEventListener('pointerup', reveal, true);
  } else {
    document.addEventListener('click', reveal, true);
  }
}

/** @param {HTMLElement} root @param {string} name @param {string} label @param {() => void} callback */
function zooMobileButton(root, name, label, callback) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'zd-mobile-' + name;
  button.textContent = label;
  button.addEventListener('click', callback);
  root.appendChild(button);
  return button;
}

/** @param {Text | null | undefined} origin */
function zooInlineBlock(origin) {
  const parent = origin?.parentElement;
  const excluded =
    'a,button,label,summary,nav,header,footer,form,pre,code,[role="button"],[role="link"],[contenteditable],#zoopdog-userscript-popup';
  if (!parent || parent.getRootNode() !== document || parent.closest(excluded)) return null;
  const block = parent.closest('p,blockquote');
  const host = block?.parentElement;
  if (
    !block ||
    !host ||
    !host.matches('body,article,section,main,div,li,blockquote,td') ||
    getComputedStyle(block).display !== 'block' ||
    getComputedStyle(host).display !== 'block' ||
    Math.abs(block.getBoundingClientRect().width) < 160
  )
    return null;
  return block;
}

/** @param {ResultPopup} popup @param {() => void} dismiss @param {() => void} releasePin */
function zooCreateMobilePopup(popup, dismiss, releasePin) {
  const root = popup.container;
  const settings = /** @type {HTMLDetailsElement} */ (root.querySelector('.zd-popup-settings'));
  const appearance = /** @type {HTMLElement} */ (settings.querySelector('.zd-popup-appearance'));
  const toolbar = document.createElement('div');
  toolbar.id = 'zoopdog-userscript-mobile-toolbar';
  toolbar.className = 'zd-mobile-toolbar';
  const name = document.createElement('strong');
  toolbar.appendChild(name);
  const controls = document.createElement('div');
  controls.className = 'zd-mobile-controls';
  toolbar.appendChild(controls);
  const more = zooMobileButton(controls, 'more', 'Details', () => {
    expanded = !expanded;
    paint();
    popup.keepLookInView();
  });
  /** @param {string} id */
  function selectPanel(id) {
    panel = id;
    paint();
    popup.keepLookInView();
  }
  const compare = document.createElement('div');
  compare.className = 'zd-mobile-compare';
  compare.setAttribute('role', 'group');
  compare.setAttribute('aria-label', 'Compare script and meaning');
  const meaningTab = zooMobileButton(compare, 'meaning-tab', 'Meaning', () => selectPanel('meaning'));
  const scriptTab = zooMobileButton(compare, 'script-tab', 'Script', () => selectPanel('script'));
  const menu = zooMobileButton(controls, 'menu', '⋯', () => {
    settings.open = !settings.open;
    menu.setAttribute('aria-expanded', String(settings.open));
    popup.keepLookInView();
  });
  menu.setAttribute('aria-label', 'Appearance');
  menu.setAttribute('aria-expanded', 'false');
  const close = zooMobileButton(controls, 'close', '×', dismiss);
  close.setAttribute('aria-label', 'Close dictionary');
  root.insertBefore(toolbar, popup.body);
  root.insertBefore(compare, popup.body);
  const preview = document.createElement('div');
  preview.id = 'zoopdog-userscript-mobile-preview';
  const term = document.createElement('strong');
  term.className = 'zd-mobile-term';
  const script = document.createElement('span');
  script.lang = 'vi-Hani';
  script.className = 'zd-mobile-script';
  const gloss = document.createElement('div');
  gloss.className = 'zd-mobile-gloss';
  preview.append(term, script, gloss);
  root.insertBefore(preview, popup.body);

  let layout = 'classic';
  let expanded = false;
  let panel = 'meaning';
  let origin = /** @type {Text | null} */ (null);
  const labels = new Map(zooMobileLayouts.map((option) => [option.id, option.label]));

  /** @param {string} label */
  function addSelect(label) {
    const wrapper = document.createElement('label');
    wrapper.className = 'zd-popup-look';
    wrapper.textContent = label;
    const select = document.createElement('select');
    wrapper.appendChild(select);
    appearance.appendChild(wrapper);
    return select;
  }

  function paint() {
    const kind = active();
    root.dataset.zdMobile = kind;
    root.dataset.zdExpanded = String(expanded);
    root.dataset.zdPanel = panel;
    name.textContent = labels.get(kind) || '';
    if (kind === 'study-card') {
      more.textContent = expanded ? 'Show word' : 'Reveal';
    } else {
      more.textContent = expanded ? 'Less' : 'More';
    }
    more.setAttribute('aria-controls', popup.body.id);
    more.setAttribute('aria-expanded', String(expanded));
    meaningTab.setAttribute('aria-pressed', String(panel === 'meaning'));
    scriptTab.setAttribute('aria-pressed', String(panel === 'script'));
    root.scrollTop = 0;
  }

  const picker = addSelect('Mobile layout');
  zooMobilePreference('zd.mobile-popup-layout', 'classic', zooMobileLayouts, (id) => {
    if (layout !== id) {
      expanded = false;
      panel = 'meaning';
      root.scrollTop = 0;
    }
    layout = id;
    if (active() !== 'classic') releasePin();
    paint();
    popup.keepLookInView();
  }).bind(picker);
  zooMobileReading?.bind(addSelect('Page annotations'));

  function active() {
    return zooIsTouchLayout() ? layout : 'classic';
  }

  /** @param {() => void} insert */
  function relocate(insert) {
    const focus = document.activeElement;
    insert();
    if (focus instanceof HTMLElement && root.contains(focus)) focus.focus({ preventScroll: true });
  }

  function restoreParent() {
    if (root.parentNode !== document.body && document.body) relocate(() => document.body.appendChild(root));
  }

  function resetBox() {
    const style = root.style;
    style.width = '';
    style.maxWidth = '';
    style.maxHeight = '';
  }

  function place() {
    if (root.style.visibility !== 'visible') return false;
    const mode = active();
    root.dataset.zdMobile = mode;
    if (mode === 'classic') {
      const wasMobile = root.hasAttribute('data-zd-placement');
      if (wasMobile) {
        restoreParent();
        root.removeAttribute('data-zd-placement');
        resetBox();
        if (origin?.isConnected) {
          const range = document.createRange();
          range.selectNodeContents(origin);
          popup.show(range.getBoundingClientRect());
        } else {
          popup.hide();
        }
        return true;
      }
      return false;
    }

    if (!origin?.isConnected) {
      popup.hide();
      return true;
    }
    const view = visibleViewport();
    const block = mode === 'inline-gloss' ? zooInlineBlock(origin) : null;
    const bounds = block?.getBoundingClientRect();
    const inlineRoom = bounds ? view.top + view.height - bounds.bottom - 20 : 0;
    root.dataset.zdCompare = view.width >= 600 ? 'wide' : 'narrow';
    if (block && bounds && inlineRoom >= 120 && bounds.left >= view.left && bounds.right <= view.left + view.width) {
      if (block.nextElementSibling !== root) relocate(() => block.after(root));
      root.dataset.zdPlacement = 'inline';
      resetBox();
      root.style.maxHeight = Math.min(inlineRoom, view.height * 0.55) + 'px';
    } else {
      restoreParent();
      root.dataset.zdPlacement = 'dock';
      const gutter = 8;
      const width = Math.max(0, Math.min(view.width - 2 * gutter, mode === 'compare' ? 680 : 520));
      const style = root.style;
      style.width = width + 'px';
      style.maxWidth = width + 'px';
      style.maxHeight = Math.max(0, view.height - 2 * gutter) + 'px';
      style.left = view.left + (view.width - width) / 2 + 'px';
      style.bottom = 'auto';
      style.top = '0px';
      const rect = root.getBoundingClientRect();
      style.top = Math.max(view.top + gutter, view.top + view.height - rect.bottom - gutter) + 'px';
    }
    popup.shownView = visibleViewport();
    popup.syncScrollBar();
    return true;
  }

  return {
    active,
    place,
    /** @param {Text | null} node */
    setOrigin(node) {
      origin = node;
    },
    /** @param {Array<[string[], ZooSense[]]>} results */
    populate(results) {
      expanded = false;
      panel = 'meaning';
      if (settings.open && active() !== 'classic') settings.open = false;
      menu.setAttribute('aria-expanded', 'false');
      const [words, senses] = results[0] || [[], []];
      term.textContent = words[0] || '';
      script.textContent = senses.find(isCjkDefinition)?.[0] || '';
      gloss.textContent = senses.find((item) => !isCjkDefinition(item))?.[0] || script.textContent;
      root.dataset.zdHasLanes = String(
        results.some(([, rows]) => rows.some(isCjkDefinition) && rows.some((row) => !isCjkDefinition(row)))
      );
      root.dataset.zdHasMeaning = String(senses.some((item) => !isCjkDefinition(item)));
      paint();
    },
    hide() {
      if (root.dataset.zdPlacement === 'inline') restoreParent();
      if (root.hasAttribute('data-zd-placement')) {
        root.removeAttribute('data-zd-placement');
        resetBox();
      }
      origin = null;
    },
  };
}
