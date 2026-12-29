// Shared by the public and Local userscripts. The presentation never changes the lookup,
// retargets actions, or asks the dictionary for pronunciation/example data it did not return.
const zooMobileLayouts = [
  { id: 'classic', label: 'Classic' },
  { id: 'quick-sheet', label: 'Quick Sheet' },
  { id: 'inline-gloss', label: 'Inline Gloss' },
  { id: 'word-chip', label: 'Word Chip' },
  { id: 'study-card', label: 'Study Card' },
  { id: 'compare', label: 'Compare' },
  { id: 'context-lens', label: 'Context Lens' },
  { id: 'lookup-trail', label: 'Lookup Trail' },
  { id: 'floating-lens', label: 'Floating Lens' },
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

// Quote only the same readable block and match the exact text spans shown by the
// highlighter. No inference about sense, translation, or text in adjacent blocks.
/** @param {Text} origin @param {number} begin @param {number} wordCount @param {boolean} toDash see zdWordSpans */
function zooSourceExcerpt(origin, begin, wordCount, toDash) {
  const block = origin.parentElement?.closest('p,blockquote,li');
  const skip =
    'rt,rp,script,style,button,input,textarea,label,form,[hidden],[aria-hidden="true"],[contenteditable],#zoopdog-userscript-popup';
  if (!block || block.closest(skip)) return null;
  const spans = zdWordSpans(origin, begin, wordCount, toDash);
  if (!spans.length || spans[0].node !== origin) return null;
  const last = spans[spans.length - 1];
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let text = '';
  let start = -1;
  let end = -1;
  let count = 0;
  for (let item = walker.nextNode(); item; item = walker.nextNode()) {
    if (item instanceof Element) {
      if (
        item.tagName === 'BR' &&
        !item.closest(skip) &&
        item.checkVisibility?.({ visibilityProperty: true }) !== false
      )
        text += '\n';
      continue;
    }
    const node = /** @type {Text} */ (item);
    if (++count > 160 || text.length + node.length > 8000) break;
    const parent = node.parentElement;
    if (
      !parent ||
      parent.closest(skip) ||
      parent.closest('p,blockquote,li') !== block ||
      parent.checkVisibility?.({ visibilityProperty: true }) === false
    )
      continue;
    if (node === origin) start = text.length + spans[0].start;
    if (node === last.node) end = text.length + last.end;
    text += node.data;
  }
  if (start < 0 || end <= start || end - start > 180) return null;
  const before = text.slice(0, start);
  const after = text.slice(end);
  const parts = before.split(/[.!?。！？]/u);
  const lead = parts[parts.length - 1];
  const trail = after.match(/^[^.!?。！？]*[.!?。！？]?/u)?.[0] || '';
  const left = Array.from(lead);
  const right = Array.from(trail);
  return {
    before: (left.length > 88 ? '…' : '') + left.slice(-88).join('').trimStart().replace(/\s+/gu, ' '),
    match: text.slice(start, end).replace(/\s+/gu, ' '),
    after: right.slice(0, 88).join('').replace(/\s+/gu, ' ').trimEnd() + (right.length > 88 ? '…' : ''),
  };
}

/** @typedef {Array<[string[], ZooSense[]]>} ZooMobileResults */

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
  let lensPinned = false;
  const lensPin = zooMobileButton(controls, 'lens-pin', 'Pin', () => {
    lensPinned = !lensPinned;
    lensPin.setAttribute('aria-pressed', String(lensPinned));
    lensPin.textContent = lensPinned ? 'Unpin' : 'Pin';
    popup.keepLookInView();
  });
  lensPin.setAttribute('aria-pressed', 'false');
  lensPin.setAttribute('aria-label', 'Pin lens beside the paragraph');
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

  const source = document.createElement('div');
  source.id = 'zoopdog-userscript-mobile-source';
  source.className = 'zd-mobile-source';
  const sourceLabel = document.createElement('strong');
  sourceLabel.textContent = 'From the page';
  const quote = document.createElement('div');
  quote.dir = 'auto';
  source.append(sourceLabel, quote);
  root.insertBefore(source, popup.body);

  const history = document.createElement('div');
  history.id = 'zoopdog-userscript-mobile-history';
  history.className = 'zd-mobile-history';
  const steps = document.createElement('div');
  steps.className = 'zd-mobile-history-steps';
  const list = document.createElement('select');
  list.setAttribute('aria-label', 'Lookup history');
  const back = zooMobileButton(steps, 'back', '←', () => showHistory(cursor - 1));
  back.setAttribute('aria-label', 'Previous lookup');
  steps.appendChild(list);
  const next = zooMobileButton(steps, 'next', '→', () => showHistory(cursor + 1));
  next.setAttribute('aria-label', 'Next lookup');
  const status = document.createElement('div');
  status.setAttribute('aria-live', 'polite');
  status.className = 'zd-mobile-history-status';
  history.append(steps, status);
  root.insertBefore(history, popup.body);

  let layout = 'classic';
  let expanded = false;
  let panel = 'meaning';
  let origin = /** @type {Text | null} */ (null);
  let begin = 0;
  let wordCount = 0;
  let toDash = false;
  let current = /** @type {ZooMobileResults | null} */ (null);
  const trail = /** @type {ZooMobileResults[]} */ ([]);
  let cursor = -1;

  function refreshSource() {
    quote.replaceChildren();
    if (active() !== 'context-lens' || !origin?.isConnected) return;
    const excerpt = zooSourceExcerpt(origin, begin, wordCount, toDash);
    if (!excerpt) {
      quote.textContent = 'No source excerpt available.';
      return;
    }
    const mark = document.createElement('mark');
    mark.textContent = excerpt.match;
    quote.append(excerpt.before, mark, excerpt.after);
  }

  function refreshHistory() {
    // apply, not spread syntax: Stay (iOS Safari) runs a script that has three dots before a name in the page
    // world (docs/stay-safari.md).
    list.replaceChildren.apply(
      list,
      trail.map((results, i) => {
        const option = document.createElement('option');
        option.value = String(i);
        option.textContent = i + 1 + ' · ' + (results[0]?.[0]?.[0] || 'Lookup');
        return option;
      })
    );
    list.value = String(cursor);
    back.disabled = cursor <= 0;
    next.disabled = cursor < 0 || cursor >= trail.length - 1;
    status.textContent =
      cursor >= 0 && cursor < trail.length - 1 ? 'Earlier lookup · read only' : 'Current lookup · this page session';
    root.dataset.zdTrailOlder = String(cursor >= 0 && cursor < trail.length - 1);
  }

  /** @param {number} index */
  function showHistory(index) {
    if (active() !== 'lookup-trail' || !trail[index] || cursor === index) return;
    cursor = index;
    zooSetHTML(popup.body, trail[index].map(renderDefinition).join(''));
    refreshHistory();
    root.scrollTop = 0;
    popup.keepLookInView();
  }

  list.addEventListener('change', () => showHistory(Number(list.value)));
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
      if (layout === 'lookup-trail') {
        if (cursor >= 0 && cursor < trail.length - 1 && current) {
          zooSetHTML(popup.body, current.map(renderDefinition).join(''));
        }
        trail.length = 0;
        cursor = -1;
        refreshHistory();
      }
      if (id === 'lookup-trail' && current) {
        trail.push(current);
        cursor = 0;
        refreshHistory();
      }
      expanded = false;
      panel = 'meaning';
      root.scrollTop = 0;
    }
    layout = id;
    if (active() !== 'classic') releasePin();
    refreshSource();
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
    const block = mode === 'inline-gloss' || (mode === 'floating-lens' && lensPinned) ? zooInlineBlock(origin) : null;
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
      style.maxHeight =
        Math.max(
          0,
          Math.min(
            view.height - 2 * gutter,
            mode === 'context-lens' || mode === 'lookup-trail' ? Math.max(210, view.height * 0.62) : view.height
          )
        ) + 'px';
      style.left = view.left + (view.width - width) / 2 + 'px';
      style.bottom = 'auto';
      style.top = '0px';
      const rect = root.getBoundingClientRect();
      if (mode === 'floating-lens' && !lensPinned) {
        const range = document.createRange();
        const spans = zdWordSpans(origin, begin, wordCount, toDash);
        const first = spans[0];
        const last = spans[spans.length - 1];
        if (first && last) {
          range.setStart(first.node, first.start);
          range.setEnd(last.node, last.end);
        } else range.selectNodeContents(origin);
        const anchor = range.getBoundingClientRect();
        const below = view.top + view.height - anchor.bottom - 2 * gutter;
        const above = anchor.top - view.top - 2 * gutter;
        const room = Math.max(below, above);
        root.dataset.zdPlacement = 'lens';
        style.maxHeight = Math.max(80, Math.min(room, view.height - 2 * gutter)) + 'px';
        const size = root.getBoundingClientRect();
        const top = below >= above ? anchor.bottom + gutter : anchor.top - size.height - gutter;
        style.top = Math.max(view.top + gutter, Math.min(top, view.top + view.height - size.height - gutter)) + 'px';
        style.left =
          Math.max(view.left + gutter, Math.min(anchor.left, view.left + view.width - width - gutter)) + 'px';
      } else {
        style.top = Math.max(view.top + gutter, view.top + view.height - rect.bottom - gutter) + 'px';
      }
    }
    popup.shownView = visibleViewport();
    popup.syncScrollBar();
    return true;
  }

  return {
    active,
    place,
    /** @param {Text} node @param {number} offset @param {number} words @param {boolean} endsAtDash */
    setOrigin(node, offset, words, endsAtDash) {
      origin = node;
      begin = offset;
      wordCount = words;
      toDash = endsAtDash;
    },
    /** @param {Array<[string[], ZooSense[]]>} results */
    populate(results) {
      current = results;
      if (active() === 'lookup-trail') {
        const latest = trail[trail.length - 1];
        if (!latest || (latest !== results && JSON.stringify(latest) !== JSON.stringify(results))) trail.push(results);
        if (trail.length > 8) trail.shift();
        cursor = trail.length - 1;
        refreshHistory();
      }
      refreshSource();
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
      lensPinned = false;
      lensPin.textContent = 'Pin';
      lensPin.setAttribute('aria-pressed', 'false');
      origin = null;
      current = null;
      quote.replaceChildren();
    },
  };
}
