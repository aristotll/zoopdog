'use strict';

// The Workspace's widget registry, its lazily loaded script groups and the Phase 1 widgets
// (docs/2026-12-19-free-layout-shell-plan.md, "The widget contract"): Text, Reading, Homophones
// and About. A widget is `{id, title, group, params, size, classic, mount(element, context)}`;
// `mount` fills its tile's body and answers `{update(change), unmount()}`. The widgets call the same
// engines Classic calls (pronunciationGuide, getMultiWordHomophones, formatHomophonesLike,
// drawTonesAndGradients from zd-pron-*.js), so a reading here is the reading on pronunciation.html.

/** @typedef {import('../../zd-extension/js/zd-pron-core').PronunciationGuide} ZdWsGuide */
/** @typedef {Record<string, string[] | number>} ZdWsHomophoneSets */
/** @typedef {import('../../zd-extension/js/zd-pron-data').Dialect} ZdWsDialect */
/**
 * @typedef {{
 *   document: Document,
 *   params: Record<string, string>,
 *   text: () => string,
 *   setText: (value: string) => void,
 *   pron: (text: string) => ZdWsGuide | null,
 *   homophones: (text: string) => ZdWsHomophoneSets | null,
 *   format: (text: string, homophones: string[]) => string[],
 *   requestDraw: () => void,
 *   announce: (message: string) => void
 * }} ZdWsContext
 */
/** @typedef {{type: 'text' | 'params'}} ZdWsChange */
/** @typedef {{update: (change: ZdWsChange) => void, unmount: () => void}} ZdWsInstance */
/**
 * @typedef {import('./ws-layout').ZdWsWidgetSpec & {
 *   title: string, description: string, group: string | null, classic: string | null,
 *   mount: (element: HTMLElement, context: ZdWsContext) => ZdWsInstance
 * }} ZdWsWidget
 */

/**
 * Script groups, each loaded once, in order, only when a tile of that group is on the board. `pron`
 * is the pronunciation pages' scripts in their load order: zd-pron-core.js reads `realwords.js`
 * when it loads (homophones), so the group is one ordered unit, not one file per widget.
 */
const ZD_WS_GROUPS = Object.freeze({
  pron: Object.freeze([
    'zd-extension/js/lib/chroma.min.js',
    'zd-extension/js/zd-pron-data.js',
    'zd-extension/js/realwords.js',
    'zd-extension/js/zd-pron-format.js',
    'zd-extension/js/zd-pron-core.js',
    'zd-extension/js/zd-pron-functions.js',
    'zd-extension/js/zd-pron-drawtones.js'
  ])
});

/** The dialect setting of the Reading and Homophones widgets, labelled as on the Classic pages. */
const ZD_WS_DIALECTS = Object.freeze([
  {id: 'hanoi', label: 'Hà Nội'},
  {id: 'quangnam', label: 'Quảng Nam'},
  {id: 'saigon', label: 'Sài Gòn'}
]);
// How many homophones a tile lists before its "Show all N" button (as homophones.html).
const ZD_WS_HOMOPHONES_SHOWN = 20;
// Classic's sentence split (js/zd-pron.js, pronounceMe), so a reading wraps where Classic's does.
const ZD_WS_SENTENCES = /.*?([\.\?!\n:;](?=(\s\1){0,10}))|.{1,}$/g;

/** @type {Map<string, ZdWsWidget>} */
const zdWsRegistry = new Map();

/** Adds a widget; throws on a malformed spec or a taken id (ids are stored in layouts). @param {ZdWsWidget} widget */
function zdWsRegister(widget) {
  if (!widget || typeof widget.id !== 'string' || !/^[a-z][a-z0-9-]{0,30}$/.test(widget.id)) throw new Error('A widget needs an id of lower-case letters, digits and dashes.');
  if (zdWsRegistry.has(widget.id)) throw new Error(`Widget "${widget.id}" is registered already.`);
  if (typeof widget.title !== 'string' || !widget.title) throw new Error(`Widget "${widget.id}" needs a title.`);
  if (typeof widget.mount !== 'function') throw new Error(`Widget "${widget.id}" needs a mount function.`);
  if (widget.group !== null && !Object.prototype.hasOwnProperty.call(ZD_WS_GROUPS, widget.group)) throw new Error(`Widget "${widget.id}" names an unknown script group.`);
  for (const [name, param] of Object.entries(widget.params || {})) {
    if (!Array.isArray(param.values) || !param.values.includes(param.default)) throw new Error(`Widget "${widget.id}": setting "${name}" has no valid default.`);
  }
  zdWsRegistry.set(widget.id, Object.freeze({...widget}));
  return zdWsRegistry.get(widget.id);
}

/** @param {string} id */
function zdWsWidget(id) {
  return zdWsRegistry.get(id) || null;
}

/** Every registered widget, in registration order (the Add tray's order). */
function zdWsWidgetList() {
  return Array.from(zdWsRegistry.values());
}

/** The layout specs (settings and sizes) of every widget, for ws-layout.js. @returns {import('./ws-layout').ZdWsSpecs} */
function zdWsSpecs() {
  /** @type {import('./ws-layout').ZdWsSpecs} */
  const specs = {};
  for (const widget of zdWsRegistry.values()) specs[widget.id] = {id: widget.id, params: widget.params, size: widget.size};
  return specs;
}

/** The script groups the tiles of `layout` need, each once. @param {import('./ws-layout').ZdWsLayout} layout */
function zdWsGroupsFor(layout) {
  const groups = new Set();
  for (const tile of layout.tiles) {
    const widget = zdWsWidget(tile.widget);
    if (widget && widget.group) groups.add(widget.group);
  }
  return Array.from(groups);
}

/** Appends a classic <script> for `src` and settles when it has run or failed. @param {Document} document @param {string} src @returns {Promise<void>} */
function zdWsAppendScript(document, src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = false;
    script.addEventListener('load', () => resolve(), {once: true});
    script.addEventListener('error', () => {
      script.remove();
      reject(new Error(`Could not load ${src}`));
    }, {once: true});
    document.head.appendChild(script);
  });
}

/**
 * A loader for the script groups: `load(name)` loads the group's files one after another, once (a
 * second call answers the same promise); a failure is forgotten, so Retry loads again.
 * @param {(src: string) => Promise<void>} loadScript
 */
function zdWsCreateLoader(loadScript) {
  /** @type {Map<string, Promise<void>>} */
  const pending = new Map();
  /** @type {Set<string>} */
  const done = new Set();
  /** @param {string} name */
  const load = (name) => {
    if (!Object.prototype.hasOwnProperty.call(ZD_WS_GROUPS, name)) return Promise.reject(new Error(`Unknown script group ${name}`));
    const known = pending.get(name);
    if (known) return known;
    const files = /** @type {Record<string, readonly string[]>} */ (ZD_WS_GROUPS)[name];
    const promise = files.reduce((chain, src) => chain.then(() => loadScript(src)), Promise.resolve())
      .then(() => { done.add(name); }, (error) => {
        pending.delete(name);
        throw error;
      });
    pending.set(name, promise);
    return promise;
  };
  return {load, loaded: (/** @type {string} */ name) => done.has(name)};
}

/**
 * The pronunciation engines, once the `pron` group has run (its files declare them as page-wide
 * names, as on pronunciation.html); null before that.
 */
function zdWsEngines() {
  if (typeof pronunciationGuide !== 'function' || typeof getMultiWordHomophones !== 'function') return null;
  return {
    guide: pronunciationGuide,
    homophones: getMultiWordHomophones,
    format: formatHomophonesLike,
    draw: typeof drawTonesAndGradients === 'function' ? drawTonesAndGradients : () => {}
  };
}

/** @param {string} id */
function zdWsDialectLabel(id) {
  const dialect = ZD_WS_DIALECTS.find((entry) => entry.id === id);
  return dialect ? dialect.label : id;
}

/** @param {Document} document @param {string} tag @param {string} [className] @param {string} [text] */
function zdWsElement(document, tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

/** A quiet line in a result area ("Type Vietnamese text ..."). @param {HTMLElement} area @param {string} message */
function zdWsShowHint(area, message) {
  area.textContent = '';
  area.appendChild(zdWsElement(area.ownerDocument, 'p', 'zd-ws-hint empty-hint', message));
}

/** The Text widget: the one text every other tile reads. @type {ZdWsWidget['mount']} */
function zdWsMountText(element, context) {
  const document = context.document;
  const field = /** @type {HTMLTextAreaElement} */ (zdWsElement(document, 'textarea', 'zd-ws-text'));
  field.lang = 'vi';
  field.spellcheck = false;
  field.setAttribute('aria-label', 'Vietnamese text');
  field.placeholder = 'Type or paste Vietnamese text';
  field.value = context.text();
  const onInput = () => context.setText(field.value);
  field.addEventListener('input', onInput);
  const bar = zdWsElement(document, 'div', 'zd-ws-text-bar');
  const clear = /** @type {HTMLButtonElement} */ (zdWsElement(document, 'button', 'zd-ws-button zd-ws-quiet', 'Clear'));
  clear.type = 'button';
  clear.addEventListener('click', () => {
    field.value = '';
    context.setText('');
    field.focus();
  });
  bar.appendChild(clear);
  element.append(field, bar);
  return {
    update(change) {
      if (change.type === 'text' && field.value !== context.text()) field.value = context.text();
    },
    unmount() {
      field.removeEventListener('input', onInput);
    }
  };
}

/** The Reading widget: one dialect's notation with its tone contours. @type {ZdWsWidget['mount']} */
function zdWsMountReading(element, context) {
  const document = context.document;
  // The class names drawTonesAndGradients draws over (`.block.on .pron .zoopdog-word`).
  const block = zdWsElement(document, 'div', 'block on zd-ws-reading');
  block.lang = 'vi';
  const pron = zdWsElement(document, 'div', 'pron');
  block.appendChild(pron);
  element.appendChild(block);
  const render = () => {
    const dialect = /** @type {ZdWsDialect} */ (context.params.dialect);
    block.setAttribute('dialect', dialect);
    const text = context.text();
    if (!text.trim()) return zdWsShowHint(pron, 'Type Vietnamese text in a Text tile to see its pronunciation.');
    const guide = context.pron(text);
    if (!guide) return zdWsShowHint(pron, 'The pronunciation engine is not loaded.');
    pron.textContent = '';
    for (const paragraph of guide[dialect].zd.match(ZD_WS_SENTENCES) || []) {
      const line = document.createElement('div');
      // The engine's own markup (zd-pron-core.js writes the phoneme spans), as Classic inserts it.
      line.innerHTML = paragraph;
      pron.appendChild(line);
    }
    context.requestDraw();
    return undefined;
  };
  render();
  return {update: render, unmount() { block.remove(); }};
}

/**
 * Fills `area` with one dialect's homophones as homophones.html does: the count, a warning when
 * there are too many, the IPA, the first ZD_WS_HOMOPHONES_SHOWN and a "Show all N" button.
 * @param {HTMLElement} area @param {ZdWsContext} context @param {string | number | string[]} results @param {string} ipa
 */
function zdWsFillHomophones(area, context, results, ipa) {
  const document = context.document;
  const total = typeof results === 'number' ? results : results.length;
  area.textContent = '';
  area.appendChild(zdWsElement(document, 'div', 'total', `${total} homophone${total === 1 ? '' : 's'}`));
  if (typeof results === 'number' || typeof results === 'string') {
    area.appendChild(zdWsElement(document, 'div', 'warning', 'The number of results is too large to show.'));
    return;
  }
  const ipaLine = zdWsElement(document, 'div', 'ipa');
  ipaLine.innerHTML = ipa;
  area.appendChild(ipaLine);
  const formatted = context.format(context.text(), results);
  const list = zdWsElement(document, 'div', 'zd-ws-homophone-list');
  /** @param {string[]} items */
  const append = (items) => items.forEach((item) => list.appendChild(zdWsElement(document, 'p', 'homophone', item)));
  append(formatted.slice(0, ZD_WS_HOMOPHONES_SHOWN));
  area.appendChild(list);
  if (formatted.length > ZD_WS_HOMOPHONES_SHOWN) {
    const more = /** @type {HTMLButtonElement} */ (zdWsElement(document, 'button', 'zd-ws-button show-all', `Show all ${formatted.length}`));
    more.type = 'button';
    more.addEventListener('click', () => {
      more.remove();
      append(formatted.slice(ZD_WS_HOMOPHONES_SHOWN));
      context.announce(`Showing all ${formatted.length} homophones.`);
    });
    area.appendChild(more);
  }
  if (!total) area.appendChild(zdWsElement(document, 'p', 'zd-ws-hint', 'No other words sound the same.'));
}

/** The Homophones widget: one dialect's homophones of the text. @type {ZdWsWidget['mount']} */
function zdWsMountHomophones(element, context) {
  const area = zdWsElement(context.document, 'div', 'pron homophones zd-ws-homophones');
  area.lang = 'vi';
  element.appendChild(area);
  const render = () => {
    const text = context.text();
    if (!text.trim()) return zdWsShowHint(area, 'Type Vietnamese text in a Text tile to see its homophones.');
    const all = context.homophones(text);
    const guide = context.pron(text);
    if (!all || !guide) return zdWsShowHint(area, 'The pronunciation engine is not loaded.');
    const dialect = /** @type {ZdWsDialect} */ (context.params.dialect);
    zdWsFillHomophones(area, context, all[dialect], guide[dialect].ipa);
    return undefined;
  };
  render();
  return {update: render, unmount() { area.remove(); }};
}

/** The About widget: the site's credits, from the page's <template id="zd-ws-about">. @type {ZdWsWidget['mount']} */
function zdWsMountAbout(element, context) {
  const template = /** @type {HTMLTemplateElement | null} */ (context.document.getElementById('zd-ws-about'));
  const content = template ? template.content.cloneNode(true) : zdWsElement(context.document, 'p', '', 'Zoopdog, by Justin Douglas.');
  const wrapper = zdWsElement(context.document, 'div', 'zd-ws-about');
  wrapper.appendChild(content);
  element.appendChild(wrapper);
  return {update() {}, unmount() { wrapper.remove(); }};
}

const ZD_WS_DIALECT_PARAM = Object.freeze({values: ZD_WS_DIALECTS.map((dialect) => dialect.id), default: 'hanoi'});

/** Registers the Phase 1 widgets (once). */
function zdWsRegisterBuiltins() {
  if (zdWsRegistry.size) return;
  zdWsRegister({id: 'text', title: 'Text', description: 'The Vietnamese text every tile reads.', group: null, classic: null,
    size: {min: {w: 1, h: 1}, default: {w: 2, h: 1}}, mount: zdWsMountText});
  zdWsRegister({id: 'reading', title: 'Reading', description: 'The pronunciation in one dialect, with tone contours.', group: 'pron',
    classic: 'pronunciation.html', params: {dialect: ZD_WS_DIALECT_PARAM}, size: {min: {w: 1, h: 1}, default: {w: 2, h: 2}}, mount: zdWsMountReading});
  zdWsRegister({id: 'homophones', title: 'Homophones', description: 'Words that sound the same in one dialect, with the IPA.', group: 'pron',
    classic: 'homophones.html', params: {dialect: ZD_WS_DIALECT_PARAM}, size: {min: {w: 1, h: 1}, default: {w: 2, h: 3}}, mount: zdWsMountHomophones});
  zdWsRegister({id: 'about', title: 'About', description: 'Credits: the dictionary, wordlist and sources.', group: null,
    classic: 'index.html', size: {min: {w: 1, h: 1}, default: {w: 4, h: 1}}, mount: zdWsMountAbout});
}

zdWsRegisterBuiltins();

const zdWsWidgets = {
  DIALECTS: ZD_WS_DIALECTS,
  GROUPS: ZD_WS_GROUPS,
  HOMOPHONES_SHOWN: ZD_WS_HOMOPHONES_SHOWN,
  appendScript: zdWsAppendScript,
  createLoader: zdWsCreateLoader,
  dialectLabel: zdWsDialectLabel,
  engines: zdWsEngines,
  get: zdWsWidget,
  groupsFor: zdWsGroupsFor,
  list: zdWsWidgetList,
  register: zdWsRegister,
  specs: zdWsSpecs
};

if (typeof globalThis !== 'undefined') {
  const scope = /** @type {any} */ (globalThis);
  scope.zdWorkspace = Object.assign(scope.zdWorkspace || {}, {widgets: zdWsWidgets});
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = zdWsWidgets;
}
