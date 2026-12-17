'use strict';

// Scope storage to each tool, independently of Looks and font size.
(() => {
  const root = document.documentElement;
  const routes = new Map([
    ['index.html', ['launchpad', 'Launchpad']],
    ['popupdict.html', ['peek', 'Peek', 'deep-dive', 'Deep Dive']],
    ['pronunciation.html', ['dialect-compare', 'Dialect Compare']],
    ['homophones.html', ['sound-map', 'Sound Map', 'word-list', 'Word List']],
    ['pronguide.html', ['reference', 'Reference', 'explore', 'Explore']]
  ]);
  const path = location.pathname.split('/').at(-1) || 'index.html';
  const available = routes.get(path);
  if (!available) return;
  const key = 'zd.page-view.' + path;
  /** @type {Map<string, string>} */
  const options = new Map([['classic', 'Classic']]);
  for (let i = 0; i < available.length; i += 2) options.set(available[i], available[i + 1]);
  const read = () => {
    try { return localStorage.getItem(key) || 'classic'; } catch { return 'classic'; }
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
  addEventListener('storage', event => { if (event.key === key || event.key === null) apply(read()); });
  document.addEventListener('zd:popup-view', event => {
    const id = (/** @type {CustomEvent<string>} */ (event)).detail;
    if (path !== 'popupdict.html' || !options.has(id)) return;
    apply(id);
    try { localStorage.setItem(key, id); } catch { /* still works in this page */ }
  });
  addEventListener('pageshow', event => { if (event.persisted) apply(read()); });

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
        try { localStorage.setItem(key, root.dataset.zdView ?? 'classic'); } catch { /* still works on this page */ }
      });
    }
    if (path === 'index.html') {
      document.querySelector('.zd-launchpad form')?.addEventListener('submit', event => {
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
    markers.forEach(anchor => choose.add(new Option(anchor.nextElementSibling?.textContent || anchor.id, anchor.id)));
    const show = () => {
      const selected = markers.find(anchor => anchor.id === location.hash.slice(1));
      if (selected) choose.value = selected.id;
      const explore = root.dataset.zdView === 'explore';
      nav.hidden = !explore;
      guideNav?.querySelectorAll('a[href^="#"]').forEach(link =>
        link.classList.toggle('active', link.getAttribute('href') === '#' + choose.value));
      markers.forEach(anchor => {
        const heading = anchor.nextElementSibling;
        const list = heading?.nextElementSibling;
        const hidden = explore && choose.value !== anchor.id;
        [anchor, heading, list].forEach(node => node?.toggleAttribute('data-zd-explore-hidden', hidden));
      });
    };
    choose.addEventListener('change', () => {
      history.replaceState(null, '', '#' + choose.value);
      show();
    });
    addEventListener('hashchange', () => {
      show();
      if (root.dataset.zdView === 'explore') {
        markers.find(anchor => anchor.id === location.hash.slice(1))?.scrollIntoView({block: 'start'});
      }
    });
    document.addEventListener('zd:view-change', show);
    show();
  }

  function setupHomophones() {
    const outputs = document.getElementById('output-row');
    if (!outputs) return;
    const soundMap = document.createElement('form');
    soundMap.className = 'zd-sound-choice';
    soundMap.addEventListener('submit', event => event.preventDefault());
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
    const filterRows = () => {
      filterLabel.hidden = root.dataset.zdView !== 'word-list';
      const term = filterLabel.hidden ? '' : filter.value.trim().normalize().toLocaleLowerCase('vi');
      outputs.querySelectorAll('p.homophone').forEach(item => {
        item.toggleAttribute('data-zd-word-filtered', !!term && !item.textContent?.normalize().toLocaleLowerCase('vi').includes(term));
      });
    };
    filter.addEventListener('input', filterRows);
    // The core owns pagination and rendering. Only filter already-rendered entries.
    new MutationObserver(filterRows).observe(outputs, {childList: true, subtree: true});
    const show = () => {
      const previous = choose.value;
      const active = Array.from(outputs.querySelectorAll('.block.on'));
      choose.replaceChildren();
      active.forEach(block => choose.add(new Option(block.querySelector('h1')?.textContent || '', block.getAttribute('dialect') || '')));
      if (active.some(block => block.getAttribute('dialect') === previous)) choose.value = previous;
      soundMap.hidden = root.dataset.zdView !== 'sound-map';
      filterRows();
      outputs.querySelectorAll('.block').forEach(block => {
        block.toggleAttribute('data-zd-sound-hidden', !soundMap.hidden && block.getAttribute('dialect') !== choose.value);
      });
    };
    choose.addEventListener('change', show);
    document.addEventListener('zd:view-change', show);
    document.getElementById('toggle-row')?.addEventListener('click', () => queueMicrotask(show));
    // Initial dialects are enabled by the pronunciation script at DOM ready.
    queueMicrotask(show);
  }
})();
