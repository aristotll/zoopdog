// Names the classic <script>s of the website's pages and of the extension's popup frame
// (zd-extension/frame.pug) share through the page's global scope, for the JSDoc type check
// (tsconfig.json). Each is declared by an earlier <script> tag of the page; eslint.config.js lists
// the same names per file. The files that declare these are CommonJS modules under Node (their
// `module.exports` is guarded by `typeof module`), so TypeScript does not see their top-level names
// as globals by itself. The names declared by plain scripts in the type check
// (zd-pron-functions.js, zd-pron-drawtones.js) need no line here.

type ZdPronData = import('./zd-pron-data').PronData;

// zd-pron-data.js
declare var dialects: ZdPronData['dialects'];
declare var vowelTable: ZdPronData['vowelTable'];
declare var toneTable: ZdPronData['toneTable'];
declare var toneCodes: ZdPronData['toneCodes'];
declare var tones: ZdPronData['tones'];
declare var rimesToIPA: ZdPronData['rimesToIPA'];
declare var initialsToIPA: ZdPronData['initialsToIPA'];
declare var numbers: ZdPronData['numbers'];
declare var TENS_WORD: ZdPronData['TENS_WORD'];
declare var zoopdogSymbols: ZdPronData['zoopdogSymbols'];
declare var wordUnitsRegex: ZdPronData['wordUnitsRegex'];

// realwords.js, on the pages that look up homophones only.
declare var allPossibleRealWords: readonly string[] | undefined;

// zd-pron-core.js
declare var ZDPronCore: ReturnType<typeof import('./zd-pron-core').createPronunciationCore>;

// zd-browser-runtime.js
declare var zdBrowserRuntime: typeof import('./zd-browser-runtime');

// chroma.js (js/lib/chroma.min.js), as zd-pron-drawtones.js uses it.
interface ZdChromaColor { rgb(): [number, number, number] }
declare var chroma: ((color: string) => ZdChromaColor) & {
  scale(colors: string[]): {mode(mode: string): {colors(count: number): string[]}}
};

// zd-words.js, on the popup dictionary page (popupdict.pug); the popup userscript inlines it too.
declare var zdWordSpans: typeof import('./zd-words').zdWordSpans;

// zd-popup-protocol.js, in the popup frame and on the popup dictionary page.
declare var zdPopupProtocol: typeof import('./zd-popup-protocol');
// zd-look.js (the frame applies the page's look, docs/look.md)
declare var zdLook: typeof import('./zd-look');
// zd-pron-format.js, on the pages that show homophones.
declare var zdFormatHomophonesLike: typeof import('./zd-pron-format').zdFormatHomophonesLike;

// zd-frame-senses.js, in the popup frame (frame.pug).
declare var zdGroupFrameSenses: typeof import('./zd-frame-senses').zdGroupFrameSenses;

// handlebars.js (zd-extension/js/lib/handlebars.min.js), as frame.js uses it.
declare var Handlebars: {compile(source: string): (context: object) => string};
