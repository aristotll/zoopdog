// Names the popup userscript fragments in the JSDoc type check (tsconfig.json) read but do not
// declare. scripts/build-popupdict-userscript.js inlines every fragment (and, in the -local build,
// the local-*.js ones) into popupdict.runtime.js's one IIFE, so these are that scope's names,
// declared by files the check does not cover yet; drop a line once the file that declares it joins
// tsconfig.json.

declare var ZOO_SETTINGS: {cjkDefinitionLineLength: number, oldWordResetMs: number}; // popupdict.runtime.js
declare function zooRenderNomReviewAction(vn: string): string; // popup-nom-review.js

/** What GET /v1/zoopdog/lookup answers when the reader server knows the selection. */
interface ZooServerLookupResult { key: string; wordCount: number; results: unknown[] }

/** The -local build's one seam into the core runtime (popupdict-local.runtime.js assigns it). */
interface ZooLocalSeam {
  renderActions(vn: string): string;
  lookup(context: unknown, done: (found: ZooServerLookupResult | null) => void): void;
  probe(): void;
  wireSelectionBar(): void;
  openNomModal(vi: string): void;
  openNomOrderModal(vi: string): void;
}

declare var zooLocal: ZooLocalSeam | null; // popupdict.runtime.js, null outside the -local build
declare function zooRenderLocalActions(vn: string): string; // local-modal.js
declare function zooWireSelectionBar(): void; // local-selection-bar.js
declare function zooOnLocalHealthChange(health: ZooLocalHealth): void; // local-selection-bar.js
declare function zooOpenNomModal(vi: string): void; // local-nom-form.js
declare function zooOpenNomOrderModal(vi: string): void; // local-nom-order-form.js
declare function zooStartExploredHighlight(doc?: Document, loc?: Location | null): Promise<boolean>; // local-explored-highlight.js

// Read by local-modal-build.js from fragments not type-checked yet.
/** The element ids of the three -local modals, by modal and part (local-modal.js). */
declare var ZOO_MODAL_IDS: {nom: Record<string, string>, order: Record<string, string>, blacklist: Record<string, string>};
/** What POST /v1/explored-sites/blacklist answers: the stored registrable domain and reason. */
interface ZooBlacklistAnswer { domain: string; reason: string }
declare function zooOpenModal(id: string): void; // local-modal.js
declare function zooCloseModal(id: string): void; // local-modal.js
declare function zooSetModalStatus(id: string, message: string, isError?: boolean): void; // local-modal.js
declare function zooShowToast(message: string): void; // local-modal.js
declare function zooBindModalDismiss(): void; // local-modal.js
declare function zooMakeModalDraggable(modalId: string): void; // local-modal.js
declare function zooMakeModalResizable(modalId: string): void; // local-modal.js
declare function zooWireNomForm(): void; // local-nom-form.js
declare function zooWireNomOrderForm(): void; // local-nom-order-form.js

// The reader server's answers that local-requests.js reads.
/** GET /v1/nom/form: what the Chữ Nôm modal shows for a term. */
interface ZooNomForm {
  candidates: string[]; next_order?: string; is_update?: boolean; title?: string; existing_info?: string;
  /** the entry's stored notes as one text (an update starts from it) */
  notes_text?: string;
  /** set by the client when every retry failed and the last good answer for the term is shown */
  stale?: boolean;
}
/** One "Refresh all" row: the engines that gave `text`, or a failing channel with its buttons. */
/** A server-made button: a GET; `choose` adds a pick list (its value goes in `param`), `disabled` is the reason it is off. */
interface ZooNotesAction {
  label: string; path: string; params?: Record<string, string | number>; disabled?: string; title?: string;
  choose?: {
    param: string; prompt: string; item_title?: string; open?: boolean;
    multi?: {param: string, all_label?: string, buttons?: {label: string, title?: string, params?: Record<string, string>}[]};
  };
}
/** What a row is called in the pick lists of the other rows, and the value a tick sends. */
interface ZooNotesPick { value: string; label: string }
/** Puts a joined text in Notes; `note` is it behind the user's own notes, `own()` those notes. */
interface ZooNotesJoin { (text: string, note?: string): void; own?: () => string }
/** What a button's reply does to the list it stands in: the server's text for the Notes field, and fresh rows. */
interface ZooNotesHooks { joined?: ZooNotesJoin; redraw: (rows: ZooNotesRow[]) => void }
interface ZooNotesRow {
  engines: string[]; label?: string; text?: string; message?: string; pending?: boolean;
  skipped?: boolean; unsupported?: boolean; outlier?: boolean; votes?: number;
  actions?: ZooNotesAction[]; pick?: ZooNotesPick;
  /** The wordings of a row grouped by meaning (book-translator notes_senses.py), each with its own label and buttons. */
  variants?: ZooNotesRow[]; variants_label?: string;
}
/** A cumulative "Refresh all" reply: every row over all channels so far. */
interface ZooNotesReply { rows?: ZooNotesRow[]; joined?: {text: string, note?: string} }
/** How the box showing a "Refresh all" cancels it (local-form-helpers.js). */
interface ZooNotesControl { cancelled: boolean; abort: (() => void) | null; stop: (() => void) | null }
