// Names the cjk-ruby-*.js fragments read but do not declare, for the JSDoc type check (tsconfig.json).
// The first group is declared by cjk-ruby.runtime.js, inside whose IIFE the fragments are inlined; keep
// it in step with the "Relies on" header of each fragment. The rest come from the to-jyutping library
// (@require); userscript-globals.d.ts has the userscript manager's and Trusted Types' names.

declare var doc: Document;
declare var KANA: RegExp;
declare var SEPARATOR: string;
declare var CHUNK_SIZES: Record<CjkLabelKind, number>;
declare var REQUEST_TIMEOUT_MS: number;
declare var BUILT_AS_LOCAL: boolean;
declare var ENDPOINT_COOLDOWN_MS: number;
declare var RETRY_DELAYS_MS: number[];
declare var newNodes: Node[];
declare var poll: {wake(): void, start(): void, stop(): void};
declare function scheduleVerify(): void;

/** english: a katakana word's English; reading: a kanji word's katakana reading; jyutping. */
type CjkLabelKind = 'english' | 'reading' | 'jyutping';

declare var ToJyutping: CjkJyutpingLibrary;

interface CjkTrustedTypePolicy {
  createScriptURL(url: string): string;
  createScript(code: string): string;
}

/** A Google endpoint: the URL for a batch of phrases, and one label per phrase from its JSON (or a throw). */
interface CjkEndpoint {
  id: string;
  url(phrases: string[]): string;
  parse(phrases: string[], resp: any): string[];
}

/** Where a label goes: an <rt> (the ruby renderer) or an overlay record's sink. */
type CjkLabelSink = (HTMLElement & {setLabel?: undefined}) | {setLabel(text: string): void};
/** A phrase waiting for its label, and every place that shows it. */
interface CjkQueueEntry {
  kind: CjkLabelKind;
  phrase: string;
  rts: Set<CjkLabelSink>;
}
/** Back-off of a phrase whose request failed; `soft` when it failed while hidden or offline. */
interface CjkRetryState {
  attempts: number;
  notBefore: number;
  soft?: boolean;
}

/** The Jyutping converter: each character of `text` with its Jyutping, or null where it has none. */
type CjkConvert = (text: string) => Promise<Array<[string, string | null]>>;
/** to-jyutping's API, as the library is found (the @require'd global, or a module it defines). */
interface CjkJyutpingLibrary {
  getJyutpingList(text: string): Array<[string, string | null]>;
}
declare function importScripts(...urls: string[]): void;
declare var __ZOOPDOG_JA_LOANWORDS__: string; // filled by the builder: the JSON text of the built-in katakana English
