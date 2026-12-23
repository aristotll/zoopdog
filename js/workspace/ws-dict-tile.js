'use strict';

// The Workspace's Dictionary tile (docs/2026-12-19-free-layout-shell-plan.md, Phase 2; moved out of
// ws-dictionary.js in Phase 3): the install's status and Retry, the shared text to point at and, under it,
// the docked popup frame with the entries of the word last looked up. The last file of the `dictionary`
// script group, after ws-dictionary.js (whose service, docked frame and status text it uses).

/** @param {Document} document @param {string} tag @param {string} [className] @param {string} [text] */
function zdWsDictElement(document, tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

/** The Dictionary tile's status line and Retry button. @param {Document} document */
function zdWsDictState(document) {
  const state = zdWsDictElement(document, 'div', 'zd-ws-dict-state');
  const status = zdWsDictElement(document, 'p', 'zd-ws-dict-status');
  status.setAttribute('role', 'status');
  const retry = /** @type {HTMLButtonElement} */ (zdWsDictElement(document, 'button', 'zd-ws-button', 'Retry'));
  retry.type = 'button';
  retry.hidden = true;
  state.append(status, retry);
  return { state, status, retry };
}

/** The shared text as plain lines to point at (or a hint when it is empty). @param {HTMLElement} words @param {string} text */
function zdWsDictText(words, text) {
  const document = words.ownerDocument;
  words.textContent = '';
  const lines = text.split('\n').filter((line) => line.trim());
  if (!lines.length)
    words.appendChild(
      zdWsDictElement(document, 'p', 'zd-ws-hint', 'Type Vietnamese text in a Text tile to look its words up.')
    );
  for (const line of lines) words.appendChild(zdWsDictElement(document, 'p', '', line));
}

/**
 * The Dictionary widget's tile (ws-widgets.js registers it; it mounts once this group has run): the
 * install's status and Retry, the shared text to point at (hover, or tap on a touch screen) and, under
 * it, the docked frame with the entries of the word last pointed at here or in a Homophones tile. The
 * dialect chip picks the frame's pronunciation line.
 * @param {HTMLElement} element @param {import('./ws-widgets').ZdWsContext} context @param {boolean} [galaxy]
 */
function zdWsMountDictionary(element, context, galaxy = false) {
  const document = context.document;
  const service = context.dictionary();
  const { state, status, retry } = zdWsDictState(document);
  const label = zdWsDictElement(document, 'p', 'zd-ws-dict-label', 'Point at a word, or tap it on a touch screen:');
  label.id = `zd-ws-dict-label-${context.section.dataset.tileId}`;
  const words = zdWsDictElement(document, 'div', 'zd-ws-dict-text');
  words.lang = 'vi';
  words.dataset.zdWsPoint = '';
  words.setAttribute('role', 'region');
  words.setAttribute('aria-labelledby', label.id);
  const entry = zdWsDictElement(document, 'div', 'zd-ws-dict-entry');
  const empty = zdWsDictElement(
    document,
    'p',
    'zd-ws-hint zd-ws-dict-empty',
    'The entries of the word you point at show here.'
  );
  const frame = zdWorkspace.dictionary.dockFrame(document);
  frame.element.hidden = true;
  const map = zdWsDictElement(document, 'div', 'zd-ws-galaxy');
  if (galaxy) entry.appendChild(map);
  entry.append(empty, frame.element);
  element.append(state, label, words, entry);
  zdWsDictText(words, context.text());
  /** @type {unknown[] | null} */
  let last = null;
  let source = context.params.source;
  const unsubscribe = service.subscribe((readiness, busy) => {
    status.textContent = busy && !readiness ? 'Loading the dictionary…' : zdWorkspace.dictionary.statusText(readiness);
    status.dataset.state = readiness ? readiness.state : 'loading';
    retry.hidden = !readiness || !['ready-stale', 'unavailable'].includes(readiness.state);
    retry.disabled = busy;
  });
  const onRetry = () => {
    service.retry();
  };
  retry.addEventListener('click', onRetry);
  const removeDock = service.addDock({
    section: context.section,
    frame,
    dialect: () => context.params.dialect,
    // Open: the tile is not collapsed and this pane is the tab on show.
    open: () => !context.section.classList.contains('is-collapsed') && !context.pane.hidden,
    shown(results) {
      last = results;
      if (galaxy) zdWsRenderGalaxy(map, results);
      empty.hidden = true;
      frame.element.hidden = false;
    },
  });
  service.ensure();
  return {
    update(/** @type {import('./ws-widgets').ZdWsChange} */ change) {
      // A text change, or Text A / Text B switched: show the text this tile reads.
      if (change.type === 'text' || context.params.source !== source) zdWsDictText(words, context.text());
      source = context.params.source;
      // The entries on show switch to the new dialect's pronunciation line.
      if (change.type === 'params' && last) frame.populate(last, context.params.dialect);
    },
    unmount() {
      unsubscribe();
      removeDock();
      retry.removeEventListener('click', onRetry);
      frame.close();
    },
  };
}

/** Render an evidence graph of entry → attested forms, not inferred glyph relations.
 * @param {HTMLElement} area @param {import('./ws-dictionary').ZdWsEntry[]} results */
function zdWsRenderGalaxy(area, results) {
  const doc = area.ownerDocument;
  area.replaceChildren();
  for (const entry of results.slice(0, 20)) {
    const cluster = zdWsDictElement(doc, 'section', 'zd-ws-galaxy-cluster');
    const head = zdWsDictElement(doc, 'strong', 'zd-ws-galaxy-hub', entry.headwords.join(' / '));
    const branches = zdWsDictElement(doc, 'div', 'zd-ws-galaxy-branches');
    const detail = zdWsDictElement(
      doc,
      'div',
      'zd-ws-galaxy-detail',
      'Select a Chinese/Nôm form to inspect its saved entry.'
    );
    detail.setAttribute('role', 'status');
    const forms = new Map();
    for (const sense of entry.en) {
      if (sense.pos || /[A-Za-z]/.test(sense.def)) continue;
      for (const form of sense.def.match(/\p{Script=Han}+/gu) || []) forms.set(form, sense);
    }
    for (const [form, sense] of forms) {
      const button = /** @type {HTMLButtonElement} */ (
        zdWsDictElement(doc, 'button', 'zd-ws-galaxy-glyph', String(form))
      );
      button.type = 'button';
      button.lang = 'vi-Hani';
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', () => {
        for (const other of Array.from(branches.querySelectorAll('button')))
          other.setAttribute('aria-pressed', String(other === button));
        detail.textContent =
          'Saved form: ' +
          sense.def +
          ' · Reading: ' +
          (sense.headword || entry.headwords.join(' / ')) +
          ' · Entry meanings: ' +
          entry.en
            .filter((row) => row.pos || /[A-Za-z]/.test(row.def))
            .map((row) => row.def)
            .join('; ');
      });
      branches.append(button);
    }
    if (!forms.size) detail.textContent = 'No attested Hán–Nôm forms for this entry.';
    cluster.append(head, branches, detail);
    area.append(cluster);
  }
  if (results.length > 20)
    area.append(
      zdWsDictElement(doc, 'p', 'zd-ws-hint', 'First 20 entries graphed; all entries remain in the dictionary below.')
    );
}

const zdWsDictTile = { mount: zdWsMountDictionary, renderGalaxy: zdWsRenderGalaxy };

if (typeof globalThis !== 'undefined') {
  const scope = /** @type {any} */ (globalThis);
  scope.zdWorkspace = Object.assign(scope.zdWorkspace || {}, { dictTile: zdWsDictTile });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = zdWsDictTile;
}
