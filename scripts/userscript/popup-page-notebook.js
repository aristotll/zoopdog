// Page notebook: selected lookups become a page-session folio, spelling register or recall deck.
// The source page stays untouched: exact text-node anchors are retained only while this mode is active.

/** @typedef {{node: Text, start: number, end: number, original: string, parent: Element}} ZooNotebookSpan */
/** @typedef {{word: string, meaning: string, spans: ZooNotebookSpan[]}} ZooNotebookNote */
const ZOO_NOTEBOOK_MAX = 48;
const ZOO_NOTEBOOK_UNSAFE =
  'a, button, summary, nav, header, pre, code, svg, input, textarea, select, [role="button"], [contenteditable], [hidden], [aria-hidden="true"], [id^="zoopdog-"], rt, rp';

/** @type {ZooNotebookNote[]} */
let zooNotebookNotes = [];
/** @type {HTMLElement | null} */
let zooNotebookRoot = null;
let zooNotebookMode = '';
let zooNotebookOpen = false;
let zooNotebookQuery = '';
let zooNotebookCursor = 0;
let zooNotebookRevealed = false;
let zooNotebookLimit = false;

/** @param {string} mode */
function zooIsNotebook(mode) {
  return mode === 'folio' || mode === 'register' || mode === 'recall';
}

/** @param {ZooNotebookNote} note */
function zooNotebookAnchorValid(note) {
  return note.spans.every(
    ({ node, parent, original }) =>
      node.isConnected &&
      node.parentElement === parent &&
      node.getRootNode() === document &&
      node.data === original &&
      !parent.closest(ZOO_NOTEBOOK_UNSAFE)
  );
}

/** @param {ZooNotebookNote} a @param {ZooNotebookNote} b */
function zooNotebookOrder(a, b) {
  const first = a.spans[0];
  const next = b.spans[0];
  if (first.node === next.node) return first.start - next.start;
  // Deleted/replaced source anchors keep their stored reading but are never reattached by spelling.
  if (!zooNotebookAnchorValid(a) || !zooNotebookAnchorValid(b)) {
    return Number(zooNotebookAnchorValid(b)) - Number(zooNotebookAnchorValid(a));
  }
  return first.node.compareDocumentPosition(next.node) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
}

/** @param {ZooNotebookNote} note */
function zooNotebookJump(note) {
  if (!zooNotebookAnchorValid(note)) {
    zooRenderNotebook();
    return;
  }
  const span = note.spans[0];
  const range = document.createRange();
  range.setStart(span.node, span.start);
  range.setEnd(span.node, span.end);
  // Close the sheet before going back to the original occurrence; do not touch native selection.
  const rect = range.getBoundingClientRect();
  if (!rect.width || !rect.height) {
    const status = zooNotebookRoot?.querySelector('[data-notebook-status]');
    if (status) status.textContent = 'Source is not visible right now.';
    return;
  }
  zooNotebookOpen = false;
  zooRenderNotebook();
  span.parent.scrollIntoView({ block: 'center', inline: 'nearest' });
  const current = range.getBoundingClientRect();
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop || 0;
  const height = viewport?.height || window.innerHeight;
  if (current.top < top || current.bottom > top + height) window.scrollBy(0, current.top - top - height / 2);
  // Highlight the precise span if this platform supports CSS Custom Highlights. This does not
  // alter the host selection, and the dedicated key is removed after the short cue.
  const registry = zooNotebookHighlights();
  if (registry && typeof Highlight === 'function') {
    const ranges = note.spans.map(({ node, start, end }) => {
      const part = document.createRange();
      part.setStart(node, start);
      part.setEnd(node, end);
      return part;
    });
    const highlight = /** @type {Highlight} */ (Reflect.construct(Highlight, ranges));
    registry.set('zoopdog-notebook-jump', highlight);
    window.setTimeout(() => {
      if (registry.get('zoopdog-notebook-jump') === highlight) registry.delete('zoopdog-notebook-jump');
    }, 1800);
  }
}

// Some DOM typings omit the iterable HighlightRegistry methods, which are standardized as maplike.
function zooNotebookHighlights() {
  if (typeof CSS === 'undefined' || !CSS.highlights) return null;
  return /** @type {Map<string, Highlight>} */ (/** @type {unknown} */ (CSS.highlights));
}

/** @param {string} tag @param {string} text @param {string} [className] */
function zooNotebookElement(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

/** @param {string} text @param {() => void} run */
function zooNotebookButton(text, run) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  button.addEventListener('click', run);
  return button;
}

/** @param {ZooNotebookNote} note */
function zooNotebookRemove(note) {
  zooNotebookNotes = zooNotebookNotes.filter((item) => item !== note);
  zooNotebookCursor = Math.min(zooNotebookCursor, Math.max(0, zooNotebookNotes.length - 1));
  zooNotebookRevealed = false;
  zooNotebookLimit = false;
  zooRenderNotebook();
  const focus = zooNotebookRoot?.querySelector('button');
  if (focus instanceof HTMLElement) focus.focus({ preventScroll: true });
}

/** @param {ZooNotebookNote} note @param {string} [label] */
function zooNotebookJumpButton(note, label = 'Return to source') {
  const button = zooNotebookButton(zooNotebookAnchorValid(note) ? label : 'Source changed', () =>
    zooNotebookJump(note)
  );
  button.disabled = !zooNotebookAnchorValid(note);
  button.title = note.word;
  return button;
}

/** @param {ZooNotebookNote} note */
function zooNotebookActions(note) {
  const actions = zooNotebookElement('div', '', 'zd-notebook-actions');
  actions.append(
    zooNotebookJumpButton(note),
    zooNotebookButton('Remove', () => zooNotebookRemove(note))
  );
  return actions;
}

/** @param {ZooNotebookNote[]} notes @param {HTMLElement} content */
function zooNotebookFolio(notes, content) {
  const list = zooNotebookElement('ol', '', 'zd-notebook-folio');
  notes.forEach((note, i) => {
    const item = zooNotebookElement('li', '');
    const number = zooNotebookElement('span', String(i + 1).padStart(2, '0'), 'zd-notebook-number');
    const letters = zooNotebookElement('div', '');
    letters.append(zooNotebookElement('strong', note.word), zooNotebookElement('p', note.meaning));
    item.append(number, letters, zooNotebookActions(note));
    list.append(item);
  });
  content.append(list);
}

/** @param {ZooNotebookNote[]} notes @param {HTMLElement} content */
function zooNotebookRegister(notes, content) {
  const input = document.createElement('input');
  input.type = 'search';
  input.placeholder = 'Find a saved spelling';
  input.setAttribute('aria-label', 'Find saved spelling');
  input.value = zooNotebookQuery;
  const results = zooNotebookElement('div', '', 'zd-notebook-register');
  function zooFillNotebookRegister() {
    // NFC retains Vietnamese tone and vowel distinctions without treating decomposed text differently.
    const query = zooNotebookQuery.trim().normalize('NFC').toLocaleLowerCase('vi');
    const groups = new Map();
    notes.forEach((note) => {
      const spelling = note.word.normalize('NFC').toLocaleLowerCase('vi');
      if (!spelling.includes(query)) return;
      const list = groups.get(spelling) || [];
      list.push(note);
      groups.set(spelling, list);
    });
    results.replaceChildren();
    Array.from(groups.keys())
      .sort((a, b) => a.localeCompare(b, 'vi'))
      .forEach((key) => {
        /** @type {ZooNotebookNote[]} */
        const group = groups.get(key);
        const heading = zooNotebookElement('h4', group[0].word);
        const count = zooNotebookElement(
          'span',
          group.length + (group.length === 1 ? ' saved place' : ' saved places')
        );
        heading.append(count);
        const section = document.createElement('section');
        section.append(heading);
        group.forEach((note) => {
          const row = zooNotebookElement('div', '', 'zd-notebook-register-row');
          row.append(zooNotebookElement('p', note.meaning), zooNotebookActions(note));
          section.append(row);
        });
        results.append(section);
      });
    if (!groups.size) results.append(zooNotebookElement('p', 'No saved spelling matches.'));
  }
  input.addEventListener('input', () => {
    zooNotebookQuery = input.value;
    zooFillNotebookRegister();
  });
  zooFillNotebookRegister();
  content.append(input, results);
}

/** @param {ZooNotebookNote[]} notes @param {HTMLElement} content */
function zooNotebookRecall(notes, content) {
  const note = notes[zooNotebookCursor];
  const card = zooNotebookElement('div', '', 'zd-notebook-recall');
  card.append(
    zooNotebookElement('small', zooNotebookCursor + 1 + ' / ' + notes.length + ' · Recall before revealing'),
    zooNotebookElement('strong', note.word)
  );
  const answer = zooNotebookElement('p', zooNotebookRevealed ? note.meaning : 'Meaning hidden');
  answer.setAttribute('aria-live', 'polite');
  const reveal = zooNotebookButton(zooNotebookRevealed ? 'Hide meaning' : 'Reveal meaning', () => {
    zooNotebookRevealed = !zooNotebookRevealed;
    answer.textContent = zooNotebookRevealed ? note.meaning : 'Meaning hidden';
    reveal.textContent = zooNotebookRevealed ? 'Hide meaning' : 'Reveal meaning';
    reveal.setAttribute('aria-expanded', String(zooNotebookRevealed));
  });
  reveal.setAttribute('aria-expanded', String(zooNotebookRevealed));
  card.append(answer, reveal);
  /** @param {number} delta */
  function step(delta) {
    zooNotebookCursor += delta;
    zooNotebookRevealed = false;
    zooRenderNotebook();
    const focus = zooNotebookRoot?.querySelector('.zd-notebook-recall > button');
    if (focus instanceof HTMLElement) focus.focus({ preventScroll: true });
  }
  const previous = zooNotebookButton('Previous', () => step(-1));
  const next = zooNotebookButton('Next', () => step(1));
  previous.disabled = zooNotebookCursor === 0;
  next.disabled = zooNotebookCursor === notes.length - 1;
  const controls = zooNotebookElement('div', '', 'zd-notebook-actions');
  controls.append(previous, next);
  // Do not reveal a meaning from a detached source by silently finding an identical spelling.
  content.append(card, controls, zooNotebookActions(note));
}

function zooRenderNotebook() {
  if (!zooNotebookMode || !zooNotebookNotes.length) {
    zooNotebookRoot?.remove();
    zooNotebookRoot = null;
    zooNotebookOpen = false;
    return;
  }
  if (!zooNotebookRoot) {
    const root = document.createElement('aside');
    root.id = 'zoopdog-userscript-notebook';
    root.setAttribute('aria-label', 'Page notebook');
    root.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !zooNotebookOpen) return;
      event.stopPropagation();
      event.preventDefault();
      zooNotebookOpen = false;
      zooRenderNotebook();
      root.querySelector('button')?.focus({ preventScroll: true });
    });
    zooNotebookRoot = root;
  }
  const root = zooNotebookRoot;
  root.dataset.mode = zooNotebookMode;
  const restoreSearch = root.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement;
  root.replaceChildren();
  const title =
    zooNotebookMode === 'folio' ? 'Page folio' : zooNotebookMode === 'register' ? 'Word register' : 'Recall deck';
  const open = zooNotebookButton(zooNotebookOpen ? 'Close' : title + ' · ' + zooNotebookNotes.length, () => {
    zooNotebookOpen = !zooNotebookOpen;
    zooRenderNotebook();
    root.querySelector('button')?.focus({ preventScroll: true });
  });
  open.setAttribute('aria-expanded', String(zooNotebookOpen));
  root.toggleAttribute('data-open', zooNotebookOpen);
  if (zooNotebookOpen) {
    const header = zooNotebookElement('header', '', 'zd-notebook-header');
    const headings = document.createElement('div');
    headings.append(zooNotebookElement('small', 'THIS PAGE ONLY'), zooNotebookElement('h3', title));
    header.append(headings, open);
    const status = zooNotebookElement(
      'p',
      zooNotebookNotes.length +
        ' saved lookups · ' +
        (zooNotebookLimit ? 'Full; remove one to save more.' : 'Tap words to collect.')
    );
    status.dataset.notebookStatus = '';
    status.setAttribute('role', 'status');
    const content = zooNotebookElement('div', '', 'zd-notebook-content');
    const notes = zooNotebookNotes.slice().sort(zooNotebookOrder);
    if (zooNotebookMode === 'folio') zooNotebookFolio(notes, content);
    else if (zooNotebookMode === 'register') zooNotebookRegister(notes, content);
    else zooNotebookRecall(zooNotebookNotes, content);
    root.append(header, status, content);
  } else root.append(open);
  if (!root.isConnected) document.documentElement.append(root);
  if (restoreSearch) root.querySelector('input')?.focus({ preventScroll: true });
}

/** @param {{node: Text, start: number, end: number}[]} spans @param {string} meaning */
function zooKeepNotebookNote(spans, meaning) {
  if (
    !zooNotebookMode ||
    !meaning ||
    !spans.length ||
    spans.some(
      ({ node }) =>
        !node.parentElement || node.getRootNode() !== document || node.parentElement.closest(ZOO_NOTEBOOK_UNSAFE)
    )
  )
    return;
  const anchors = spans.map(({ node, start, end }) => ({
    node,
    start,
    end,
    original: node.data,
    parent: /** @type {Element} */ (node.parentElement),
  }));
  const same = zooNotebookNotes.find(
    (note) =>
      note.spans.length === anchors.length &&
      note.spans.every((old, i) => {
        const next = anchors[i];
        return (
          old.node === next.node && old.start === next.start && old.end === next.end && old.original === next.original
        );
      })
  );
  if (same) {
    if (same.meaning !== meaning) {
      same.meaning = meaning;
      zooNotebookRevealed = false;
      zooRenderNotebook();
    }
    return;
  }
  if (zooNotebookNotes.length >= ZOO_NOTEBOOK_MAX) {
    zooNotebookLimit = true;
    zooRenderNotebook();
    return;
  }
  const word = anchors.map(({ node, start, end }) => node.data.slice(start, end).trim()).join(' ');
  if (!word || word.length > 160) return;
  zooNotebookNotes.push({ word, meaning, spans: anchors });
  zooNotebookRevealed = false;
  zooRenderNotebook();
}

/** @param {string} mode */
function zooSetNotebookMode(mode) {
  if (zooIsNotebook(mode)) {
    zooNotebookMode = mode;
    zooNotebookCursor = 0;
    zooNotebookRevealed = false;
    zooRenderNotebook();
  } else if (zooNotebookMode) {
    zooNotebookMode = '';
    zooNotebookNotes = [];
    zooNotebookQuery = '';
    zooNotebookCursor = 0;
    zooNotebookRevealed = false;
    zooNotebookLimit = false;
    zooNotebookHighlights()?.delete('zoopdog-notebook-jump');
    zooRenderNotebook();
  }
}
