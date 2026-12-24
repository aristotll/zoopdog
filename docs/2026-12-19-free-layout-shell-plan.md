# Plan: a Workspace shell beside Classic (2026-12-19)

Status: **Phase 1 built** (2026-12-19; `dce2d97`, `5e98fc2`, `4ae0685`, `d8b0785`). **Phase 2 built**
(2026-12-19; `ab02c4d`, `bcfef68`). **Phase 3 built** (2026-12-19; `a6aa36d`, `092916a`, `6be93ee`, `f9e0535`,
`a359c29`; the Classic popup headword fix `ec44090`). Phase 4 is a plan (owner's call).
How to use it: [User guide](#user-guide-phases-1-and-2) and [Phase 3 additions](#user-guide-phase-3) below;
what differs from this plan: [Changed during build](#changed-during-build), [Decided during build (Phase
2)](#decided-during-build-phase-2) and [Decided during build (Phase 3)](#decided-during-build-phase-3).

Owner's answers (2026-12-19, "Build phase 1"): 1. direction C, the recommendation below; 2. generators
first (Phase 1 as written); 3. phones supported from Phase 1; 4. a "Workspace" link in Classic's nav (the
default stays Classic); 5. layouts in this browser only plus an export file; 6. no dependency. Keeping the
last typed text was not answered, so it is not kept (this plan's default).

Owner, 2026-12-19: "our current interfaces are still in the frame of the classic(old) and never transcends it.
can we make break so that it is not limited to current layout? eg. free combine. but keep the backend code
similar and the ui should be total standout . so that we can easily switch back?? brainstorm to give me the plan
first"

Read as: a second interface with its own markup and its own look, where the tools can be combined freely; the data
files, engines and shared modules stay as they are; Classic stays exactly as it is and is one tap away.

## 1. Where we are

Every round so far changed the same five pages. The Look picker (`zd-extension/js/zd-look.js`, `docs/look.md`)
puts `data-zd-display` on `<html>` and `css/look.css` restyles the page, under a hard rule: "Do not hide, collapse,
reorder ... clip or relabel anything" (`docs/look.md`, Adding a look). The 2026-12-18 aesthetic pass refined
Classic under the same rule. So each tool is still one page, one fixed arrangement and one text: you cannot see the
Sài Gòn reading, its homophones, a dictionary entry and the notation for a vowel at once. The good news for a new
shell: zoopdog has **no server of its own**. Everything is static files plus engines that run in the browser, and
most engines are already page-independent.

| Page family | Source | How it gets its data today | Reusable unchanged? |
| --- | --- | --- | --- |
| Home | `index.pug` | Static links (release download, demo link) | Content only |
| Popup dictionary demo | `popupdict.pug`, `js/popupdict.js` | `zd-extension/js/vnedict.meta.json` then the payload it names, fetched (XHR on `file://`, `loadText`); installed into IndexedDB `zoopdog-website-dictionary` (Dexie, version 1) by `zdDictionaryRuntime.createCoordinator`; pointer → `Highlighter` + `zd-words.js` → `ResultFrame` (`showframe.js`) → sandboxed `zd-extension/frame.html` over a `MessageChannel` (`zd-popup-protocol.js`, version 1) | Modules yes (`zd-dictionary-runtime.js`, `highlighter.js`, `showframe.js`, `zd-popup-protocol.js`, `zd-words.js`). `js/popupdict.js` no: it is page glue (top-level `getElementById('textfield')`, Pace, a Safari `alert`) |
| Pronunciation generator | `pronunciation.pug`, `js/zd-pron.js` | Computed in the browser: `pronunciationGuide(text)` → `{zd, ipa}` per dialect; `drawTonesAndGradients()` lays tone canvases over `.block.on .pron .zoopdog-word` | `ZDPronCore` (`zd-pron-core.js`) yes. `js/zd-pron.js` no: page glue on `#input` and `.button[dialect]` |
| Homophone generator | `homophones.pug`, `js/zd-pron.js` | `getMultiWordHomophones(text, 10000)`, `realwords.js` lexicon, `formatHomophonesLike` | Same as above |
| Notation guide | `pronguide.pug`, `zd-pronguide.js` | Static HTML (`#legend`, four sections); examples rendered with `pronunciationGuide`; phoneme audio from `upload.wikimedia.org` on click (existing) | The markup, by a same-origin fetch of `pronguide.html` |
| Popup frame | `zd-extension/frame.pug`, `frame.js` | Messages only (`populate`, `look`, `lock`/`unlock`); Handlebars template; `zd-frame-senses.js` | Yes, as is (sandboxed) |
| Userscripts | `scripts/userscript/`, built `*.user.js` | Public: embedded data. `-local`: book-translator `:8770` (`/v1/zoopdog/lookup`, `/speak`, `/ja-loanword`, ...) | Out of scope: they draw on other sites and keep their UI |

Two facts that shape the plan:

- `zd-pron-core.js` builds `ZDPronCore` when it loads, with `allPossibleRealWords` if `realwords.js` came first
  (end of `zd-pron-core.js`). So the pronunciation group (incl. `realwords.js`, 54 KB) loads as one ordered group,
  not lazily per widget.
- `drawTonesAndGradients()` queries the whole document by class, and the tone colours are fixed hex in
  `zd-pron-drawtones.js` (`colors`). A new shell can reuse it by reusing the class names; its canvases will draw in
  the Classic teal/plum until that file reads colours from CSS (optional, Phase 4).

## 2. Directions

Effort: S = one round, M = two to three, L = four or more.

### A. Studio: the existing pages as panels

A new page splits the screen into panes; each pane is an `<iframe>` of an existing page (same origin, so the studio
can hide each page's nav and footer from outside without editing Classic).

```
+-- Studio -------------------------------- [Classic] --+
| +-- pronunciation.html ---+ +-- popupdict.html -----+ |
| | text / dialects / ...   | | sample text + popup   | |
| +-------------------------+ +-----------------------+ |
| +-- pronguide.html (scrolls) -----------------------+ |
+-------------------------------------------------------+
```

| | |
| --- | --- |
| Free combine | Pick pages per pane, split, resize. Each pane keeps its own text |
| Reuses | Everything, untouched |
| Backend | None |
| Effort | S |
| Risks | Not a standout: every pane is Classic inside. No shared text. Heavy (each pane loads its own scripts, fonts, look). Dead end for later phases |
| Phone | Poor: panes become a pager of whole pages |

### B. Tiling workspace (docking)

An IDE-like screen with no gaps: panels split horizontally or vertically, drag the dividers, stack panels as tabs,
save named layouts.

```
+ Zoopdog  [Reading] [Compare] [+]                    Classic +
| Text            || Sài Gòn reading      | Dictionary       |
| Chào bạn! ...   || ʧaw ɓaŋ ...          | bạn  friend ...  |
|                 ||----------------------+------------------|
|                 || Homophones (SG) | Hà Nội | Guide: Vowels |
+---------------------------------------------------------------+
```

| | |
| --- | --- |
| Free combine | A split tree: any panel next to any other, any size, tabs in any pane |
| Reuses | Engines and modules; new widget glue |
| Backend | None |
| Effort | L (split tree, divider drag, tab drag between panes, keyboard for all of it) |
| Risks | Most code; split trees are fiddly with keyboard and screen readers; little to show until it all works |
| Phone | Weak: a split tree has no good phone form; it would fall back to one pane with tabs |

### C. Board: a bento grid of widgets (recommended core)

A grid of tiles in your order. Each tile is one widget with its own settings (dialect, section). Add tiles from a
tray, resize them in grid steps, move them, stack two widgets as tabs in one tile. Presets give a good start.

```
+ Zoopdog Workspace   Reading · Pronunciation · Homophones · +    Arrange  Classic +
| +- Text ------------------------------+ +- Dictionary --------+                  |
| | Chào bạn! Bạn có khoẻ không?        | | bạn  friend; you    |                  |
| +-------------------------------------+ +---------------------+                  |
| +- Hà Nội ---------+ +- Sài Gòn ------+ +- Guide · Vowels ----+                  |
| | reading + tones  | | reading + IPA  | | ă  short a ...      |                  |
| +------------------+ +----------------+ +---------------------+                  |
| +- Homophones · Sài Gòn  (20 of 179, Show all) -----------------+                |
+-----------------------------------------------------------------------------------+
```

| | |
| --- | --- |
| Free combine | Any set of widgets, any order, 4 widths x 3 heights, tabs in a tile, the same widget twice with other settings (Hà Nội next to Sài Gòn) |
| Reuses | Engines and modules; one shared text for all tiles; the frame as is |
| Backend | None |
| Effort | M |
| Risks | Grid steps are less free than B or D (on purpose: simple, accessible, phone-friendly) |
| Phone | Good: one column in your order; tiles collapse; move up/down from the tile menu |

### D. Infinite canvas of cards

A zoomable board; cards anywhere; wires from a Text card to the cards it feeds, so two texts can be compared.

```
     . . . . . . . . . . . . . . . . . . . .
     .  [Text A]---->[Hà Nội]     [Guide] .
     .      \------->[Homophones]          .
     .  [Text B]---->[Sài Gòn]             .
     . . . . . . . . . . . . . . . . . . . .   (pinch / scroll to zoom)
```

| | |
| --- | --- |
| Free combine | The most: free position, size and data flow |
| Reuses | Engines and modules |
| Backend | None |
| Effort | L |
| Risks | Pan and zoom fight text selection and hover lookup; tone canvases measure their word and break under CSS zoom (`docs/look.md`: "Nothing is turned or scaled that holds a tone canvas"); hard to make keyboard and screen-reader friendly |
| Phone | Poor: pinch and pan against tap-to-look-up |

### E. Command-first focus shell

One large text line and a command palette (`⌘K` or `/`). You type, then ask for views: "Sài Gòn", "homophones",
"vowel ă". Results stack below as strips you can pin, reorder and close.

```
+---------------------------------------------------------+
|  Chào bạn! Bạn có khoẻ không?                      ⌘K   |
+---------------------------------------------------------+
|  > homophones sài gòn_                                  |
|    Homophones · Sài Gòn     Reading · Hà Nội   Guide ...|
+---------------------------------------------------------+
|  [pinned] Sài Gòn reading ...                      x    |
|  [pinned] Homophones · Sài Gòn ...                 x    |
```

| | |
| --- | --- |
| Free combine | Pinned strips in any order; one column |
| Reuses | Engines and modules |
| Backend | None |
| Effort | M |
| Risks | One column only; the palette must be learnt; mouse users find less |
| Phone | Good (one column already) |

### F. Widgets as self-contained parts (an enabler, not a UI)

Pull the page glue into parts with a small contract (`mount`, `update`, `unmount`), shared by any new shell and,
later, if wanted, by Classic.

| | |
| --- | --- |
| Free combine | None by itself; it is what B, C, D and E are built from |
| Reuses | Engines unchanged; replaces page glue only in the new shell (Classic keeps `js/zd-pron.js` and `js/popupdict.js` until the owner wants them shared) |
| Backend | None |
| Effort | M, inside whichever direction is picked |
| Risks | If Classic is moved onto the parts too early, Classic changes; so not before Phase 4 |
| Phone | n/a |

Web components (`customElements`) would work in every browser the site targets, but plain classic scripts with a
registry match the codebase (AGENTS.md: "plain JavaScript, no bundler, no transpilation, no framework") and keep
the `file://` opening that `js/popupdict.js` supports (ES modules do not load from `file://`).

## 3. Recommendation

**C (Board) as the core, built from F (widget parts), with E's command palette as the fast way to add and find
tiles (Phase 3), and B's tabs inside a tile.** Not D (touch, a11y and tone canvases), not A (not a standout, dead
end), not full B (a lot of code, weak on phones).

### How it sits beside Classic

| Item | Decision |
| --- | --- |
| Entry | New page `workspace.html` from `workspace.pug`, its own stylesheet `css/workspace.css` (from `css/workspace.styl`) and scripts under `js/workspace/`. It does **not** load `css/style.css`, `css/look.css` or the Google Fonts import that `css/style.styl` has |
| Loading | Classic scripts with `defer`, globals under one namespace `zdWorkspace` (like `zdLook`, `zdBrowserRuntime`). Script groups load once, in order, only when a widget of that group is on the board: `pron` (chroma, `zd-pron-data`, `realwords`, `zd-pron-format`, `zd-pron-core`, `zd-pron-functions`, `zd-pron-drawtones`), `dictionary` (dexie, `zd-words`, `zd-dictionary-runtime`, `zd-popup-protocol`, `highlighter`, `showframe`) |
| Shared, unchanged | The data files, `ZDPronCore`, the dictionary runtime and its IndexedDB `entries` (installed once per browser, shared with the Classic demo page), the frame and its protocol; the storage pattern of `zd-look.js` (normalise, never throw) is copied, not changed |
| Not shared | Classic page glue, `css/style.css`, the looks. The workspace has its own CSS and ignores the Look choice |
| Switch | Classic → Workspace: one nav link "Workspace" on every Classic page (the only Classic change; one agreed addition to `test/fixtures/ui-element-inventory.json`). Workspace → Classic: a "Classic" button always in the top bar (phone: the bottom bar), which opens the Classic page that matches the focused tile (Reading → `pronunciation.html`, Homophones → `homophones.html`, Dictionary → `popupdict.html`, Guide → `pronguide.html`) |
| Safe URL | Classic pages never redirect in Phases 1-3, so `index.html` always opens Classic. If the owner later makes Workspace the default (Phase 4), `index.html?classic` keeps opening Classic and clears the preference |

### The widget contract

```js
zdWorkspace.register({
  id: 'reading',                 // stored in layouts: keep stable
  title: 'Reading',
  group: 'pron',                 // script group it needs
  params: {dialect: {values: ['hanoi', 'quangnam', 'saigon'], default: 'hanoi'}},
  size: {min: {w: 1, h: 1}, default: {w: 2, h: 2}},
  mount(element, context) {      // returns {update(change), unmount()}
    // context.text()            the shared text (one debounced bus, 100 ms like js/zd-pron.js)
    // context.pron(text)        pronunciationGuide(text), computed once per text for all tiles
    // context.lookup            the dictionary service (Phase 2)
    // context.params            this tile's settings
    // context.announce(message) the board's polite live region
  }
});
```

Widgets in the first phases are the existing features only, regrouped:

| Widget | From | Settings | Phase |
| --- | --- | --- | --- |
| Text | the generators' textarea; paste cleaned with `zdBrowserRuntime.cleanPastedHtml` | none | 1 |
| Reading (notation + tone canvases) | `pronunciationGuide().zd`, `drawTonesAndGradients` (same class names) | dialect | 1 |
| Homophones | `getMultiWordHomophones`, `formatHomophonesLike`, the "Show all N" button | dialect | 1 |
| IPA | `pronunciationGuide().ipa` (today shown only above homophones) | dialect | 2 |
| Dictionary | the frame, docked in a tile; status line and Retry from the coordinator's states | none | 2 |
| Pointer lookup | hover (mouse) or tap (touch) on any Vietnamese text in Text and Homophones tiles; floating popup as on the demo page | dialect | 2 |
| Guide | `#legend` of `pronguide.html`, fetched same-origin, one section per tile | section | 2 |
| About | the footer's credits (VNEDICT, wordlist, sources): kept, as a tile or the menu | none | 1 |

Two Text tiles (compare two sentences; other tiles choose "Text A" or "Text B") is Phase 3.

The docked Dictionary tile hosts `zd-extension/frame.html` unchanged and sends the same `populate` and `look`
messages; it ignores the frame's `resize` and `drag` messages instead of changing the protocol. [ASSUMPTION, to
check in Phase 2: the frame's CSS reads well taller than the popup's 340 px `FRAME_BOUNDS.maxHeight`.]

### Saved layouts

| Item | Decision |
| --- | --- |
| Key | `localStorage["zoopdogWorkspace"]`, this browser and origin only, never sent anywhere (like `zoopdogLook`) |
| Schema | `{v: 1, current: "reading", layouts: {"reading": {tiles: [{id, widget, params, w, h, tabs?}]}}}`; tile order = array order = DOM order = visual order |
| Versioning | `normalizeWorkspace(value)` like `zdNormalizeLook`: unknown version, unknown widget, bad sizes or a throwing storage → the default preset; `migrate[v]` functions when the schema grows |
| Text | The last text in `zoopdogWorkspaceText` only if the owner says yes (question 5); a "Clear" item in the menu |
| Export / import | A JSON file (Blob download, file input), validated by the same normaliser; no network |
| Presets | Built in, read-only, restorable: Reading (Text, Dictionary, Sài Gòn, Guide), Pronunciation (Text, three dialects), Homophones (Text, Hà Nội, Sài Gòn homophones) |

### Dependencies

None. The board is CSS grid plus a few hundred lines: order, spans, a tile menu, pointer drag as an extra. If drag
on touch turns out hard, the one library worth naming is SortableJS (MIT, touch drag, vendored into `js/lib/`, no
CDN); it is not needed for Phase 1 because moving works from the tile menu and the keyboard.

### Accessibility

- Each tile is a `<section>` with a heading; DOM order is the visual order (no `order`, no `dense`, as the looks).
- An **Arrange** mode shows handles and grips; outside it tiles cannot be dragged by accident (touch).
- Every move and resize has a button in the tile menu (Move earlier / later, Wider / Narrower, Taller / Shorter,
  Remove) and keys on the focused tile handle: `Alt+←/→` move, `Alt+Shift+←/→` width, `Alt+Shift+↑/↓` height.
  Focus stays on the moved tile; a live region says "Sài Gòn moved to 3 of 6".
- The palette (Phase 3) is a dialog with the combobox / listbox pattern; `Esc` closes it.
- The site's own limits: 44 px touch targets, 16 px touch fields, text 4.5:1, UI parts 3:1, visible focus.

### Performance

| Cost | How it is kept low |
| --- | --- |
| Scripts | Only the groups the board needs; Phase 1 boards load no Dexie and no dictionary |
| Dictionary (9.7 MB JSON) | Installed once in IndexedDB, shared with the Classic demo page; only when a Dictionary or lookup tile is present |
| Typing | One debounced text bus; `pronunciationGuide` once per text for all tiles; homophones only if a Homophones tile exists, as today with the 10000 limit and 20 shown |
| Tone canvases | Redrawn after a tile resize (`ResizeObserver`); never scaled or animated |
| Motion | `transform` and `opacity` only, on tile moves, never on outputs |

## 4. Visual identity: "a light studio"

The workspace must not look like Classic (warm paper, plum nav, teal) or any look. Light only (owner, 2026-12-14).

| Part | Direction |
| --- | --- |
| Surface | Cool white page; in Arrange mode a faint dot grid (CSS gradient, no `url()`); tiles pure white, 14 px radius, one hairline border, a soft shadow only on the tile being moved |
| Colour | One signature accent (an ultramarine blue) for focus, selection and the active preset; three quiet dialect tints used only on the tile header chip (Hà Nội, Quảng Nam, Sài Gòn), so the same dialect is the same colour everywhere. Every pair checked by tests like `test/aesthetic-pass.test.js` |
| Type | Vietnamese content large in Charis SIL (already shipped locally as `CharisSILW` in `zd-extension/css/fonts/fonts.css`; full Vietnamese diacritics); the chrome small in the system face; notation and IPA keep their own fonts. No network fonts |
| Chrome | A slim top bar: wordmark, preset tabs, "+ Add", "Arrange", "Classic". Phone: the same four in a bottom bar |
| Tile header | Title, the settings chip (tap to change dialect or section), a menu button |
| Motion | Tiles glide to their new place (about 180 ms), new tiles fade in, the palette scales in; all behind `prefers-reduced-motion: no-preference`; results never animate (they re-render on every keystroke) |
| Tone canvases | Done 2026-12-20: `zd-pron-drawtones.js` reads CSS variables; the Workspace sets a deep plum on a white halo and the tone staff in `css/workspace.styl` (`docs/2026-12-20-style-ideas-research.md`) |

The popup frame keeps its Classic paper card in Phase 2 (it gets the `look` message `classic`). A workspace skin for
the frame would be a new look id in `ZD_LOOKS`; not planned unless asked.

book-translator's `/control*` pages are not in this repository and stay dark; the `-local` userscripts'
`/control/userscripts` page belongs to book-translator too. Nothing of them joins this shell.

## 5. Backend impact

zoopdog has no server; "backend" here means the data files, the engines, the shared modules and book-translator's
`:8770` routes that the `-local` userscripts use.

| Changes | Where |
| --- | --- |
| Two new build inputs | `scripts/build-site.js`: `workspace.pug` in `pages`, `css/workspace` in `styles` (so `make build-pages build-styles` and `make check-generated` cover them) |
| New files | `workspace.pug` / `.html`, `css/workspace.styl` / `.css`, `js/workspace/*.js`, tests |
| One Classic markup line | The "Workspace" nav link in `includes.pug` and `pronguide.pug`'s nav |

| Not changed | |
| --- | --- |
| Data | `vnedict.json`, `vnedict.meta.json`, payload files, `realwords.js`, `zd-pron-data.js`, `zd-extension/db_src/**` (incl. `user_nom_entries/**`) |
| Engines and modules | `zd-pron-core.js`, `zd-pron-functions.js`, `zd-pron-drawtones.js`, `zd-dictionary-runtime.js` (and the Dexie schema), `highlighter.js`, `showframe.js`, `zd-popup-protocol.js` (version 1, same messages), `frame.pug`, `zd-look.js` |
| Classic | Its pages, CSS, scripts and the eight looks (apart from the nav link) |
| Userscripts | Sources, builds, `#zoopdog_search`, settings, every `:8770` call; the workspace calls no `:8770` route |
| Third-party code | `js/lib/**`, `zd-extension/js/lib/**` |

## 6. Phased rollout

| Phase | Ships | Tested by | Roll back |
| --- | --- | --- | --- |
| 0 | This plan; owner picks | — | — |
| 1 (built) | `workspace.html`, top bar, board (order, spans, tile menu, keys, Arrange mode), text bus, Text / Reading / Homophones / About, presets Pronunciation and Homophones, saved layout v1, the two-way switch | jsdom: registry, `normalizeWorkspace` (bad input → preset), move / resize reducers, keys and focus, live-region text, results equal to Classic's for the same text and dialect; contrast of the new tokens; `generated-site` file-link test includes the new page; Classic inventory unchanged but the one link | Delete the new files and the two build entries; remove the link |
| 2 (built) | Dictionary tile, pointer lookup, IPA, Guide, preset Reading | Contract tests: with `fetch` / XHR stubbed, every request is one of `vnedict.meta.json`, the payload it names, `pronguide.html`; the workspace's Dexie schema equals the database declared in `js/popupdict.js`; every message it sends passes `validateParentMessage`; no `8770` or `http(s)://` in workspace sources (the guide's existing Wikimedia audio is the one allowed host, user-triggered) | Same |
| 3 (built) | Tabs in a tile, pointer drag with glide, command palette, named layouts, Text A / Text B, keyboard lookup (export / import came in Phase 1) | Reducer and palette tests; import of hostile JSON; drag in jsdom with a stand-in grid (`make browser-smoke` not run here) | Same |
| 4 (owner) | Workspace as default with `?classic`; move the dictionary glue from `js/popupdict.js` into a shared file; tone colours from CSS; Classic using the widget parts | Existing Classic tests must stay green unchanged | Revert the phase's commits |

Every phase: render sheets of Classic and the workspace at 1440, 1024, 768, 390 and 320 px for each preset (PNGs
kept outside the repo, as in earlier rounds), `make verify`, and a look on the Mac and the iPhone by the owner.

## 7. Risks and open questions

| Risk | Mitigation |
| --- | --- |
| Two interfaces to keep | Widgets call the same engines; Classic stays the reference; contract tests catch drift |
| Dexie schema drift between Classic and the workspace (IndexedDB version conflicts) | Contract test in Phase 2; extraction in Phase 4 |
| `drawTonesAndGradients` draws every matching word on the page | Fine for a board of a few tiles; a scoped drawer is Phase 4 |
| Safari: the demo page `alert`s "not compatible with Safari" (`wireDemoPage`) | The workspace does not copy the alert; Safari is untested here [UNVERIFIED], so the iPhone check matters |
| Pointer lookup over generated readings (canvases over words) may hit the wrong node | Phase 2 limits lookup to Text and Homophones tiles first |
| Grid steps may feel less "free" than the owner imagines | Tabs, duplicates with other settings and Text A/B in Phase 3; D stays possible later on the same widgets |
| Saved text in localStorage is visible to anyone using the browser | Off unless the owner says yes; a Clear item |

### Questions only the owner can decide

1. **Direction:** C Board (recommended) / B Tiling / D Canvas / E Command-first / A Studio?
2. **First tools:** generators first (Phase 1 as above) or popup dictionary first?
3. **Phone:** supported from Phase 1 (one column) or desktop first?
4. **Switch:** a "Workspace" link in Classic's nav, OK? And later make Workspace the default (with `?classic` to get back): yes / later / never?
5. **Saved layouts and text:** this browser only (plus export file), OK? Keep the last typed text across visits: yes / no?
6. **Dependency:** none (recommended) / a vendored SortableJS if touch drag needs it?

## User guide (Phases 1 and 2)

| | |
| --- | --- |
| Open it | The **Workspace** link in the nav of every Classic page (next to Look), or `workspace.html` |
| Go back | The **Classic** link, always in the top bar (on a phone in the bottom bar). It opens the Classic page of the tile you last used (Reading → Pronunciation Generator, Homophones and IPA → Homophone Generator, Dictionary → the popup dictionary demo, Guide → the notation guide at its section, About → Home). `index.html` always opens Classic |
| If it looks broken | Layout menu → **Reset this layout**, or open `workspace.html?reset` (clears the saved layout). A saved layout that cannot be read is ignored and the built-in layouts are shown, with a notice |
| Presets | **Reading**: Text, Dictionary, the Sài Gòn reading and the Vowels of the guide. **Pronunciation** (opens first): Text and the readings in Hà Nội, Quảng Nam and Sài Gòn. **Homophones**: Text and the homophones in Hà Nội and Sài Gòn. Each preset keeps your own changes; Reset puts it back |
| Tiles | **Add** offers Text, Reading, IPA, Homophones, Dictionary, Guide, About. The chip next to a tile's title picks its dialect, so the same tile can sit twice with two dialects. ⌃ collapses a tile, ⋯ opens its arrange panel: Move ← →, Width − +, Height − +, Remove |
| Arrange | **Arrange** opens every tile's panel at once over a dot grid. Keys anywhere on a tile's buttons: Alt+← / → move, Alt+Shift+← / → width, Alt+Shift+↑ / ↓ height (not inside the text field, where Alt+arrows move by word) |
| Text | One text for every tile; it is not kept when you leave the page |
| Dictionary | Shows the text again: point at a word (or tap it on a touch screen) and its entries show in the dictionary card under it, longest match first, as on the demo page. Words in a Homophones tile can be pointed at too. The chip picks the dialect of the card's pronunciation line. The first time, the dictionary (9.7 MB) is downloaded and kept in this browser, shared with the demo page; the status line says when it is ready, and Retry appears if it could not be loaded |
| Floating card | When the Dictionary tile is collapsed, or scrolled out of view (a phone), the entries show in the demo page's floating card next to the word instead; Shift pins it (not while typing), Shift again closes it |
| IPA | The text in the IPA of one dialect (the line shown above the homophones on the Classic page) |
| Guide | One section of the notation guide (Consonants, Vowels, Length, Tones and stops; the chip switches). A blue symbol plays its recording (Wikimedia Commons) when you click it or press Enter / Space on it; nothing is fetched from there before that. The Classic link opens the guide at that section |
| Export / import | Layout menu → **Export layout to a file** saves `zoopdog-workspace.json` (all presets); **Import layout from a file** replaces them. Nothing is sent anywhere |
| Phone | One column in your order; the four actions at the bottom; each tile scrolls inside its height step (the Dictionary tile grows with its card) |
| Safari | Not tested here. The Workspace does not show the demo page's "not compatible with Safari" alert |

## Changed during build

- Export and import of a layout file are in Phase 1 (owner's answer 3), not Phase 3.
- Five scripts instead of a few: `ws-layout.js` (model, presets, storage, reducers, file), `ws-widgets.js`
  (registry, script groups, widgets), `ws-tiles.js` (tile markup), `ws-board.js` (state and rendering),
  `ws-shell.js` (bar, keys, export / import, boot); `ws-globals.d.ts` types the `zdWorkspace` namespace.
- The Text widget is a `<textarea>`, as on the generators: a paste arrives as plain text, so
  `cleanPastedHtml` (for editable `div`s) is not needed.
- Reading draws with Classic's `drawTonesAndGradients` by rendering into `.block.on > .pron` (the class
  names it queries); `.zd-pronunciation` was not used because it sets `white-space: nowrap`. No
  `ResizeObserver`: the canvases sit inside their words, so a tile resize moves them along; the contours are
  redrawn after every render.
- Tiles can collapse (a stored `collapsed: true`, optional, schema still v1), for phones.
- `workspace.html?reset` clears the saved layout (the safe way back inside the Workspace); Classic never
  redirects, so `index.html` stays the safe URL.
- Switching preset keeps a typed text; the previous preset's untouched sample gives way to the new one's.
- Sizes: 4 columns from 1024 px, 2 from 600 px (a wider tile takes the row), 1 below; Width is hidden on
  phones (one column). The About tile (the footer's credits) is in both presets.
- The schema has no migration yet (v1 is the first); `migrate` and its use in the normaliser are tested
  with an injected step table.
- The Workspace link is in `pronguide.pug`'s own nav too (that page does not use `includes.pug`).

Proof: `test/workspace-layout.test.js`, `test/workspace-shell.test.js` (including the contract test: no
network API in `js/workspace/`, nothing fetched at run time, only local script groups loaded; readings and
homophones equal to Classic's pages for the same text). Render sheets (Classic next to the Workspace, each
preset at 390 and 1280 px, plus Arrange, Add, a tile panel, a custom board and an empty text) are outside
the repository: `/mnt/project-files/visual-review/shell-2026-12-19/zoopdog/`. The renderer has no CSS
grid (the board is drawn with floats of the same spans), no `position: fixed` on a phone-height page (the
bottom bar and popovers sit at the end of the capture), no native `<select>`, no hover, focus or motion,
and lacks the notation's DejaVu glyphs (boxes in the chips, as in its Classic renders).


## Decided during build (Phase 2)

Owner, 2026-12-19 02:38: "Remember always make decisions for me no need ask again". Each fork took the
plan's recommendation; where the plan was silent or could not work as written, the choice and the reason:

- **Pointer lookup is part of the Dictionary widget, not a tile of its own.** The plan's table lists it as a
  widget with a dialect, over the Text and Homophones tiles. The Text tile is a `<textarea>` (Phase 1), whose
  words cannot be pointed at, so the Dictionary tile shows the shared text again as plain lines to point at,
  and Homophones lists are pointable whenever a Dictionary tile is on the board. Its dialect is the Dictionary
  tile's chip (the plan gave the Dictionary no setting; the frame's `populate` needs a dialect).
- **Where the entries show:** in the Dictionary tile whose text was pointed at; for a Homophones word, in an
  open Dictionary tile that is on screen; otherwise in the demo page's floating popup (`ResultFrame`,
  unchanged: `FRAME_BOUNDS`, Shift pins). So collapsing the Dictionary tile gives the demo page's behaviour,
  and a phone, where the Dictionary tile may be scrolled away, still shows the card by the word.
- **FRAME_BOUNDS and the docked frame** (the plan's [ASSUMPTION]): `frame.js` hides its scroll bar for a
  result up to 300 px, so the docked iframe is never shorter than `FRAME_BOUNDS.maxHeight` (340 px) and grows
  with the tile; a taller result scrolls inside the frame. Its `resize`, `drag` and `toggle-lock` messages are
  validated and ignored; the protocol is unchanged (version 1). Minimum tile size 1 x 2.
- **Safari:** no alert (the plan's note); untested here, so it stays an owner check.
- **Reading preset** is the first tab, as in the plan's sketch, but **Pronunciation stays the default** (opened
  first), so a first visit downloads no 9.7 MB dictionary. Reading: Text 4 x 1, Dictionary (Sài Gòn) 2 x 3,
  Reading (Sài Gòn) 2 x 1, Guide (Vowels) 2 x 2, About; sample: the demo page's first sentence.
- **Guide** reads `pronguide.html` once per page (same site; XHR on `file://`), takes the section between its
  anchor and the next, drops the `h2` (the chip names the section), strips ids, scripts and event attributes,
  opens links apart, renders the examples with the engine as that page does, and turns each Wikimedia
  recording into a button (Enter / Space) whose sound is fetched only on a press; any other host is dropped.
- **One reader for files**, `js/workspace/ws-data.js`, with an allowlist (the metadata, the payload it names,
  `pronguide.html`); everything else is refused before a request. The `dictionary` script group is the demo
  page's own parts plus `js/workspace/ws-dictionary.js`; the database is the demo page's `entries` with the
  same schema (a test compares them).
- **The Dictionary tile's markup lives in `ws-dictionary.js`** with its service (the widget's `mount` calls
  `zdWorkspace.dictionary.mountTile`, which exists once its group ran), so a board without a Dictionary tile
  loads none of it; the service is small top-level functions (no file over 600 lines, no function over 80,
  `make quality-metrics` Z2 / Z3 / Z5 back at their Phase 1 values).
- **IPA** shows the engine's IPA as one block, the same markup as `homophones.html` (a test compares them).
- Add tray order: Text, Reading, IPA, Homophones, Dictionary, Guide, About.

Proof: `test/workspace-dictionary.test.js` (each test fails without its feature; two were checked by breaking
the docked routing / frame height and the allowlist). Render sheets outside the repository:
`/mnt/project-files/visual-review/shell-phase2-2026-12-19/zoopdog/` (`reading-sheet.png`: Classic demo page |
Reading preset after pointing at "Buổi sáng", 390 and 1280; `guide-sheet.png`: Classic guide | IPA and Guide
tiles; `ws-reading-fresh-sheet.png`, `ws-tray-sheet.png`). The renderer draws no iframe: the docked card is
`frame.html` rendered on its own with the same entries and placed where the iframe is, with its body width
cleared as the 2026-12-18 frame renders did (see TODO.md for what a browser may do there). It also shows no
grid, no floating popup, no hover, focus or motion, and lacks the notation's DejaVu glyphs (boxes).

## Optional Reading Rail presentation

In Workspace, choose **Layout → Reading Rail** for a full-width vertical reading column and an index of the current tiles. The index sits beside the column on wide screens and above it on phones. Jumping focuses and scrolls to the real tile, even if collapsed. Press **Reading Rail** again to return to the saved grid. **Arrange** temporarily shows the grid so the normal size and order controls still describe what you see. The presentation is saved in this browser (and cleared by `?reset`), not included in an exported board, and never changes Classic or reloads the tools.

## User guide (Phase 3)

| | |
| --- | --- |
| Tabs in a tile | Open a tile's ⋯ (or Arrange) and press **Stack**: the next tile joins this one as a tab. The tabs sit in the tile's header (arrows, Home and End move between them; each tab's tile keeps its state while hidden). **Unstack** puts the tab on show back into a tile of its own, right after. At most six tabs in a tile; Remove removes the whole tile |
| Drag | In **Arrange** mode each tile shows a ⠿ grip in its header. Press it and move: the tile follows the pointer and takes the place of the tile it is over; the others glide out of the way. Let go to keep the order (it is said aloud), press Escape to put everything back. Near the top or bottom of the window the page scrolls. The arrows, − / + and Alt+arrow keys still work |
| Find | **Find** in the bar, or Ctrl+K (⌘K on a Mac), anywhere: type a few letters (marks optional: "sai gon" finds "Sài Gòn") to add a tile with a setting, open a layout, go to a tile or a tab, arrange, look up a word, save / rename / delete / reset a layout, export, import or open Classic. ↑ / ↓ choose, Enter runs, Esc closes |
| Named layouts | Layout menu → **Save as a new layout…** keeps a copy of the board under a name (up to eight, in this browser and in the export file); it then appears after the built-in layouts and your changes go to it. **Rename “…”** and **Delete “…”** (press twice) act on your own layouts; the built-in ones have **Reset** instead |
| Text A / Text B | The **Compare** layout has two Text tiles, each over its own Hà Nội reading. Adding a second Text tile anywhere makes it Text B; then every tile that reads text shows a Text A / Text B chip. Both texts are kept while you switch layouts (not across visits) |
| Look up from the keyboard | With a Dictionary tile on the board, put the caret on a word in a Text tile and press Ctrl+Enter (⌘+Enter), or the tile's **Look up** button, or Find → "Look up the word at the caret": the entries show in the Dictionary tile (a collapsed one opens, a hidden tab is shown) and the result is said aloud. Pointing and tapping work as before |
| Tones (2026-12-20) | **Add → Tones** (or Find → "Add Tones"): the six tones in each dialect drawn on one staff, with the tone letters under each contour. Tones that sound alike in a dialect (hỏi and ngã in Quảng Nam and Sài Gòn) sit in one outline; the line under the table says which. The tile reads no text and has no settings; on a narrow screen the table scrolls sideways. The contours on every tile now sit on the same faint staff |

## Decided during build (Phase 3)

Owner, 2026-12-19 02:38: "Remember always make decisions for me no need ask again". Each fork, the choice and
why:

- **Schema v2** (`zoopdogWorkspace`, the export file too): a v1 value migrates as it is (the migration step the
  plan anticipated); v2 only adds optional parts. An older Workspace build reading v2 shows the built-in layouts
  with its "could not be read" notice; Classic never reads it.
- **Tabs are panes of one tile**: a tile is its first pane plus `tabs: [{id, widget, params}]` and `active`, so
  every v1 tile is still valid and the reducers that move and size tiles are unchanged. Tabs are made with
  **Stack with the next tile** / **Unstack** (keyboard-reachable buttons in the arrange panel),
  not by dragging one tile onto another: one gesture (drag) means one thing (move). Hidden tabs stay mounted, so
  a Guide is not fetched again and a Dictionary keeps its entries. The tile is as big as the larger of the two
  and never smaller than any pane's minimum. The tabs replace the heading in the header (the heading stays for
  screen readers), drawn as the layouts' segmented switch; a tab says its widget, or its full name when two
  tabs share a widget.
- **Pointer drag** only by a grip shown in Arrange mode (the plan's "outside it tiles cannot be dragged by
  accident"); the grip is not a tab stop (the panel's buttons and Alt+arrows are the keyboard way). The tile
  takes the place of the tile under the pointer, with a hysteresis (a tile that just moved is not taken again
  until the pointer leaves it) so sizes that differ cannot swap back and forth. Each step is saved; the
  announcement comes on release. No SortableJS: a few dozen lines of pointer events with capture were enough.
- **Text A / Text B**: a `source` setting on Text, Reading, IPA, Homophones and Dictionary, left out of the
  layout at Text A (`omitDefault`), so a board with one text stores exactly what it stored before. Its chip shows
  only when some tile reads Text B. A second Text tile defaults to Text B (that is how a comparison starts). New
  preset **Compare** (Text A, Text B, Hà Nội reading of each, About); Pronunciation stays the default.
- **Named layouts** are stored next to the presets as `my-<n>` with a `name` (unique ignoring case, presets'
  labels included; control characters stripped; at most 40 characters; at most eight layouts). Save as copies the
  current board and makes the copy current. Names are typed in a small form in the Layout menu (label, error in
  the field's description, `aria-invalid`), not `prompt()`. Delete asks by a second press (the export file is the
  backup); a deleted current layout opens Pronunciation.
- **Palette** is named **Find** in the bar (a fifth action; on a phone the bottom bar has five), Ctrl+K / ⌘K
  anywhere, even in a text field (it gives focus back on close). Commands are rebuilt each time it opens, so
  they match the board. Add commands come one per value of the widget's first setting ("Add Reading · Sài Gòn").
  A dialog with a combobox and listbox (`aria-activedescendant`), not a native `<dialog>` (jsdom and older
  Safari), with its own backdrop; Tab stays in the field.
- **Keyboard lookup** reads the word at the caret (or the one the caret just left) and the clause after it as
  the pointer lookup reads a page (`zd-words.js` word characters, NFC), from a Text tile's field, or from a
  selection in the pointable text. Key **Ctrl+Enter / ⌘+Enter** in the Text field (Alt+letter would type a
  character on a Mac). The **Look up** button shows only with a Dictionary tile on the board; without one the key
  says "Add a Dictionary tile to look words up." rather than downloading 9.7 MB unasked. The entries show in an
  open Dictionary tile (on screen first); a collapsed one is opened, a hidden tab shown. Focus stays in the text.
- **The Dictionary tile moved to `ws-dict-tile.js`** (the last file of the `dictionary` group), so
  `ws-dictionary.js` keeps the service under the 600-line limit; the service gained `lookUp` for a word given as
  text. Files: `ws-edit.js` (Phase 3 reducers), `ws-names.js`, `ws-drag.js`, `ws-lookup.js`, `ws-palette.js`.
  `make quality-metrics` Z2 / Z3 / Z5 stay at 10 / 0 / 3.
- **Classic's popup headword bug (verified, fixed, `ec44090`)**: `frame.js` set `#zoopdog-popup-body` to
  `width: 0px` to measure the content and never cleared it; since `3e8c466` the `h1` wraps with
  `overflow-wrap: anywhere`, so at 0 px it broke after every letter (in Classic's popup and the docked card)
  and the height sent to the parent was that column's. Reproduced with the renderer (`frame-headword-sheet.png`:
  the body left at 0 px stacks "b / u / ổ / i ..."). Fix: after measuring at 0 px, the body takes the measured
  width before the contours are drawn and the size is sent; a frame with no layout keeps its natural width.
  Test `test/frame-width.test.js` (fails on the old `frame.js`). This is the one Classic change of Phase 3.

Proof: `test/workspace-phase3.test.js` (schema and migration, hostile imports, reducers, tabs pattern, Text A / B,
named layouts, drag incl. Escape and reduced motion, palette, keyboard lookup, a hidden Dictionary tab not docked
into), `test/frame-width.test.js`; the Phase 1 / 2 tests updated only where v2 changed a fact (the Compare preset,
13 scripts, five phone actions). Render sheets outside the repository:
`/mnt/project-files/visual-review/shell-phase3-2026-12-19/zoopdog/` (`ws-tabs-sheet.png`, `ws-compare-sheet.png`,
`ws-arrange-sheet.png`, `ws-palette-sheet.png`, `ws-names-sheet.png`, `frame-headword-sheet.png`). The renderer
draws no grid (floats of the same spans), does not wrap flex rows (the arrange panel's buttons overlap there; a
browser wraps them), draws no iframe (the docked card is `frame.html` rendered apart and placed, scaled), and shows
no hover, focus, pointer drag or motion (the mid-drag tile is posed by hand); the notation's DejaVu glyphs are boxes.


### Optional Workspace presentation: Source Dock

From **Layout → Source Dock**, keep the first expanded Text tile beside live results (sticky on wide screens, stacked on narrow screens). Put Text first in Arrange; if the first tile is collapsed, shows a non-Text tab, or has no result beside it, the regular grid stays visible. Arrange always uses the regular grid. Choosing Source Dock replaces Reading Rail until switched back. This browser remembers the presentation, not the typed text; layout files and Classic are unchanged. The visual split is inspired by [Dockview](https://github.com/dockview/dockview), implemented with the existing DOM and no new dependency.

### Optional Workspace look: Tile style (2026-12-23)

From **Layout → Tile style**, pick how every tile is drawn: **Board** (the default, the Workspace's own tiles),
**Window** (retro desktop windows with a pinstriped title bar), **Sticky wall** (sticky notes in four colours on a
whiteboard), **Cork board** (white cards pinned to a cork board) or **Folder** (manila folders, the head as the
tab). The tiles, their order, sizes, focus and content stay the same; it works with Reading Rail, Source Dock and
Arrange. The choice is kept in this browser apart from the layouts (an exported layout carries none) and
`?reset` returns to Board. Built in `js/workspace/ws-skin.js` and the end of `css/workspace.styl`; ideas and
commits in `docs/2026-12-20-style-ideas-research.md` ("2026-12-23 round", W1-W4).
