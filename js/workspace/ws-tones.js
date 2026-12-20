'use strict';

// The Workspace's Tones tile (docs/2026-12-20-style-ideas-research.md, D2, "Tone atlas"): the six tones
// in each dialect as small multiples on one staff, read from the engine's `tones` table (zd-pron-data.js)
// and drawn by the drawTone every reading uses (zd-pron-drawtones.js), in the board's tone style. Tones
// that share one contour in a dialect (hỏi and ngã in Quảng Nam and Sài Gòn) are outlined together. The
// last file of the `pron` script group (ws-widgets.js), so the engine's names exist when a tile mounts.

/** The six tones in the order learners meet them, by the engine's tone keys, with a syllable that shows the mark. */
const ZD_WS_TONE_ORDER = Object.freeze([
  { mark: '‾', name: 'ngang', example: 'ma' },
  { mark: '\\', name: 'huyền', example: 'mà' },
  { mark: '/', name: 'sắc', example: 'má' },
  { mark: '?', name: 'hỏi', example: 'mả' },
  { mark: '~', name: 'ngã', example: 'mã' },
  { mark: '.', name: 'nặng', example: 'mạ' },
]);

/**
 * @typedef {{mark: string, name: string, example: string, contour: string, letters: string,
 *   same: string[], merge: 'start' | 'middle' | 'end' | null}} ZdWsToneCell
 * @typedef {{dialect: {id: string, label: string}, cells: ZdWsToneCell[]}} ZdWsToneRow
 */

/**
 * The atlas: per dialect, its six contours, the tones that share each one, and where a cell stands in a
 * run of neighbours with the same contour (the outline is drawn around a run).
 * @param {Record<string, Record<string, string>>} table the engine's `tones` @param {readonly {id: string, label: string}[]} dialects
 * @returns {ZdWsToneRow[]}
 */
function zdWsToneRows(table, dialects) {
  return dialects.map((dialect) => {
    const contours = ZD_WS_TONE_ORDER.map((tone) => String((table[tone.mark] || {})[dialect.id] || ''));
    const cells = ZD_WS_TONE_ORDER.map((tone, index) => {
      const contour = contours[index];
      const before = index > 0 && contours[index - 1] === contour;
      const after = index < contours.length - 1 && contours[index + 1] === contour;
      /** @type {ZdWsToneCell['merge']} */
      const merge = before && after ? 'middle' : before ? 'end' : after ? 'start' : null;
      return {
        ...tone,
        contour,
        // As the IPA line writes a tone (zd-pron-core.js): without the engine's glottal and short marks.
        letters: contour.replace(/[ʔ_]/g, '').normalize(),
        same: ZD_WS_TONE_ORDER.filter((other, at) => at !== index && contours[at] === contour).map(
          (other) => other.name
        ),
        merge,
      };
    });
    return { dialect, cells };
  });
}

/** @param {Document} document @param {string} tag @param {string} [className] @param {string} [text] */
function zdWsToneElement(document, tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

/** "a", "a and b", "a, b and c". @param {string[]} items */
function zdWsToneList(items) {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** The line under the table that says what the outlines mean, from the rows. @param {ZdWsToneRow[]} rows */
function zdWsToneNote(rows) {
  /** @type {Map<string, string[]>} */
  const pairs = new Map();
  for (const row of rows) {
    for (const cell of row.cells) {
      if (cell.merge !== 'start') continue;
      const run = [cell.name];
      for (const next of row.cells.slice(row.cells.indexOf(cell) + 1)) {
        if (next.merge !== 'middle' && next.merge !== 'end') break;
        run.push(next.name);
        if (next.merge === 'end') break;
      }
      const key = zdWsToneList(run);
      pairs.set(key, [...(pairs.get(key) || []), row.dialect.label]);
    }
  }
  if (!pairs.size) return 'Each dialect keeps its six tones apart.';
  const parts = Array.from(pairs, ([tonesSaid, dialects]) => `${tonesSaid} in ${zdWsToneList(dialects)}`);
  return `Outlined tones share one contour, so they sound alike: ${zdWsToneList(parts)}.`;
}

/**
 * The atlas markup: a table with a column per tone and a row per dialect; each cell a `.zoopdog-word`
 * with the contour as its `tone` (drawn later, over it) and the tone letters under it as text.
 * @param {Document} document @param {ZdWsToneRow[]} rows
 */
function zdWsToneTable(document, rows) {
  const wrapper = zdWsToneElement(document, 'div', 'zd-ws-tones');
  wrapper.lang = 'vi';
  const table = zdWsToneElement(document, 'table', 'zd-ws-tones-table');
  const caption = zdWsToneElement(
    document,
    'caption',
    'zd-ws-visually-hidden',
    'The six tones in each dialect, as pitch contours on five levels'
  );
  caption.lang = 'en';
  const head = zdWsToneElement(document, 'thead');
  const headRow = zdWsToneElement(document, 'tr');
  const corner = zdWsToneElement(document, 'td', 'zd-ws-tones-corner');
  headRow.appendChild(corner);
  for (const tone of ZD_WS_TONE_ORDER) {
    const th = zdWsToneElement(document, 'th', 'zd-ws-tones-tone');
    th.setAttribute('scope', 'col');
    th.append(
      zdWsToneElement(document, 'span', 'zd-ws-tones-name', tone.name),
      zdWsToneElement(document, 'span', 'zd-ws-tones-example', tone.example)
    );
    headRow.appendChild(th);
  }
  head.appendChild(headRow);
  const body = zdWsToneElement(document, 'tbody');
  for (const row of rows) {
    const tr = zdWsToneElement(document, 'tr');
    tr.dataset.dialect = row.dialect.id;
    const th = zdWsToneElement(document, 'th', 'zd-ws-tones-dialect');
    th.setAttribute('scope', 'row');
    th.appendChild(zdWsToneElement(document, 'span', 'zd-ws-tones-dialect-name', row.dialect.label));
    tr.appendChild(th);
    for (const cell of row.cells) {
      const td = zdWsToneElement(document, 'td', 'zd-ws-tones-cell');
      if (cell.merge) td.dataset.merge = cell.merge;
      const word = zdWsToneElement(document, 'span', 'zoopdog-word');
      word.setAttribute('tone', cell.contour);
      word.setAttribute('aria-hidden', 'true');
      const letters = zdWsToneElement(document, 'span', 'zd-ws-tones-letters', cell.letters);
      td.append(word, letters);
      if (cell.same.length) {
        const same = zdWsToneElement(
          document,
          'span',
          'zd-ws-visually-hidden',
          `, the same contour as ${zdWsToneList(cell.same)}`
        );
        same.lang = 'en';
        td.appendChild(same);
      }
      tr.appendChild(td);
    }
    body.appendChild(tr);
  }
  table.append(caption, head, body);
  const scroller = zdWsToneElement(document, 'div', 'zd-ws-tones-scroll');
  scroller.appendChild(table);
  const note = zdWsToneElement(document, 'p', 'zd-ws-tones-note', zdWsToneNote(rows));
  note.lang = 'en';
  wrapper.append(scroller, note);
  return wrapper;
}

/**
 * Draws the contours of the atlas cells under `root` that are shown and not yet drawn at their size (a
 * hidden tab is skipped until it shows; a resize redraws), with one style read for all of them.
 * @param {ParentNode} root
 */
function zdWsDrawTones(root) {
  if (typeof drawTone !== 'function' || typeof zdToneStyle !== 'function') return 0;
  const words = /** @type {HTMLElement[]} */ (Array.from(root.querySelectorAll('.zd-ws-tones .zoopdog-word[tone]')));
  const due = words.filter(
    (word) => word.offsetWidth > 0 && word.dataset.zdWsDrawn !== `${word.offsetWidth}x${word.offsetHeight}`
  );
  if (!due.length) return 0;
  const style = zdToneStyle(due[0]);
  for (const word of due) {
    drawTone(word, String(word.getAttribute('tone')), style);
    word.dataset.zdWsDrawn = `${word.offsetWidth}x${word.offsetHeight}`;
  }
  return due.length;
}

/** The Tones widget: the atlas, drawn with the board's other contours and again on a resize. @type {import('./ws-widgets').ZdWsWidget['mount']} */
function zdWsMountTones(element, context) {
  const document = context.document;
  const win = /** @type {Window & typeof globalThis} */ (document.defaultView);
  if (typeof tones === 'undefined') {
    const hint = zdWsToneElement(document, 'p', 'zd-ws-hint', 'The pronunciation engine is not loaded.');
    element.appendChild(hint);
    return {
      update() {},
      unmount() {
        hint.remove();
      },
    };
  }
  const atlas = zdWsToneTable(document, zdWsToneRows(tones, zdWorkspace.widgets.DIALECTS));
  element.appendChild(atlas);
  let pending = false;
  const onResize = () => {
    if (pending) return;
    pending = true;
    win.requestAnimationFrame(() => {
      pending = false;
      if (atlas.isConnected) zdWsDrawTones(atlas);
    });
  };
  win.addEventListener('resize', onResize);
  context.requestDraw();
  return {
    // The atlas reads no text and has no settings.
    update() {},
    unmount() {
      win.removeEventListener('resize', onResize);
      atlas.remove();
    },
  };
}

const zdWsTones = {
  ORDER: ZD_WS_TONE_ORDER,
  rows: zdWsToneRows,
  note: zdWsToneNote,
  table: zdWsToneTable,
  draw: zdWsDrawTones,
  mount: zdWsMountTones,
};

if (typeof globalThis !== 'undefined') {
  const scope = /** @type {any} */ (globalThis);
  scope.zdWorkspace = Object.assign(scope.zdWorkspace || {}, { tones: zdWsTones });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = zdWsTones;
}
