'use strict';

// Scope storage to each tool, independently of Looks and font size.
(() => {
  const root = document.documentElement;
  const routes = new Map([
    ['index.html', ['launchpad', 'Launchpad']],
    ['popupdict.html', ['peek', 'Peek', 'deep-dive', 'Deep Dive']],
    ['pronunciation.html', ['dialect-compare', 'Dialect Compare', 'dialect-deck', 'Dialect Deck']],
    ['homophones.html', ['sound-map', 'Sound Map', 'word-list', 'Word List', 'contrast-pairs', 'Contrast Pairs']],
    ['pronguide.html', ['reference', 'Reference', 'explore', 'Explore', 'guide-panels', 'Guide Panels']],
  ]);
  const path = location.pathname.split('/').at(-1) || 'index.html';
  const available = routes.get(path);
  if (!available) return;
  const key = 'zd.page-view.' + path;
  /** @type {Map<string, string>} */
  const options = new Map([['classic', 'Classic']]);
  for (let i = 0; i < available.length; i += 2) options.set(available[i], available[i + 1]);
  const read = () => {
    try {
      return localStorage.getItem(key) || 'classic';
    } catch {
      return 'classic';
    }
  };
  /** @type {HTMLSelectElement | null} */
  let menu = null;
  /** @param {string} id */
  const apply = (id) => {
    root.dataset.zdView = options.has(id) ? id : 'classic';
    if (menu) menu.value = root.dataset.zdView;
    document.dispatchEvent(new Event('zd:view-change'));
  };
  apply(read());
  addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) apply(read());
  });
  document.addEventListener('zd:popup-view', (event) => {
    const id = /** @type {CustomEvent<string>} */ (event).detail;
    if (path !== 'popupdict.html' || !options.has(id)) return;
    apply(id);
    try {
      localStorage.setItem(key, id);
    } catch {
      /* still works in this page */
    }
  });
  addEventListener('pageshow', (event) => {
    if (event.persisted) apply(read());
  });

  document.addEventListener('DOMContentLoaded', () => {
    const anchor = document.querySelector('[data-zd-look-control]');
    if (anchor) {
      const label = document.createElement('label');
      label.className = 'zd-view-choice';
      label.textContent = 'View ';
      menu = document.createElement('select');
      options.forEach((name, id) => menu?.add(new Option(name, id)));
      menu.value = root.dataset.zdView ?? 'classic';
      label.append(menu);
      anchor.before(label);
      menu.addEventListener('change', () => {
        const id = menu?.value ?? 'classic';
        apply(id);
        try {
          localStorage.setItem(key, root.dataset.zdView ?? 'classic');
        } catch {
          /* still works on this page */
        }
      });
    }
    if (path === 'index.html') {
      document.querySelector('.zd-launchpad form')?.addEventListener('submit', (event) => {
        event.preventDefault();
        const sample = document.querySelector('.zd-launchpad input[name="sample"]');
        if (sample instanceof HTMLInputElement) {
          // A fragment is never sent to the site server; the receiving tool removes it.
          location.assign('pronunciation.html#sample=' + encodeURIComponent(sample.value.slice(0, 160)));
        }
      });
    }
    if (path === 'pronunciation.html') {
      const sample = new URLSearchParams(location.hash.slice(1)).get('sample');
      const editor = document.getElementById('input');
      if (sample !== null && editor instanceof HTMLTextAreaElement) {
        editor.value = sample.slice(0, 160);
        const url = new URL(location.href);
        url.hash = '';
        history.replaceState(null, '', url);
      }
    }
    if (path === 'pronguide.html') setupGuide();
    if (path === 'homophones.html') setupHomophones();
  });

  function setupGuide() {
    const legend = document.getElementById('legend');
    if (!legend) return;
    const markers = Array.from(legend.querySelectorAll(':scope > a[id]'));
    if (!markers.length) return;
    const nav = document.createElement('label');
    nav.className = 'zd-explore-choice';
    nav.textContent = 'Explore a symbol group ';
    const choose = document.createElement('select');
    nav.append(choose);
    const guideNav = document.querySelector('body.notation-guide > nav');
    if (guideNav) guideNav.append(nav);
    else legend.prepend(nav);
    markers.forEach((anchor) => choose.add(new Option(anchor.nextElementSibling?.textContent || anchor.id, anchor.id)));
    const panels = document.createElement('div');
    panels.className = 'zd-guide-panels';
    panels.hidden = true;
    const controls = document.createElement('fieldset');
    controls.className = 'zd-guide-controls';
    controls.hidden = true;
    const caption = document.createElement('legend');
    caption.textContent = 'Symbol panels';
    const noPanels = document.createElement('p');
    noPanels.textContent = 'Choose a symbol group to open its panel.';
    controls.append(caption);
    legend.prepend(controls, panels);
    const groupKey = 'zd.guide-panels.groups';
    let checked = new Set(['consonants', 'vowels']);
    try {
      const saved = localStorage.getItem(groupKey);
      if (saved !== null)
        checked = new Set(saved.split(',').filter((id) => markers.some((marker) => marker.id === id)));
    } catch {
      /* defaults still work */
    }
    const groups = markers.flatMap((anchor) => {
      const heading = anchor.nextElementSibling;
      const list = heading?.nextElementSibling;
      if (!heading || !list) return [];
      const title = heading.textContent?.trim() || anchor.id;
      const panel = document.createElement('section');
      panel.tabIndex = 0;
      panel.setAttribute('aria-label', title);
      const location = document.createComment('symbol group');
      const option = document.createElement('label');
      const toggle = document.createElement('input');
      toggle.type = 'checkbox';
      toggle.checked = checked.has(anchor.id);
      toggle.addEventListener('change', () => {
        if (toggle.checked) checked.add(anchor.id);
        else checked.delete(anchor.id);
        try {
          localStorage.setItem(groupKey, Array.from(checked).join(','));
        } catch {
          /* still works */
        }
        showPanels();
      });
      option.append(toggle, document.createTextNode(title));
      controls.append(option);
      panels.append(panel);
      return [{ anchor, heading, list, panel, location, toggle }];
    });
    controls.append(noPanels);
    const showPanels = (revealHash = false) => {
      const active = root.dataset.zdView === 'guide-panels';
      controls.hidden = panels.hidden = !active;
      const hash = window.location.hash.slice(1);
      groups.forEach((group) => {
        if (active) {
          if (!group.location.isConnected) {
            group.anchor.before(group.location);
            group.panel.append(group.anchor, group.heading, group.list);
          }
          if (revealHash && group.anchor.id === hash) checked.add(hash);
          group.toggle.checked = checked.has(group.anchor.id);
          group.panel.hidden = !group.toggle.checked;
        } else if (group.location.isConnected) {
          group.location.replaceWith(group.anchor, group.heading, group.list);
        }
      });
      noPanels.hidden = checked.size > 0;
      if (active && revealHash) {
        const destination = groups.find((group) => group.anchor.id === hash);
        if (destination)
          requestAnimationFrame(() => {
            if (root.dataset.zdView === 'guide-panels' && window.location.hash.slice(1) === hash) {
              destination.anchor.scrollIntoView({ block: 'start' });
            }
          });
      }
      if (active || priorView === 'guide-panels') document.dispatchEvent(new Event('zd:guide-layout'));
    };
    let priorView = '';
    const show = (revealHash = false) => {
      const view = root.dataset.zdView || 'classic';
      showPanels(revealHash || (view === 'guide-panels' && priorView !== view));
      priorView = view;
      const selected = markers.find((anchor) => anchor.id === location.hash.slice(1));
      if (selected) choose.value = selected.id;
      const explore = root.dataset.zdView === 'explore';
      nav.hidden = !explore;
      guideNav
        ?.querySelectorAll('a[href^="#"]')
        .forEach((link) => link.classList.toggle('active', link.getAttribute('href') === '#' + choose.value));
      markers.forEach((anchor) => {
        const heading = anchor.nextElementSibling;
        const list = heading?.nextElementSibling;
        const hidden = explore && choose.value !== anchor.id;
        [anchor, heading, list].forEach((node) => node?.toggleAttribute('data-zd-explore-hidden', hidden));
      });
    };
    choose.addEventListener('change', () => {
      history.replaceState(null, '', '#' + choose.value);
      show();
    });
    addEventListener('hashchange', () => {
      show(true);
      if (root.dataset.zdView === 'explore') {
        markers.find((anchor) => anchor.id === location.hash.slice(1))?.scrollIntoView({ block: 'start' });
      }
    });
    document.addEventListener('zd:guide-jump', () => showPanels(true));
    document.addEventListener('zd:view-change', () => show());
    show();
  }

  function setupHomophones() {
    const outputs = document.getElementById('output-row');
    if (!outputs) return;
    const soundMap = document.createElement('form');
    soundMap.className = 'zd-sound-choice';
    soundMap.addEventListener('submit', (event) => event.preventDefault());
    const label = document.createElement('label');
    label.textContent = 'Explore one dialect sound ';
    const choose = document.createElement('select');
    label.append(choose);
    soundMap.append(label);
    const filterLabel = document.createElement('label');
    filterLabel.className = 'zd-word-filter';
    filterLabel.textContent = 'Filter shown homophones ';
    const filter = document.createElement('input');
    filter.type = 'search';
    filter.lang = 'vi';
    filterLabel.append(filter);
    outputs.before(soundMap, filterLabel);
    const editor = document.querySelector('textarea#input');
    const comparison = document.createElement('section');
    comparison.className = 'zd-contrast-panel';
    comparison.hidden = true;
    comparison.setAttribute('aria-label', 'Compare two expressions');
    const comparisonControls = document.createElement('div');
    comparisonControls.className = 'zd-contrast-controls';
    const dialectLabel = document.createElement('label');
    dialectLabel.textContent = 'Comparison dialect ';
    const dialectSelect = document.createElement('select');
    dialectLabel.append(dialectSelect);
    const matchLabel = document.createElement('label');
    matchLabel.textContent = 'Existing homophone ';
    const matchSelect = document.createElement('select');
    matchSelect.lang = 'vi';
    matchLabel.append(matchSelect);
    comparisonControls.append(dialectLabel, matchLabel);
    const pair = document.createElement('dl');
    pair.className = 'zd-contrast-pair';
    /** @param {string} title */
    const appendTerm = (title) => {
      const cell = document.createElement('div');
      const term = document.createElement('dt');
      term.textContent = title;
      const text = document.createElement('dd');
      text.lang = 'vi';
      cell.append(term, text);
      pair.append(cell);
      return text;
    };
    const queryText = appendTerm('Your query');
    const matchText = appendTerm('Matching expression');
    const comparisonStatus = document.createElement('p');
    comparisonStatus.setAttribute('role', 'status');
    comparison.append(comparisonControls, pair, comparisonStatus);
    outputs.before(comparison);

    // Use only the traditional output already on screen. Its render is debounced; never pair a
    // newly typed query with the previous render's matches. Selection stays only in this tab.
    let renderedQuery = '';
    let comparisonDialect = '';
    /** @type {Map<string, string>} */
    const chosenByDialect = new Map();
    const comparisonLimit = 100;
    /** @param {HTMLSelectElement} select @param {HTMLOptionElement[]} next */
    const updateChoices = (select, next) => {
      if (
        select.options.length === next.length &&
        next.every((option, i) => select.options[i].value === option.value && select.options[i].text === option.text)
      )
        return;
      select.replaceChildren(...next);
    };
    const showPair = () => {
      const query = editor instanceof HTMLTextAreaElement ? editor.value : '';
      const match = matchSelect.value;
      queryText.textContent = query.trim() || '—';
      matchText.textContent = match || '—';
      if (match) chosenByDialect.set(dialectSelect.value, match);
    };
    const showComparison = () => {
      comparison.hidden = root.dataset.zdView !== 'contrast-pairs';
      if (comparison.hidden) return;
      const query = editor instanceof HTMLTextAreaElement ? editor.value : '';
      const active = Array.from(outputs.querySelectorAll('.block.on'));
      const priorDialect = comparisonDialect;
      updateChoices(
        dialectSelect,
        active.map(
          (block) => new Option(block.querySelector('h1')?.textContent || '', block.getAttribute('dialect') || '')
        )
      );
      if (active.some((block) => block.getAttribute('dialect') === priorDialect)) dialectSelect.value = priorDialect;
      dialectSelect.disabled = !active.length;
      const block = active.find((node) => node.getAttribute('dialect') === dialectSelect.value);
      /** @type {string[]} */
      let candidates = [];
      let status = '';
      if (!query.trim()) status = 'Enter Vietnamese text to compare.';
      else if (query !== renderedQuery) status = 'Waiting for the current results…';
      else if (!block) status = 'Enable a dialect to compare its results.';
      else if (block.querySelector('.pron > [data-zd-results-suppressed]')) {
        status = 'Too many matches to list for this dialect. Try a shorter query.';
      } else {
        const normalized = query.trim().normalize().toLocaleLowerCase('vi');
        const seen = new Set();
        for (const item of Array.from(block.querySelectorAll('.pron > p.homophone'))) {
          const candidate = item.textContent?.trim();
          const key = candidate?.normalize().toLocaleLowerCase('vi');
          if (!candidate || key === normalized || seen.has(key)) continue;
          seen.add(key);
          candidates.push(candidate);
          if (candidates.length > comparisonLimit) break;
        }
        status =
          candidates.length > comparisonLimit
            ? 'Choose from the first 100 distinct shown results. The full list is below.'
            : !candidates.length
              ? 'No distinct homophone is shown for this dialect.'
              : 'Matches come from the list below.';
        candidates = candidates.slice(0, comparisonLimit);
      }
      const priorMatch = chosenByDialect.get(dialectSelect.value);
      updateChoices(
        matchSelect,
        candidates.length ? candidates.map((text) => new Option(text, text)) : [new Option('No available result', '')]
      );
      if (priorMatch && candidates.includes(priorMatch)) matchSelect.value = priorMatch;
      matchSelect.disabled = !candidates.length;
      if (comparisonStatus.textContent !== status) comparisonStatus.textContent = status;
      showPair();
    };
    dialectSelect.addEventListener('change', () => {
      comparisonDialect = dialectSelect.value;
      showComparison();
    });
    matchSelect.addEventListener('change', showPair);
    editor?.addEventListener('input', showComparison);
    document.addEventListener('zd:homophones-rendered', () => {
      const nextQuery = editor instanceof HTMLTextAreaElement ? editor.value : '';
      if (nextQuery !== renderedQuery) chosenByDialect.clear();
      renderedQuery = nextQuery;
      showComparison();
    });
    // The existing Show all button appends results without another engine calculation.
    new MutationObserver(showComparison).observe(outputs, { childList: true, subtree: true });
    document.addEventListener('zd:view-change', showComparison);
    document.getElementById('toggle-row')?.addEventListener('click', () => queueMicrotask(showComparison));
    queueMicrotask(showComparison);

    const filterRows = () => {
      filterLabel.hidden = root.dataset.zdView !== 'word-list';
      const term = filterLabel.hidden ? '' : filter.value.trim().normalize().toLocaleLowerCase('vi');
      outputs.querySelectorAll('p.homophone').forEach((item) => {
        item.toggleAttribute(
          'data-zd-word-filtered',
          !!term && !item.textContent?.normalize().toLocaleLowerCase('vi').includes(term)
        );
      });
    };
    filter.addEventListener('input', filterRows);
    // The core owns pagination and rendering. Only filter already-rendered entries.
    new MutationObserver(filterRows).observe(outputs, { childList: true, subtree: true });
    const show = () => {
      const previous = choose.value;
      const active = Array.from(outputs.querySelectorAll('.block.on'));
      choose.replaceChildren();
      active.forEach((block) =>
        choose.add(new Option(block.querySelector('h1')?.textContent || '', block.getAttribute('dialect') || ''))
      );
      if (active.some((block) => block.getAttribute('dialect') === previous)) choose.value = previous;
      soundMap.hidden = root.dataset.zdView !== 'sound-map';
      filterRows();
      outputs.querySelectorAll('.block').forEach((block) => {
        block.toggleAttribute(
          'data-zd-sound-hidden',
          !soundMap.hidden && block.getAttribute('dialect') !== choose.value
        );
      });
    };
    choose.addEventListener('change', show);
    document.addEventListener('zd:view-change', show);
    document.getElementById('toggle-row')?.addEventListener('click', () => queueMicrotask(show));
    // Initial dialects are enabled by the pronunciation script at DOM ready.
    queueMicrotask(show);
  }
})();
