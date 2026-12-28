// The Workspace's one page-wide namespace (docs/2026-12-19-free-layout-shell-plan.md), for the JSDoc
// type check (tsconfig.json). ws-layout.js, ws-widgets.js and ws-tiles.js are CommonJS modules under
// Node (their `module.exports` is guarded by `typeof module`) and add themselves to `zdWorkspace` in
// the browser; ws-board.js and ws-shell.js are plain scripts that read it.
declare var zdWorkspace: {
  layout: typeof import('./ws-layout');
  edit: typeof import('./ws-edit');
  drag: {dropTarget: (rects: {left: number, top: number, right: number, bottom: number}[], point: {x: number, y: number}, skip: number) => number, SLOP: number};
  lookup: {wordAt: (text: string, offset: number, isWordChar: (ch: string) => boolean) => {word: string, context: string, begin: number} | null};
  palette: {filter: (commands: {id: string, label: string, hint: string, run: () => void}[], query: string) => {id: string, label: string, hint: string, run: () => void}[],
    fold: (text: string) => string, MAX: number};
  names: {refreshMenu: (board: any) => void};
  // ws-dict-tile.js is the last file of the `dictionary` script group, after ws-dictionary.js.
  dictTile: typeof import('./ws-dict-tile');
  widgets: typeof import('./ws-widgets');
  tiles: typeof import('./ws-tiles');
  data: typeof import('./ws-data');
  // ws-dictionary.js is the last file of the `dictionary` script group: present once a Dictionary tile loaded it.
  dictionary: typeof import('./ws-dictionary');
  // ws-tones.js is the last file of the `pron` script group: present once a pronunciation tile loaded it.
  tones: typeof import('./ws-tones');
  // ws-skin.js: the Tile style menu's ids (2026-12-23).
  tileStyle?: {KEY: string, STYLES: ReadonlyArray<{id: string, label: string}>, normalize: (value: unknown) => string};
  start?: (win: Window, options?: {loadScript?: (src: string) => Promise<void>, storage?: Storage | null,
    loadText?: (url: string) => Promise<string>, dictionary?: Record<string, unknown>}) => unknown;
  current?: unknown;
};

// The Classic demo page's dictionary parts that the `dictionary` script group loads before
// ws-dictionary.js (popupdict.pug's scripts); declared here as zd-page-globals.d.ts does for the pages.
// (`Highlighter` is a global class of the type check already, from a userscript fragment; ws-dictionary.js
// treats it as untyped.)
declare var zdDictionaryRuntime: typeof import('../../zd-extension/js/zd-dictionary-runtime');
declare var getWordAndContext: typeof import('../../zd-extension/js/zd-words').getWordAndContext;
type ZdLookupStart = import('../../zd-extension/js/zd-words').ZdLookupStart;
declare var zdDashFallback: typeof import('../../zd-extension/js/zd-words').zdDashFallback;
declare var zdIsWordAt: typeof import('../../zd-extension/js/zd-words').zdIsWordAt;
declare var zdWordBounds: typeof import('../../zd-extension/js/zd-words').zdWordBounds;
declare var zdDashPart: typeof import('../../zd-extension/js/zd-words').zdDashPart;
declare var generateCandidates: typeof import('../../zd-extension/js/zd-words').generateCandidates;
declare var zdMostWords: typeof import('../../zd-extension/js/zd-words').zdMostWords;
declare var mouseInRects: typeof import('../../zd-extension/js/zd-words').mouseInRects;
declare var zdIsWordChar: typeof import('../../zd-extension/js/zd-words').zdIsWordChar;
