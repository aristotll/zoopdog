'use strict';

// The Workspace's widget registry, its lazily loaded script groups and its widgets
// (docs/2026-12-19-free-layout-shell-plan.md, "The widget contract"): Text, Reading, Homophones and
// About (Phase 1); IPA, Dictionary (with pointer lookup) and Guide (Phase 2); Tones (2026-12-20, ws-tones.js). A widget is
// `{id, title, group, params, size, classic, mount(element, context)}`; `mount` fills its tile's body
// and answers `{update(change), unmount()}`. The widgets call the same engines Classic calls
// (pronunciationGuide, getMultiWordHomophones, formatHomophonesLike, drawTonesAndGradients from
// zd-pron-*.js), so a reading here is the reading on pronunciation.html.

/** @typedef {import('../../zd-extension/js/zd-pron-core').PronunciationGuide} ZdWsGuide */
/** @typedef {Record<string, string[] | number>} ZdWsHomophoneSets */
/** @typedef {import('../../zd-extension/js/zd-pron-data').Dialect} ZdWsDialect */
/**
 * @typedef {{
 *   document: Document,
 *   params: Record<string, string>,
 *   text: () => string,
 *   setText: (value: string) => void,
 *   lookUp: (field: HTMLTextAreaElement) => void,
 *   pron: (text: string) => ZdWsGuide | null,
 *   homophones: (text: string) => ZdWsHomophoneSets | null,
 *   format: (text: string, homophones: string[]) => string[],
 *   requestDraw: () => void,
 *   announce: (message: string) => void,
 *   section: HTMLElement,
 *   pane: HTMLElement,
 *   dictionary: () => ReturnType<typeof import('./ws-dictionary').create>,
 *   guidePage: () => Promise<string>
 * }} ZdWsContext
 */
/** @typedef {{type: 'text' | 'params'}} ZdWsChange */
/** @typedef {{update: (change: ZdWsChange) => void, unmount: () => void}} ZdWsInstance */
/**
 * @typedef {import('./ws-layout').ZdWsWidgetSpec & {
 *   title: string, description: string, group: string | null, classic: string | null, classicParam?: string,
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
    'zd-extension/js/zd-pron-drawtones.js',
    // The Tones tile (docs/2026-12-20-style-ideas-research.md, D2): needs the engine's `tones` and drawTone.
    'js/workspace/ws-tones.js',
  ]),
  // The demo page's dictionary parts (popupdict.pug's scripts, without its page glue), then the
  // Workspace's own service over them. The frame loads its own scripts inside its iframe.
  dictionary: Object.freeze([
    'zd-extension/js/lib/dexie.min.js',
    'zd-extension/js/zd-words.js',
    'zd-extension/js/zd-dictionary-runtime.js',
    'zd-extension/js/zd-popup-protocol.js',
    'zd-extension/js/highlighter.js',
    'zd-extension/js/showframe.js',
    'js/workspace/ws-dictionary.js',
    'js/workspace/ws-dict-tile.js',
  ]),
});
// What a tile says while its group loads or after it failed.
const ZD_WS_GROUP_NAMES = Object.freeze({ pron: 'the pronunciation engine', dictionary: 'the dictionary' });

/** The dialect setting of the Reading, IPA, Homophones and Dictionary widgets, labelled as on the Classic pages. */
const ZD_WS_DIALECTS = Object.freeze([
  { id: 'hanoi', label: 'Hà Nội' },
  { id: 'quangnam', label: 'Quảng Nam' },
  { id: 'saigon', label: 'Sài Gòn' },
]);
// How many homophones a tile lists before its "Show all N" button (as homophones.html).
const ZD_WS_HOMOPHONES_SHOWN = 20;
// Classic's sentence split (js/zd-pron.js, pronounceMe), so a reading wraps where Classic's does.
const ZD_WS_SENTENCES = /.*?([\.\?!\n:;](?=(\s\1){0,10}))|.{1,}$/g;

/** @type {Map<string, ZdWsWidget>} */
const zdWsRegistry = new Map();

/** Adds a widget; throws on a malformed spec or a taken id (ids are stored in layouts). @param {ZdWsWidget} widget */
function zdWsRegister(widget) {
  if (!widget || typeof widget.id !== 'string' || !/^[a-z][a-z0-9-]{0,30}$/.test(widget.id))
    throw new Error('A widget needs an id of lower-case letters, digits and dashes.');
  if (zdWsRegistry.has(widget.id)) throw new Error(`Widget "${widget.id}" is registered already.`);
  if (typeof widget.title !== 'string' || !widget.title) throw new Error(`Widget "${widget.id}" needs a title.`);
  if (typeof widget.mount !== 'function') throw new Error(`Widget "${widget.id}" needs a mount function.`);
  if (widget.group !== null && !Object.prototype.hasOwnProperty.call(ZD_WS_GROUPS, widget.group))
    throw new Error(`Widget "${widget.id}" names an unknown script group.`);
  for (const [name, param] of Object.entries(widget.params || {})) {
    if (!Array.isArray(param.values) || !param.values.includes(param.default))
      throw new Error(`Widget "${widget.id}": setting "${name}" has no valid default.`);
  }
  zdWsRegistry.set(widget.id, Object.freeze({ ...widget }));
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
  for (const widget of zdWsRegistry.values())
    specs[widget.id] = { id: widget.id, params: widget.params, size: widget.size };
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
    script.addEventListener('load', () => resolve(), { once: true });
    script.addEventListener(
      'error',
      () => {
        script.remove();
        reject(new Error(`Could not load ${src}`));
      },
      { once: true }
    );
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
    if (!Object.prototype.hasOwnProperty.call(ZD_WS_GROUPS, name))
      return Promise.reject(new Error(`Unknown script group ${name}`));
    const known = pending.get(name);
    if (known) return known;
    const files = /** @type {Record<string, readonly string[]>} */ (ZD_WS_GROUPS)[name];
    const promise = files
      .reduce((chain, src) => chain.then(() => loadScript(src)), Promise.resolve())
      .then(
        () => {
          done.add(name);
        },
        (error) => {
          pending.delete(name);
          throw error;
        }
      );
    pending.set(name, promise);
    return promise;
  };
  return { load, loaded: (/** @type {string} */ name) => done.has(name) };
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
    // Every contour on the board: the readings' (as Classic draws them), then the Tones tiles' (ws-tones.js).
    draw: (/** @type {ParentNode} */ root) => {
      if (typeof drawTonesAndGradients === 'function') drawTonesAndGradients();
      if (zdWorkspace.tones) zdWorkspace.tones.draw(root);
    },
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
  // Keyboard lookup (Phase 3): Ctrl+Enter (⌘+Enter on a Mac) looks up the word at the caret.
  const onKey = (/** @type {KeyboardEvent} */ event) => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    event.preventDefault();
    context.lookUp(field);
  };
  field.addEventListener('keydown', onKey);
  field.setAttribute('aria-keyshortcuts', 'Control+Enter Meta+Enter');
  const bar = zdWsElement(document, 'div', 'zd-ws-text-bar');
  // Shown only while a Dictionary tile is on the board (css/workspace.styl, `.has-dictionary`).
  const look = /** @type {HTMLButtonElement} */ (
    zdWsElement(document, 'button', 'zd-ws-button zd-ws-lookup', 'Look up')
  );
  look.type = 'button';
  look.title = 'Look up the word at the caret (Ctrl+Enter)';
  look.addEventListener('click', () => context.lookUp(field));
  bar.appendChild(look);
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
    update() {
      // A text change, or Text A / Text B switched: show the text this tile edits.
      if (field.value !== context.text()) field.value = context.text();
    },
    unmount() {
      field.removeEventListener('input', onInput);
      field.removeEventListener('keydown', onKey);
    },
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
  return {
    update: render,
    unmount() {
      block.remove();
    },
  };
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
  // Pointer lookup: with a Dictionary tile on the board, these words can be pointed at (ws-dictionary.js).
  list.dataset.zdWsPoint = '';
  /** @param {string[]} items */
  const append = (items) => items.forEach((item) => list.appendChild(zdWsElement(document, 'p', 'homophone', item)));
  append(formatted.slice(0, ZD_WS_HOMOPHONES_SHOWN));
  area.appendChild(list);
  if (formatted.length > ZD_WS_HOMOPHONES_SHOWN) {
    const more = /** @type {HTMLButtonElement} */ (
      zdWsElement(document, 'button', 'zd-ws-button show-all', `Show all ${formatted.length}`)
    );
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
  return {
    update: render,
    unmount() {
      area.remove();
    },
  };
}

/** The About widget: the site's credits, from the page's <template id="zd-ws-about">. @type {ZdWsWidget['mount']} */
function zdWsMountAbout(element, context) {
  const template = /** @type {HTMLTemplateElement | null} */ (context.document.getElementById('zd-ws-about'));
  const content = template
    ? template.content.cloneNode(true)
    : zdWsElement(context.document, 'p', '', 'Zoopdog, by Justin Douglas.');
  const wrapper = zdWsElement(context.document, 'div', 'zd-ws-about');
  wrapper.appendChild(content);
  element.appendChild(wrapper);
  return {
    update() {},
    unmount() {
      wrapper.remove();
    },
  };
}

/** The IPA widget: the text in the IPA of one dialect (shown on homophones.html above the list). @type {ZdWsWidget['mount']} */
function zdWsMountIpa(element, context) {
  const area = zdWsElement(context.document, 'div', 'zd-ws-ipa');
  area.lang = 'vi';
  element.appendChild(area);
  const render = () => {
    const text = context.text();
    if (!text.trim()) return zdWsShowHint(area, 'Type Vietnamese text in a Text tile to see its IPA.');
    const guide = context.pron(text);
    if (!guide) return zdWsShowHint(area, 'The pronunciation engine is not loaded.');
    area.textContent = '';
    const line = zdWsElement(context.document, 'div', 'ipa');
    // The engine's own markup, as homophones.html inserts it.
    line.innerHTML = guide[/** @type {ZdWsDialect} */ (context.params.dialect)].ipa;
    area.appendChild(line);
    return undefined;
  };
  render();
  return {
    update: render,
    unmount() {
      area.remove();
    },
  };
}

/** The notation guide's sections (pronguide.html, `#legend`), by the id of their anchor. */
const ZD_WS_GUIDE_SECTIONS = Object.freeze([
  { id: 'consonants', label: 'Consonants' },
  { id: 'vowels', label: 'Vowels' },
  { id: 'length', label: 'Length' },
  { id: 'register', label: 'Tones and stops' },
]);
// The guide's phoneme recordings (Wikimedia Commons, as on pronguide.html): the one other host the
// Workspace may reach, and only when the reader presses a sound.
const ZD_WS_GUIDE_AUDIO_HOST = 'upload.wikimedia.org';

/** True for a guide recording the Workspace may play. @param {string | null} src */
function zdWsGuideAudioAllowed(src) {
  try {
    const url = new URL(String(src));
    return url.protocol === 'https:' && url.hostname === ZD_WS_GUIDE_AUDIO_HOST;
  } catch (error) {
    return false;
  }
}

/**
 * Makes an imported part of pronguide.html inert beyond its text and links: no scripts or embedded
 * content, no event attributes, no ids (two Guide tiles may show the same section), links open apart.
 * @param {Element} root
 */
function zdWsCleanGuide(root) {
  for (const node of Array.from(
    root.querySelectorAll('script, style, iframe, object, embed, link, meta, form, template')
  ))
    node.remove();
  for (const node of [root, ...Array.from(root.querySelectorAll('*'))]) {
    for (const attribute of Array.from(node.attributes)) {
      if (/^on/i.test(attribute.name) || attribute.name === 'id') node.removeAttribute(attribute.name);
    }
    if (node.tagName === 'A' && node.hasAttribute('href')) {
      let safe = false;
      try {
        safe = /^https?:$/.test(new URL(String(node.getAttribute('href')), node.ownerDocument.baseURI).protocol);
      } catch (error) {
        safe = false;
      }
      if (safe) {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer');
      } else node.removeAttribute('href');
    }
  }
}

/**
 * Fills `area` with one section of the guide page `page`: the part between the section's anchor and the
 * next, without its h2 (the chip names it), made inert; the examples rendered as pronguide.html renders
 * them; each Wikimedia recording a button (role, tab stop, label) whose address waits in an attribute.
 * @param {HTMLElement} area @param {string} page @param {string} section
 */
function zdWsRenderGuide(area, page, section) {
  const document = area.ownerDocument;
  const win = /** @type {Window & typeof globalThis} */ (document.defaultView);
  const parsed = new win.DOMParser().parseFromString(page, 'text/html');
  const anchor = parsed.getElementById(section);
  if (!anchor || !anchor.closest('#legend')) return zdWsShowHint(area, 'This section is not in the notation guide.');
  area.textContent = '';
  for (
    let node = anchor.nextElementSibling;
    node && !(node.tagName === 'A' && node.id);
    node = node.nextElementSibling
  ) {
    if (node.tagName === 'H2') continue;
    const copy = /** @type {Element} */ (document.importNode(node, true));
    zdWsCleanGuide(copy);
    area.appendChild(copy);
  }
  const engines = zdWsEngines();
  for (const example of Array.from(area.querySelectorAll('dt.zd'))) {
    const source = (example.textContent || '').trim();
    if (source && engines)
      example.innerHTML = engines.guide(source)[example.classList.contains('saigon') ? 'saigon' : 'hanoi'].zd;
  }
  for (const word of Array.from(area.querySelectorAll('dt.zd.toneless .zoopdog-word'))) word.setAttribute('tone', '');
  for (const phoneme of Array.from(area.querySelectorAll('[audio]'))) {
    const src = phoneme.getAttribute('audio');
    phoneme.removeAttribute('audio');
    if (!zdWsGuideAudioAllowed(src)) continue;
    phoneme.classList.add('zd-ws-sound');
    phoneme.setAttribute('role', 'button');
    phoneme.setAttribute('tabindex', '0');
    phoneme.setAttribute('aria-label', `Play the sound ${phoneme.textContent || ''}`.trim());
    phoneme.setAttribute('data-zd-ws-sound', String(src));
  }
  return undefined;
}

/**
 * A click or Enter / Space on a guide sound plays it, in one Audio element made on the first press (so
 * nothing is fetched before one).
 * @param {Window & typeof globalThis} win @param {(message: string) => void} announce
 */
function zdWsSoundPlayer(win, announce) {
  /** @type {HTMLAudioElement | null} */
  let audio = null;
  /** @param {Event} event */
  const onPress = (event) => {
    const key = event.type === 'keydown' ? /** @type {KeyboardEvent} */ (event).key : 'Enter';
    const sound = /** @type {Element} */ (event.target).closest('[data-zd-ws-sound]');
    if ((key !== 'Enter' && key !== ' ') || !sound) return;
    event.preventDefault();
    if (!audio) audio = new win.Audio();
    audio.pause();
    audio.src = String(sound.getAttribute('data-zd-ws-sound'));
    const played = audio.play();
    if (played && typeof played.catch === 'function') played.catch(() => announce('The sound could not be played.'));
  };
  return {
    onPress,
    stop() {
      if (audio) audio.pause();
    },
  };
}

/**
 * The Guide widget: one section of the notation guide, read from pronguide.html (same site, once per
 * page), its examples rendered by the pronunciation engine as on that page, its sounds played on a
 * press (a button each, Enter or Space).
 * @type {ZdWsWidget['mount']}
 */
function zdWsMountGuide(element, context) {
  const document = context.document;
  const area = zdWsElement(document, 'div', 'zd-ws-guide');
  element.appendChild(area);
  /** @type {string | null} */
  let page = null;
  let alive = true;
  const render = () => {
    if (page === null) return;
    zdWsRenderGuide(area, page, context.params.section);
    context.requestDraw();
  };
  const player = zdWsSoundPlayer(/** @type {Window & typeof globalThis} */ (document.defaultView), context.announce);
  area.addEventListener('click', player.onPress);
  area.addEventListener('keydown', player.onPress);
  const load = () => {
    zdWsShowHint(area, 'Loading the notation guide…');
    context.guidePage().then(
      (text) => {
        if (!alive) return;
        page = text;
        render();
      },
      () => {
        if (!alive) return;
        area.textContent = '';
        const line = zdWsElement(document, 'p', 'zd-ws-hint zd-ws-error', 'The notation guide could not be loaded.');
        line.setAttribute('role', 'status');
        const again = /** @type {HTMLButtonElement} */ (zdWsElement(document, 'button', 'zd-ws-button', 'Retry'));
        again.type = 'button';
        again.addEventListener('click', load, { once: true });
        area.append(line, again);
      }
    );
  };
  load();
  return {
    update(change) {
      if (change.type === 'params') render();
    },
    unmount() {
      alive = false;
      player.stop();
      area.remove();
    },
  };
}

/** Pronunciation DAW: three generated dialect tracks and explicitly selected authentic guide clips.
 * @type {ZdWsWidget['mount']} */
function zdWsMountDaw(element, context) {
  const doc = context.document;
  const tracks = zdWsElement(doc, 'div', 'zd-ws-daw-tracks');
  const hint = zdWsElement(
    doc,
    'p',
    'zd-ws-hint',
    'Tracks show generated pronunciation, not recordings. Guide samples below are individual phonemes.'
  );
  const samples = /** @type {HTMLSelectElement} */ (zdWsElement(doc, 'select', 'zd-ws-daw-samples'));
  samples.setAttribute('aria-label', 'Recorded guide phoneme');
  const audio = doc.createElement('audio');
  audio.controls = true;
  audio.preload = 'none';
  audio.hidden = true;
  const play = /** @type {HTMLButtonElement} */ (zdWsElement(doc, 'button', 'zd-ws-button', 'Load sample'));
  play.type = 'button';
  play.disabled = true;
  const loop = doc.createElement('input');
  loop.type = 'checkbox';
  const label = zdWsElement(doc, 'label', '', 'Loop sample ');
  label.append(loop);
  loop.addEventListener('change', () => {
    audio.loop = loop.checked;
  });
  const status = zdWsElement(doc, 'p', 'zd-ws-hint', 'No recorded phrase audio is available.');
  status.setAttribute('role', 'status');
  const render = () => {
    tracks.replaceChildren();
    const value = context.text().trim();
    const guide = value ? context.pron(value) : null;
    for (const dialect of ZD_WS_DIALECTS) {
      const track = zdWsElement(doc, 'section', 'zd-ws-daw-track');
      track.append(zdWsElement(doc, 'strong', '', dialect.label));
      const rail = zdWsElement(doc, 'div', 'block on zd-ws-daw-rail');
      rail.setAttribute('dialect', dialect.id);
      const reading = zdWsElement(doc, 'div', 'pron');
      if (guide) reading.innerHTML = guide[/** @type {ZdWsDialect} */ (dialect.id)].zd;
      else reading.textContent = 'Type text in a Text tile';
      rail.append(reading);
      track.append(rail);
      tracks.append(track);
    }
    context.requestDraw();
  };
  let alive = true;
  context.guidePage().then(
    (page) => {
      if (!alive) return;
      const parsed = new /** @type {Window & typeof globalThis} */ (doc.defaultView).DOMParser().parseFromString(
        page,
        'text/html'
      );
      const seen = new Set();
      for (const node of Array.from(parsed.querySelectorAll('#legend [audio]'))) {
        const src = node.getAttribute('audio');
        if (!src || seen.has(src) || !zdWsGuideAudioAllowed(src)) continue;
        seen.add(src);
        const choice = doc.createElement('option');
        choice.value = src;
        choice.textContent =
          (node.textContent || '').trim() +
          ' · ' +
          (src.split('/').pop() || '').replace(/\.ogg$/i, '').replaceAll('_', ' ');
        samples.append(choice);
      }
      play.disabled = !samples.options.length;
    },
    () => {
      if (alive) status.textContent = 'Guide samples unavailable.';
    }
  );
  play.addEventListener('click', () => {
    if (!zdWsGuideAudioAllowed(samples.value)) return;
    audio.pause();
    audio.src = samples.value;
    audio.hidden = false;
    status.textContent = 'Recorded phoneme · waveform unavailable';
    audio.play()?.catch(() => {
      if (alive) status.textContent = 'Sample could not be played.';
    });
  });
  audio.addEventListener('error', () => {
    status.textContent = 'Sample could not be loaded.';
  });
  element.append(hint, tracks, samples, play, label, audio, status);
  render();
  return {
    update: render,
    unmount() {
      alive = false;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    },
  };
}

// Text A / Text B (Phase 3): which text a tile reads, or a Text tile edits. Left out of a layout at
// Text A, so a layout with one text reads as before.
const ZD_WS_SOURCE_PARAM = Object.freeze({
  values: ['a', 'b'],
  default: 'a',
  label: 'text',
  omitDefault: true,
  labels: Object.freeze({ a: 'Text A', b: 'Text B' }),
});
const ZD_WS_DIALECT_PARAM = Object.freeze({
  values: ZD_WS_DIALECTS.map((dialect) => dialect.id),
  default: 'hanoi',
  label: 'dialect',
  labels: Object.freeze(Object.fromEntries(ZD_WS_DIALECTS.map((dialect) => [dialect.id, dialect.label]))),
});
const ZD_WS_SECTION_PARAM = Object.freeze({
  values: ZD_WS_GUIDE_SECTIONS.map((section) => section.id),
  default: 'consonants',
  label: 'section',
  labels: Object.freeze(Object.fromEntries(ZD_WS_GUIDE_SECTIONS.map((section) => [section.id, section.label]))),
});

/** Registers the built-in widgets (once), in the Add tray's order. */
function zdWsRegisterBuiltins() {
  if (zdWsRegistry.size) return;
  zdWsRegister({
    id: 'text',
    title: 'Text',
    description: 'The Vietnamese text every tile reads.',
    group: null,
    classic: null,
    params: { source: ZD_WS_SOURCE_PARAM },
    size: { min: { w: 1, h: 1 }, default: { w: 2, h: 1 } },
    mount: zdWsMountText,
  });
  zdWsRegister({
    id: 'reading',
    title: 'Reading',
    description: 'The pronunciation in one dialect, with tone contours.',
    group: 'pron',
    classic: 'pronunciation.html',
    params: { dialect: ZD_WS_DIALECT_PARAM, source: ZD_WS_SOURCE_PARAM },
    size: { min: { w: 1, h: 1 }, default: { w: 2, h: 2 } },
    mount: zdWsMountReading,
  });
  zdWsRegister({
    id: 'ipa',
    title: 'IPA',
    description: 'The text in the International Phonetic Alphabet, in one dialect.',
    group: 'pron',
    classic: 'homophones.html',
    params: { dialect: ZD_WS_DIALECT_PARAM, source: ZD_WS_SOURCE_PARAM },
    size: { min: { w: 1, h: 1 }, default: { w: 2, h: 1 } },
    mount: zdWsMountIpa,
  });
  zdWsRegister({
    id: 'homophones',
    title: 'Homophones',
    description: 'Words that sound the same in one dialect, with the IPA.',
    group: 'pron',
    classic: 'homophones.html',
    params: { dialect: ZD_WS_DIALECT_PARAM, source: ZD_WS_SOURCE_PARAM },
    size: { min: { w: 1, h: 1 }, default: { w: 2, h: 3 } },
    mount: zdWsMountHomophones,
  });
  zdWsRegister({
    id: 'dictionary',
    title: 'Dictionary',
    description: 'Point at or tap a word to see its entries; words in Homophones tiles too.',
    group: 'dictionary',
    classic: 'popupdict.html',
    params: { dialect: ZD_WS_DIALECT_PARAM, source: ZD_WS_SOURCE_PARAM },
    size: { min: { w: 1, h: 2 }, default: { w: 2, h: 3 } },
    // Its tile lives with the dictionary service (ws-dict-tile.js, the last file of its group, loaded
    // before a tile of the group mounts), so a board without a Dictionary tile loads none of it.
    mount: (element, context) => zdWorkspace.dictTile.mount(element, context),
  });
  zdWsRegister({
    id: 'guide',
    title: 'Guide',
    description: 'One section of the notation guide: what each symbol sounds like.',
    group: 'pron',
    classic: 'pronguide.html',
    classicParam: 'section',
    params: { section: ZD_WS_SECTION_PARAM },
    size: { min: { w: 1, h: 1 }, default: { w: 2, h: 2 } },
    mount: zdWsMountGuide,
  });
  zdWsRegister({
    id: 'tones',
    title: 'Tones',
    description: 'The six tones in each dialect, drawn on one staff; tones that sound alike outlined.',
    group: 'pron',
    classic: 'pronguide.html',
    size: { min: { w: 2, h: 1 }, default: { w: 2, h: 2 } },
    // Its tile lives in ws-tones.js, the last file of the `pron` group (loaded before a tile of the group mounts).
    mount: (element, context) => zdWorkspace.tones.mount(element, context),
  });
  zdWsRegister({
    id: 'pronunciation-daw',
    title: 'Pronunciation DAW',
    description: 'Compare dialect tracks and play authentic guide recordings.',
    group: 'pron',
    classic: 'pronunciation.html',
    params: { source: ZD_WS_SOURCE_PARAM },
    size: { min: { w: 2, h: 2 }, default: { w: 4, h: 3 } },
    mount: zdWsMountDaw,
  });
  zdWsRegister({
    id: 'glyph-galaxy',
    title: 'Glyph Galaxy',
    description: 'Explore the dictionary’s attested glyphs, readings and definitions.',
    group: 'dictionary',
    classic: 'popupdict.html',
    params: { dialect: ZD_WS_DIALECT_PARAM, source: ZD_WS_SOURCE_PARAM },
    size: { min: { w: 2, h: 2 }, default: { w: 4, h: 3 } },
    mount: (element, context) => zdWorkspace.dictTile.mount(element, context, true),
  });
  zdWsRegister({
    id: 'about',
    title: 'About',
    description: 'Credits: the dictionary, wordlist and sources.',
    group: null,
    classic: 'index.html',
    size: { min: { w: 1, h: 1 }, default: { w: 4, h: 1 } },
    mount: zdWsMountAbout,
  });
}

zdWsRegisterBuiltins();

const zdWsWidgets = {
  DIALECTS: ZD_WS_DIALECTS,
  GROUPS: ZD_WS_GROUPS,
  GROUP_NAMES: ZD_WS_GROUP_NAMES,
  GUIDE_SECTIONS: ZD_WS_GUIDE_SECTIONS,
  cleanGuide: zdWsCleanGuide,
  guideAudioAllowed: zdWsGuideAudioAllowed,
  HOMOPHONES_SHOWN: ZD_WS_HOMOPHONES_SHOWN,
  appendScript: zdWsAppendScript,
  createLoader: zdWsCreateLoader,
  dialectLabel: zdWsDialectLabel,
  engines: zdWsEngines,
  get: zdWsWidget,
  groupsFor: zdWsGroupsFor,
  list: zdWsWidgetList,
  register: zdWsRegister,
  specs: zdWsSpecs,
};

if (typeof globalThis !== 'undefined') {
  const scope = /** @type {any} */ (globalThis);
  scope.zdWorkspace = Object.assign(scope.zdWorkspace || {}, { widgets: zdWsWidgets });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = zdWsWidgets;
}
