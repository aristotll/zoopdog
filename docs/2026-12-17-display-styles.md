# Display styles brainstorm (2026-12-17)

## The request and the rule

The owner wrote on 2026-12-17: "read the latest codes in the dot and brainstorm and create similar effects:
currently layouts of pages do not have big changes to the page. can we brainstorm e.g. like chats page , so
that we can totally different display style? brainstorm for all pages".

Still binding from 2026-12-16: "The layout cn be changed e.g. Button display but the ui elements cannot".
Light mode only (2026-12-14).

So this round goes further than `docs/2026-12-16-ui-styles.md` (palettes, type and button display on the
same arrangement): each style below makes a page look like a different kind of page (a chat thread, a ruled
sheet, a two-pane tool, a deck of flashcards), while every page keeps exactly its elements:

- Same controls, inputs, buttons, links, labels and text; all reachable; reading and tab order = DOM order
  (no CSS `order`, no `*-reverse`, no `dense`). No new switch, menu or panel; nothing hidden, also not
  "until hover".
- Allowed: any arrangement (flex, grid, floats, columns, position, size, shape, bubbles, rails), CSS
  decoration (empty `content: ""` avatars, counters, borders) and presentational grouping of what is already
  on the page.
- Behaviour, endpoints and payloads unchanged. Light palettes only. 390 px phones must work: a style may
  stack, never overflow or hide.

zoopdog has **no style picker** (checked again at `c6d00df`: no theme switch on the website, in the extension
frame or in the userscripts; `docs/2026-12-16-ui-styles.md` came to the same result). So no picker is added:
the styles are **preview stylesheets outside the repository**, rendered in the review harness. "Add a style
picker" is listed as needs owner OK (`docs/TODO.md`).

**Update, same day:** asked "Should zoopdog get a Look picker so its 4 display styles can be used?", the
owner answered "Add a picker". The picker and the website / frame styles are now in the repository
(`docs/look.md`); the statuses below say which ideas were implemented and in which commit. The userscript
views (pages 7-17) keep Classic for now: the userscripts have no settings surface and cannot read the
site's stored choice, so a menu entry is a needs-owner-OK follow-up in `docs/TODO.md`.

## What the owner's newest code does (read for this round)

zoopdog has no owner commit since 2026-12-14. The "similar effects" are in the owner's other two repositories
(read only, not changed here):

- book-translator, 2026-12-15..17: a reader **Look** registry (one list of looks; tokens and arrangement
  scoped under one attribute on `<html>`; per-page adapters through a page attribute). Looks that change the
  arrangement, not only colours: Focus, Reading Desk, Compact, Gallery, Ledger; Large Type as an independent
  switch; parallel reading (original and translation side by side) and date timelines (headings derived
  from dates already on the page). `docs/reader-look.md` describes adding a look through the registry.
- online-dict: result looks through its own registry (`src/dicts/look/runtime.js`), described in
  `docs/reading-room-look.md`.

The previews here copy that mechanism so that a later picker can adopt them unchanged: tokens and rules are
scoped by `html[data-zd-display="<id>"]`, website rules additionally by `[data-zd-site]`, and page adapters
use `data-zd-page="<page>"` (the role of book-translator's page attribute). A real build would set the
attribute on the userscript roots instead of the host page's `<html>`.

## Pages and views (survey)

Same list as `docs/2026-12-14-visual-review.md` and the harness.

| # | Page / view | Source | Snapshot in the harness |
| --- | --- | --- | --- |
| 1 | `/pronunciation.html` | `pronunciation.pug`, `css/pronunciation.styl`, `zd-pron.styl` | `pronunciation-long` |
| 2 | `/homophones.html` | `homophones.pug`, same CSS | `homophones-normal` |
| 3 | `/pronguide.html` (notation guide) | `pronguide.pug` | `pronguide-normal` |
| 4 | `/index.html` | `index.pug`, `css/style.styl` | `index-normal` |
| 5 | `/popupdict.html` demo | `popupdict.pug` | `popupdict-popup` |
| 6 | Extension frame | `zd-extension/frame.pug`, `zoopdog-frame.styl` | `frame-multi@480` |
| 7 | Popup dictionary (userscript; `-local` adds the action row) | `popupdict.css`, `popupdict-local.css`, `popup-render.js` | `local--popup` |
| 8 | `-local` selection bar | `local-selection-bar.js`, `popupdict-local.css` | `local--selbar-ok` |
| 9 | `-local` toast | `popupdict-local.css` | `local--toast` (not rendered this round) |
| 10 | "Add / Update Chữ Nôm entry" modal with preview | `local-modal-build.js`, `popupdict-local.css` | `local--nom-preview` |
| 11 | "Set Chữ Nôm order" modal with preview | same | `local--order-preview` |
| 12 | Blacklist modal and the Google-results hover pill | `local-modal.js`, `local-explored-highlight.js` | `explored--blacklist` (not rendered) |
| 13 | Explored-site marks on search results | `local-explored-highlight.js` | `explored--results` (not rendered) |
| 14 | Nôm review bar (non-local build) | `popup-nom-review.js`, `popupdict.css` | `review--selbar` |
| 15 | Nôm review export panel | `popup-nom-review.js` | `review--export` (not rendered) |
| 16 | nom-ruby layer | `nom-ruby.runtime.js` | `nomruby--article` (not rendered) |
| 17 | cjk-ruby layer | `cjk-ruby.runtime.js` | `cjkruby--article` (not rendered) |

## Archetypes considered

From the owner's list: chat / conversation, timeline, gallery / shelf, board / kanban, ledger / spreadsheet,
master-detail split, magazine / editorial, outline / tree, flashcard / deck, parallel columns, dashboard
tiles, terminal / log, sticky-note wall, book page spread. What zoopdog's pages hold decides the fit:

- Fits many pages: **chat** (typed text vs answers, word vs gloss, stored vs new, engine replies),
  **ledger** (dialect rows, homophone rows, symbol | description, label | field), **split** (controls vs
  results on every tool page, form vs preview in the modals), **deck** (one thing studied large: the typed
  text, a reading, an IPA, a symbol, a headword).
- Fits one or two pages: magazine (index, notation guide), outline / tree (notation guide), sticky-note wall
  (homophones), gallery (homophones, notation guide), terminal / log (pronunciation as IPA output),
  timeline (review queue, the stored dates in the modals), parallel columns (nom-ruby, cjk-ruby).
- Poor fit: board / kanban (only the explored marks carry a status, and they live inside Google's page),
  dashboard tiles (no figures to show), book page spread (no paged text).

## Brainstorm per page

Each table maps every element of the page into each style. "Value / effort" is for zoopdog's users
(learners reading Vietnamese) and for building it properly behind a picker. Status: **Implemented (sha)** = in
the repository behind the Look picker, from that commit; **Built (preview)** =
in the preview stylesheet and rendered, outside the repository; **Proposed** = not built; **Needs owner OK**
= would add, remove or hide an element.

### 1. `/pronunciation.html`

| Element | Conversation | Ledger | Split | Deck |
| --- | --- | --- | --- | --- |
| nav links | pill chips | tab strip, active underlined | left nav rail | index-card tabs |
| `#input` (typed text) | your outgoing bubble (right, accent) with the mascot as avatar | formula bar above the sheet | left pane, top | big centred card on a stacked deck edge |
| dialect toggles | quick-reply chips under your message | one segmented control | left pane, stacked vertically | deck tabs, centred |
| `.block` per dialect | incoming message: avatar, speaker name = dialect | one sheet row: dialect is the row header | right pane, one section card each | one card each, dealt below the last |
| reading lines | one bubble per line | cell lines with dashed rules | section body | centred card face |
| footer | unchanged position, restyled | same | shifted right of the rail | card-box edge |
| Phone (390) | bubbles full width, chips wrap | row header above the cell | rail becomes the top nav, panes stack | cards full width |
| Value / effort | high / M | high / S | med / M | high / S |
| Status | Implemented (7b2ffb8) | Implemented (7b2ffb8) | Implemented (7b2ffb8) | Implemented (7b2ffb8) |

### 2. `/homophones.html`

| Element | Conversation | Ledger | Split | Deck |
| --- | --- | --- | --- | --- |
| `#input`, toggles | as on page 1 | as on page 1 | as on page 1 | as on page 1 |
| "N homophones" count | status line above the answers | right-aligned header cell | section header | card corner label |
| IPA line | highlighted incoming bubble | sheet header row | section header band | card front, large and centred |
| each homophone | its own bubble | numbered zebra row (CSS counter) | list row in the result pane | small card in a spread (3 a row) |
| "Show all N" | quick-reply chip | link button in the sheet | pane footer button | card-styled button |
| Phone (390) | bubbles stack | rows keep numbers | panes stack | one small card per row |
| Value / effort | med / S | high / S | med / S | high / S |
| Status | Implemented (7b2ffb8) | Implemented (7b2ffb8) | Implemented (7b2ffb8) | Implemented (7b2ffb8) |

### 3. `/pronguide.html` (notation guide)

| Element | Conversation | Ledger | Split | Deck |
| --- | --- | --- | --- | --- |
| section nav | pill chips | tab strip | left rail | card tabs |
| `h2` sections | day-divider pills | sheet title band | section cards | headline with accent rule |
| note paragraph | centred system line | zebra note row | section intro | inset note card |
| `label` sub-headings | small muted captions | label rows | sub-headings | captions between cards |
| `dt` (symbol) | your bubble (right side, tint) | first column (34 %) | list pane of the section card (32 %, inset) | card front (tinted half) |
| `dd` (description) | answer bubble beside it | second column | detail pane beside it | card back (white half, deck edge) |
| Phone (390) | symbol bubble above its answer | symbol row above description row | stacked | front above back |
| Value / effort | med / S | high / S | low / S | high / S |
| Status | Implemented (7b2ffb8) | Implemented (7b2ffb8) | Implemented (7b2ffb8) | Implemented (7b2ffb8) |

Also considered: **Outline / tree** (sections > labels > symbols with tree rails; med / S; Proposed) and
**Magazine** (two text columns per section; low / S; Proposed: long symbol rows read badly in columns).

### 4. `/index.html`

| Element | Conversation | Ledger | Split | Deck |
| --- | --- | --- | --- | --- |
| logo | round avatar | small logo above the title rule | brand pane (left, 40 %) | top of the title card |
| Vietnamese tagline | incoming bubble | sub-header line | brand pane | card text |
| `Zoopdog` | incoming bubble, large | title with accent rule | brand pane | card title |
| English tagline | right bubble (the translation) | ruled line | brand pane | card text |
| two start links | quick replies | two sheet rows: title column, description column | start pane (right) | two cards dealt under a dashed fold |
| Phone (390) | bubbles stack | title above description | panes stack, logo 120 px | cards stack |
| Value / effort | med / S | med / S | med / S | high / S |
| Status | Implemented (7b2ffb8) | Implemented (7b2ffb8) | Implemented (7b2ffb8) | Implemented (7b2ffb8) |

Also considered: **Magazine** (big headline, taglines as deck and standfirst, start links as two columns;
med / S; Proposed).

### 5. `/popupdict.html` demo

| Element | Conversation | Ledger | Split | Deck |
| --- | --- | --- | --- | --- |
| "Dictionary ready" status | centred system line | inset status cell | left pane | small inset chip |
| `#instructions` lines | incoming bubbles beside the mascot | ruled rows | left pane (300 px) | dashed "card back" panel |
| dialect `<select>` | in its bubble | in its row | left pane | in the panel |
| `#textfield` sample text | your outgoing bubble (tint) | ruled text box | right pane | big reading card on a deck edge |
| credit line | right-aligned | left, ruled | under the text | centred |
| Phone (390) | full-width bubbles | rows stack | panes stack | cards stack |
| Value / effort | med / S | med / S | high / S | med / S |
| Status | Implemented (7b2ffb8) | Implemented (7b2ffb8) | Implemented (7b2ffb8) | Implemented (7b2ffb8) |

### 6. Extension frame

| Element | Conversation | Ledger | Split | Deck |
| --- | --- | --- | --- | --- |
| headword `h1` | your bubble (right) | header row with accent rule | left column (36 %) | card front, centred, dashed fold |
| pronunciation chips | under your bubble | header row | left column | under the front |
| senses `li` | incoming bubbles | numbered ruled rows | right column (tinted list) | one small card each |
| pin icon | unchanged corner | unchanged corner | unchanged corner | unchanged corner |
| Phone (390) / narrow frame | stacked | stacked | stacked | stacked |
| Value / effort | med / S | high / S | low / S | med / S |
| Status | Implemented (7b2ffb8, ff12dfc) | Implemented (7b2ffb8, ff12dfc) | Implemented (7b2ffb8, ff12dfc) | Implemented (7b2ffb8, ff12dfc) |

### 7. Popup dictionary (userscript, `-local` action row)

| Element | Conversation | Ledger | Split | Deck |
| --- | --- | --- | --- | --- |
| popup box | rounded chat window | ruled panel | two-column panel | card on a page-tinted tray |
| headword | your bubble | header row | left column | card front |
| senses, POS badge | incoming bubbles | numbered rows, zebra | right column | small cards |
| "+ Add Chữ Nôm", "Set order" | quick-reply chips | segmented group | under the left column | card buttons, centred |
| Phone (390) | width as today, bubbles wrap | same | columns stack | same |
| Value / effort | med / S | high / S | low / M | med / S |
| Status | Built (preview) | Built (preview) | Built (preview) | Built (preview) |

Also considered: popup docked to the bottom of a phone screen (idea #11 of 2026-12-16; needs a browser check
of the positioning code; Proposed).

### 8. `-local` selection bar and 14. Nôm review bar

| Element | Conversation | Ledger | Split | Deck |
| --- | --- | --- | --- | --- |
| bar | pill tray | segmented toolbar | vertical rail | card tray on a deck edge |
| "+ Add Chữ Nôm" / "+ Đánh dấu Nôm" | main chip | first segment | first rail item | filled card button |
| other buttons | chips | segments | rail items | small cards |
| Phone (390) | save button on its own row | same | same | same |
| Value / effort | low / S | med / S | low / S | low / S |
| Status | Built (preview) | Built (preview) | Built (preview) | Built (preview) |

The review bar keeps its inline `!important` colours today; the previews override them only in the harness
(as a picker build would by moving them to classes, idea S7 in `docs/TODO.md`).

### 9. `-local` toast

| Element | Conversation | Ledger | Split | Deck |
| --- | --- | --- | --- | --- |
| toast | incoming bubble shape | status line with an accent rule | unchanged | rounded card |
| Value / effort | low / S | low / S | — | low / S |
| Status | Built (preview), not rendered | Built (preview), not rendered | Classic | Built (preview), not rendered |

### 10. "Add / Update Chữ Nôm entry" and 11. "Set Chữ Nôm order" modals (and 12. the blacklist modal)

| Element | Conversation | Ledger | Split | Deck |
| --- | --- | --- | --- | --- |
| title `h2` | thread title | sheet title band | full-width title | card front, dashed fold |
| hint / stored line | centred system pill | ruled row | left pane | centred note |
| labels + fields | round inputs, chat-style | property sheet: label column 150 px, field column | left pane (form) | card fields |
| field buttons (🔍 ↻ ✕ !?) | round icon buttons | joined segments | as today, left pane | small square cards |
| "Refresh all" | chip | link button under the field column | left pane | centred card button |
| engine answers (DeepL, Google, Hán Việt) + Copy | replies with the engine as speaker | engine column, text, Copy | left pane | spread of small cards |
| order words | chips | ruled row | left pane | small cards |
| preview list (entry key, rows) | stored = left bubble, new = right bubble, key = title pill | field column, stored / new lines, zebra | right pane, full height, scrolls | one small card per field, stored above a dashed fold, new below |
| Cancel / Confirm | pill buttons | joined segment pair | full-width footer | card buttons, centred |
| Phone (390) | bubbles full width | label above field | panes stack | cards full width |
| Value / effort | med / M | high / S | high / M | med / S |
| Status | Built (preview) | Built (preview) | Built (preview) | Built (preview) |

The blacklist modal uses the same `.zd-modal` rules, so it takes each style too; it was not rendered.

### 13. Explored-site marks and the Google hover pill; 15. review export panel; 16. nom-ruby; 17. cjk-ruby

These keep the Classic arrangement under every built style:

| Page | Why Classic | Ideas | Status |
| --- | --- | --- | --- |
| Explored marks, hover pill | they live inside Google's own result list; rearranging a host page's results is outside what the userscript should do | Board (results in columns by explored state): low fit / L | Proposed (not recommended) |
| | | Ledger margin rail (a coloured rail per result instead of a background tint): low / S | Proposed |
| Review export panel | it is shown on book-translator's phone remote, which stays dark ("Keep them dark", 2026-12-14) | Timeline (queued marks under date headings derived from their stored dates): med / M | Proposed (a muted dark set) |
| | | Ledger (one row per queued mark): med / S | Proposed (a muted dark set) |
| nom-ruby | ruby sits inside the host page's own text | Parallel columns (Vietnamese line, Nôm line side by side): med / L | Proposed (rearranges host text; needs a browser check) |
| | | Interlinear (Nôm above each word as a tight second line instead of ruby): low / M | Proposed |
| cjk-ruby | same | Parallel columns as for nom-ruby: low / L | Proposed |
| | | Interlinear: low / M | Proposed |

## Grouping into picker options

The per-page ideas group into four options that a single picker (needs owner OK) would offer across the
website, the frame and the userscripts, plus Classic:

| id | Label | Archetype | Pages it changes | Pages that keep Classic arrangement |
| --- | --- | --- | --- | --- |
| `conversation` | Conversation | chat thread: what you typed or pointed at is your bubble (right), zoopdog's answers, engine suggestions and the new side of a diff are incoming bubbles (left) with a speaker; headings become day dividers; option buttons become quick-reply chips | 1-8, 9 (shape), 10-12, 14 | 13, 15, 16, 17 |
| `ledger` | Ledger | ruled sheet: row headers (dialect, symbol, field label), numbered zebra rows (homophones, senses), segmented toolbars, property-sheet forms | 1-12, 14 | 13, 15, 16, 17 |
| `split` | Split | master-detail: navigation as a left rail, controls in a left pane, results in a right pane; the modals put the form left and the preview right | 1-8, 10-12, 14 | 9, 13, 15, 16, 17 |
| `deck` | Deck | flashcards: the studied thing is a big card front (typed text, reading, IPA, symbol, headword), its explanation the card back beside or below; lists become spreads of small cards on a stacked-deck edge | 1-12, 14 | 13, 15, 16, 17 |

Not grouped (single-page fits, Proposed): Outline (notation guide), Magazine (index, notation guide),
Timeline (export panel), Parallel / Interlinear (ruby layers), Board (explored marks).

## Palettes and contrast (light only)

Each style is one light token set; the arrangement stylesheets use only these tokens. Semantic colours keep
their checked classic values (phoneme chip fills, POS badge, diff del / ins, health chips, the toast, the
dark export panel). Ratios from the generator's check (`contrast.md`): text 4.5:1, UI borders and focus 3:1
(WCAG 1.4.11); 84 pairs, all pass. The repository build darkened two control borders so that they also
reach 3:1 on the inset colour (`test/look-styles.test.js` checks every token pair).

| Style | page / card / inset | text | muted | accent (white on it) | control border | lowest text pair | lowest UI pair |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `conversation` | `#F3F0E9` / `#FFFFFF` / `#E7E1D4` | `#1E1B17` (17.15 on card) | `#595247` | `#1F6468` (6.82) | `#8C8270` (`#837966` in the repo) | 5.23 accent on inset | 3.33 border on page |
| `ledger` | `#EEF1EC` / `#FFFFFF` / `#E4EAE3`, zebra `#F6F8F4` | `#18211B` (16.51) | `#4B5850` | `#275C3A` (7.84) | `#7B877F` | 6.11 muted on inset | 3.28 border on page |
| `split` | `#EDF1F5` / `#FFFFFF` / `#E1E8EF` | `#132030` (16.45) | `#46566A` | `#1C5A8A` (7.29) | `#78889A` (`#6E7E90` in the repo) | 5.90 accent on inset | 3.20 border on page |
| `deck` | `#ECE8F2` / `#FFFFFF` / `#F7F4FC`, deck edges `#DDD5EA` `#CFC5E0` (decoration, no text) | `#1F1A2B` (16.92) | `#574F66` | `#533A86` (9.06) | `#857B96` | 6.34 muted on tint | 3.30 border on page |

## Method, checks and limits

Everything below is outside the repository, under
`/mnt/project-files/visual-review/display-2026-12-17/zoopdog/`:

- `gen_display.py`: the four token sets (the registry: id, label, archetype, tokens), the contrast check and
  a lint of `src/<id>.css` that fails on anything that hides, collapses, relabels, reorders or clips
  (`display: none`, `visibility: hidden`, `opacity: 0`, `font-size: 0`, clip, negative `text-indent`,
  generated text, `order`, `*-reverse`, `dense`, `overflow: hidden`, `text-overflow`, a numeric
  `max-height`, `:hover`) and on colour literals outside the tokens. Writes `<id>.css` (browser version,
  media queries kept) and `<id>.preview.css` (the harness version: WeasyPrint evaluates media queries against
  an A4 page, so the 600 px phone rules are restated under `[data-zd-phone]`).
- `display.py <id>`: applies a style to the harness snapshots (the jsdom snapshots in
  `harness/zoopdog/out-html/`), renders 11 views at 1280 and 390 px (the frame at 480 and 390) and builds
  `<id>-sheet.png` (Classic beside the style, per page and width). Render-only shims, applied to Classic and
  every style alike, are listed in `build_html()`.
- `check.py`: per page, width and style: the style's DOM equals Classic's except for the style attribute and
  the stylesheet link (so no element is added, removed, relabelled or moved, and tab order = DOM order);
  every element with a visible box in Classic has one in the style (WeasyPrint layout, matched by element
  number); at 390 px no box ends right of max(390 px, Classic's edge for the same element) outside a
  scrolling container. Results in `check-results.md`.
- Limits: WeasyPrint is not a browser. No network (Google Fonts and the Nôm Na Tống font are blocked), no
  sticky positioning, no hover, and floating UI (popup, bars, modals) stays where the jsdom snapshot froze it,
  so a real build would still need a browser check of positioning. `browser-smoke` and `browser-perf` were
  not run (not allowed in this round). The toast, blacklist modal, explored marks, export panel and the
  ruby layers were not rendered.

## Status of the ideas

| Page | Ideas | Implemented | Built (preview) | Proposed | Needs owner OK |
| --- | --- | --- | --- | --- | --- |
| 1 `/pronunciation.html` | 4 | 4 (7b2ffb8) | 0 | 0 | 0 |
| 2 `/homophones.html` | 4 | 4 (7b2ffb8) | 0 | 0 | 0 |
| 3 `/pronguide.html` | 6 | 4 (7b2ffb8) | 0 | 2 (Outline, Magazine) | 0 |
| 4 `/index.html` | 5 | 4 (7b2ffb8) | 0 | 1 (Magazine) | 0 |
| 5 `/popupdict.html` | 4 | 4 (7b2ffb8) | 0 | 0 | 0 |
| 6 extension frame | 4 | 4 (7b2ffb8, ff12dfc) | 0 | 0 | 0 |
| 7 popup | 5 | 0 | 4 | 1 (phone dock) | 0 |
| 8 + 14 selection bar, review bar | 4 | 0 | 4 | 0 | 0 |
| 9 toast | 3 | 0 | 3 (not rendered) | 0 | 0 |
| 10 + 11 + 12 modals | 4 | 0 | 4 | 0 | 0 |
| 13 explored marks | 2 | 0 | 0 | 2 | 0 |
| 15 export panel | 2 | 0 | 0 | 2 | 0 |
| 16 nom-ruby | 2 | 0 | 0 | 2 | 0 |
| 17 cjk-ruby | 2 | 0 | 0 | 2 | 0 |
| all | 1 (a style picker offering the four styles) | 1 (ebc66ae; owner: "Add a picker") | 0 | 0 | 0 |
| **Total** | **52** | **25** | **15** | **12** | **0** |

"Implemented" means in zoopdog behind the Look picker (`docs/look.md`). "Built (preview)" means built and
rendered outside the repository only: those are the userscript views, which keep Classic until the
follow-up in `docs/TODO.md` (a userscript menu entry) is decided. No idea needed an element added, removed
or hidden; the picker is the one new control.
