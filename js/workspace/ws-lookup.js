'use strict';

// Keyboard lookup (docs/2026-12-19-free-layout-shell-plan.md, Phase 3): look up the word at the caret in
// a Text tile (Ctrl+Enter, ⌘+Enter on a Mac, or the tile's "Look up" button), or the word a selection
// starts in on the board (the Find palette's "Look up the word at the caret"). The word and the words
// after it are read as the pointer lookup reads them (zd-words.js), and the entries show in a Dictionary
// tile: an open one on screen first; a collapsed one opens, a hidden tab is shown. Pointing and tapping
// stay as they were. The result is said in the live region. A plain script after ws-board.js; the
// dictionary's parts are present once a Dictionary tile has loaded them.

/**
 * The word at `offset` in `text` and the clause from its start (letters and spaces, as getWordAndContext
 * reads a page): the word the caret is in, or the one it just left. Null when the caret is on no word.
 * @param {string} text @param {number} offset @param {(ch: string) => boolean} isWordChar
 * @returns {{word: string, context: string, begin: number} | null}
 */
function zdWsWordAt(text, offset, isWordChar) {
  let at = Math.min(Math.max(0, Math.round(offset)), text.length);
  if (!(at < text.length && isWordChar(text[at])) && at > 0 && isWordChar(text[at - 1])) at -= 1;
  if (at >= text.length || !isWordChar(text[at])) return null;
  let begin = at;
  while (begin > 0 && isWordChar(text[begin - 1])) begin -= 1;
  let end = at;
  while (end < text.length && isWordChar(text[end])) end += 1;
  let contextEnd = end;
  while (contextEnd < text.length && (isWordChar(text[contextEnd]) || /\s/.test(text[contextEnd]))) contextEnd += 1;
  return {
    word: text.slice(begin, end).normalize('NFC'),
    context: text.slice(begin, contextEnd).trim().normalize('NFC'),
    begin,
  };
}

/**
 * Where a keyboard lookup reads: the given Text tile field (its caret or selection start), else a
 * selection inside the board's pointable text (a Dictionary tile's copy of the text, a Homophones list),
 * else the Text tile field last used.
 * @param {ZdWsBoard} board @param {HTMLTextAreaElement | null} field
 * @returns {{text: string, offset: number} | null}
 */
function zdWsLookupSource(board, field) {
  if (field) return { text: field.value, offset: field.selectionStart || 0 };
  const selection = typeof board.win.getSelection === 'function' ? board.win.getSelection() : null;
  const node = selection && selection.rangeCount ? selection.getRangeAt(0).startContainer : null;
  const element = node && node.nodeType === 3 ? node.parentElement : null;
  if (node && element && element.closest('[data-zd-ws-point]') && board.el.board.contains(element)) {
    return {
      text: /** @type {Text} */ (node).data,
      offset: /** @type {Selection} */ (selection).getRangeAt(0).startOffset,
    };
  }
  const last = /** @type {HTMLTextAreaElement | null} */ (
    board.lastField && board.lastField.isConnected ? board.lastField : null
  );
  return last ? { text: last.value, offset: last.selectionStart || 0 } : null;
}

/** Makes a Dictionary pane visible when none is (expands its tile, shows its tab). @param {ZdWsBoard} board */
function zdWsRevealDictionary(board) {
  const api = zdWorkspace.layout;
  const tiles = zdWsLayoutNow(board).tiles;
  const holders = tiles.filter((tile) =>
    api.panes(tile).some((pane) => ['dictionary', 'glyph-galaxy'].includes(pane.widget))
  );
  if (
    !holders.length ||
    holders.some((tile) => !tile.collapsed && ['dictionary', 'glyph-galaxy'].includes(api.activePane(tile).widget))
  )
    return;
  const tile = holders[0];
  let layout = api.setCollapsed(zdWsLayoutNow(board), tile.id, false);
  layout = zdWorkspace.edit.setActiveTab(
    layout,
    tile.id,
    api.panes(tile).findIndex((pane) => ['dictionary', 'glyph-galaxy'].includes(pane.widget))
  );
  zdWsCommit(board, layout, '');
}

/**
 * Looks up the word at the caret (of `field`, or as zdWsLookupSource finds it) and says what was found.
 * @param {ZdWsBoard} board @param {HTMLTextAreaElement | null} field
 */
async function zdWsKeyLookup(board, field) {
  const scope = /** @type {any} */ (board.win);
  const isWordChar = typeof scope.zdIsWordChar === 'function' ? scope.zdIsWordChar : null;
  if (!zdWsHasDictionary(board)) {
    zdWsAnnounce(board, 'Add a Dictionary tile to look words up.');
    return null;
  }
  const source = zdWsLookupSource(board, field);
  const origin = source && isWordChar ? zdWsWordAt(source.text, source.offset, isWordChar) : null;
  if (!origin || !board.dictionary) {
    zdWsAnnounce(
      board,
      board.dictionary ? 'Put the caret on a Vietnamese word to look it up.' : 'The dictionary is still loading.'
    );
    return null;
  }
  zdWsRevealDictionary(board);
  const result = await board.dictionary.lookUp(origin);
  /** @type {Record<string, string>} */
  const messages = {
    found: `${result.headword}: ${result.count} entr${result.count === 1 ? 'y' : 'ies'} in the Dictionary tile.`,
    none: `No entries for “${origin.word}”.`,
    unavailable: 'The dictionary is unavailable.',
    closed: 'Open a Dictionary tile to see the entries.',
  };
  if (messages[result.status]) zdWsAnnounce(board, messages[result.status]);
  if (result.section && typeof result.section.scrollIntoView === 'function')
    result.section.scrollIntoView({ block: 'nearest' });
  return result;
}

/** True when a tile of the current layout holds a Dictionary pane. @param {ZdWsBoard} board */
function zdWsHasDictionary(board) {
  return zdWsLayoutNow(board).tiles.some((tile) =>
    zdWorkspace.layout.panes(tile).some((pane) => ['dictionary', 'glyph-galaxy'].includes(pane.widget))
  );
}

const zdWsLookup = { wordAt: zdWsWordAt };

if (typeof globalThis !== 'undefined') {
  const scope = /** @type {any} */ (globalThis);
  scope.zdWorkspace = Object.assign(scope.zdWorkspace || {}, { lookup: zdWsLookup });
}
