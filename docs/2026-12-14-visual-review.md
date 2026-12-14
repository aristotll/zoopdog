# Visual review of every page and injected UI (2026-12-14)

Status: **plan** (no page code was changed). Owner request: a full visual review of all pages with
screenshots made from mock data, and an improvement plan per page/URL.

## Method and limits

- Each page ran in jsdom (Node 24) with its own local scripts and CSS. The website pages use their
  generated `*.html` (sources cited as `.pug`/`.styl`); the userscripts are the built
  `zoopdog-popupdict.user.js`, `zoopdog-popupdict-local.user.js`, `zoopdog-nom-ruby.user.js` and the
  cjk-ruby build from `scripts/build-cjk-ruby-userscript.js`, injected into mock host pages (a Vietnamese
  news article, a Traditional Chinese news article with a Japanese line, a Google results page, the
  reader's `/control` page). The popup was opened through its **real hover path** (caret/Range stubs
  aimed at where the renderer lays out the word); the `-local` build talked to a mock reader server
  answering the shapes of `test/fixtures/local-mode-contract.json`. Dictionary content is real
  (`vnedict.json`, the embedded dictionary); host text, Nôm candidates, notes and diffs are mock.
- The DOM was serialised and rendered to PNG with WeasyPrint + PyMuPDF at 1280 px and 390 px.
  No page has a dark mode (`prefers-color-scheme` is used nowhere), so there are no dark variants.
- PNGs (73): `/mnt/project-files/visual-review/zoopdog/<page>/<page>-<width>-<state>.png`.
  Harness and mock data: `/mnt/project-files/visual-review/harness/zoopdog/` (`sh run.sh` re-creates
  everything; README there).
- Fidelity limits. WeasyPrint has no ruby layout (ruby is drawn by a render-only `inline-table` shim),
  no canvas (the tone contours of the pronunciation guide and the hover highlight are not drawn; the
  highlight is shown as its fill colour, `rgba(182,99,143,.25)` from `zd-extension/js/highlighter.js`),
  no iframes (the website popup frame is rendered alone and pasted where `ResultFrame.show()` puts it),
  no scrolling/fixed behaviour, no hover/focus. Fonts: Fira Sans (Google Fonts) is not available offline,
  so text falls back to Inter/DejaVu; there is **no Nôm font** on this machine, so CJK Extension B
  characters (𠄩, 𢝙, …) render as boxes in every PNG - those boxes are render-only, but see X5 for the
  real font-stack gap. WeasyPrint's own form defaults were reset by a render shim (buttons are
  `width: 20em` there). Every finding below was confirmed in the source; anything seen only in a
  render is marked "render-only" or left out.

## Cross-page findings (design system)

There are three unrelated visual languages: the 2017 website/popup palette (beige `#F2ECE1`, teal
`#5BB1B7`, plum `#B6638F`, Fira Sans, `css/colors.styl`), the `-local` tools (iOS-like white cards, blue
`#0b62d0`, grey `#6b6b70`, `scripts/userscript/popupdict-local.css`), and the dark review bar/panel
(`#1f1f24`, inline `style.cssText` in `scripts/userscript/popup-nom-review.js`). Wording mixes English
(local modals) and Vietnamese (review bar, export panel) on the same page.

| # | Finding | Where | Fix | Effort |
| --- | --- | --- | --- | --- |
| X1 | **P1** Several brand pairs fail WCAG AA: teal heading on beige 2.12:1 (`#5BB1B7` on `#F2ECE1`), `#96CDD1` on `#5BB1B7` 1.42:1 (dialect headers), `#ECE2D0` on `#BFB5AF` 1.57:1 (inactive dialect buttons), `#F2ECE1` on `#BFB5AF` 1.71:1 (`h1.main-header`), white on `#BFB5AF` 2.01:1 (phoneme chips, homophone total), nav `#E3C4D5` on `#B6638F` 2.54:1 | `css/style.styl`, `css/pronunciation.styl`, `zd-extension/css/zd-pron.styl`, `zoopdog-frame.styl`, `popupdict.css:53` | Adopt the tokens below; every text pair ≥ 4.5:1 (≥ 3:1 for ≥ 24 px bold) | M |
| X2 | **P1** Phone layouts are fixed-width: `#container` 500 px, `#textfield` 500 px, `#legend` 600 px, three dialect columns in a non-wrapping flex row, nav with fixed `height: 40px` that wraps into the content | `css/style.styl` (#container, #textfield, nav), `zd-pron.styl` #legend, `pronunciation.styl` #output-row | `max-width` + `width: 100%`, `flex-wrap: wrap` on `#output-row`, `nav { height: auto; display: flex; flex-wrap: wrap; justify-content: center }` and `body { padding-top }` from its real height | M |
| X3 | **P1** Zoom is disabled and the page is zoomed out: `initial-scale=0.75, user-scalable=no` | `meta.pug:3` | `width=device-width, initial-scale=1` (WCAG 1.4.4) | S |
| X4 | **P2** Every page and the injected popup load Fira Sans from Google Fonts (`@import`), so each host page the userscript runs on contacts Google, and CSP-strict sites show the fallback anyway; the site imports it protocol-relative (`//fonts…`), which breaks from `file://` | `css/style.styl:3`, `zd-extension/css/zoopdog.styl:3`, `scripts/userscript/popupdict.css:2` | Drop the import from the userscript CSS and use a system stack there; self-host Fira Sans (woff2, 300/800) for the website | S |
| X5 | **P2** No CJK/Nôm font fallback outside nom-ruby: the popup, the website frame and the `-local` diff lists show Hán/Nôm glyphs in `"Fira Sans", sans-serif`; Ext-B Nôm needs a Nôm font. Only `.zd-nom-order-pick` names one (`"Nom Na Tong", "HanaMinB"`), and nom-ruby embeds `Zoopdog Nom Na Tong` | `popupdict.css:24`, `zoopdog-frame.styl #zoopdog-popup-body`, `popupdict-local.css:217,267` | One token `--zd-font-han: "Zoopdog Nom Na Tong", "Nom Na Tong", "Han-Nom Gothic", "BabelStone Han", "HanaMinB", "SimSun-ExtB", serif;` applied to `.zoopdog-cjk-def`, diff `ins/del`, datalist inputs | S |
| X6 | **P2** No `lang` on the site pages (`html` in every `.pug`) - Vietnamese line breaking/hyphenation, screen-reader voice and CJK glyph choice all guess | `index.pug` etc. | `html(lang="vi")` (English pages `lang="en"` with `lang="vi"` spans) | S |
| X7 | **P2** Clickable `div`/`span` controls with no keyboard access or role: dialect toggles `.button`, audio phonemes `span[audio]`; emoji/symbol-only buttons with only `title` (↻ ✕ !? 🔊 ⛔) | `pronunciation.pug`, `homophones.pug`, `pronguide.pug`, `local-modal-build.js:77-90`, `local-explored-tools.js` | Real `<button aria-pressed>`; `aria-label` on every icon button | S |
| X8 | **P3** No focus styles anywhere except modal inputs; no `prefers-reduced-motion` though blocks animate 0.75 s | all CSS | `:focus-visible { outline: 2px solid var(--zd-focus); outline-offset: 2px }`; wrap transitions in `@media (prefers-reduced-motion: no-preference)` | S |

Proposed tokens (one small set shared by the site, the frame and the userscripts; values keep the
brand hue but pass AA on the beige):

```css
:root {
  --zd-bg: #F2ECE1; --zd-surface: #ECE2D0; --zd-surface-2: #fff; --zd-line: #BFB5AF;
  --zd-text: #222; --zd-text-muted: #4a4440;            /* 8.15:1 on bg */
  --zd-teal: #26686c;      /* headings/links on beige 5.45:1; white on it 6.40:1 (was #5BB1B7 2.12:1) */
  --zd-teal-tint: #5BB1B7; /* decoration only (borders, phoneme fills), never text */
  --zd-plum: #8A3C66;      /* on beige 6.12:1, white on it 7.19:1 (was #B6638F 3.45 / 4.06) */
  --zd-blue: #05708F;      /* active toggle, links: 4.80:1 on beige, white on it 5.64:1 */
  --zd-danger: #b3261e; --zd-ok: #1e7a3c; --zd-warn: #7a5400;
  --zd-focus: #0b62d0;
  --zd-font: "Fira Sans", system-ui, -apple-system, "Segoe UI", sans-serif;
  --zd-font-han: "Zoopdog Nom Na Tong", "Nom Na Tong", "Han-Nom Gothic", "BabelStone Han", "HanaMinB", serif;
  --zd-step--1: 12px; --zd-step-0: 14px; --zd-step-1: 16px; --zd-step-2: 20px; --zd-step-3: 28px;
  --zd-space-1: 4px; --zd-space-2: 8px; --zd-space-3: 12px; --zd-space-4: 16px; --zd-space-6: 24px;
  --zd-radius-s: 6px; --zd-radius-m: 10px; --zd-radius-l: 14px;
}
.zd-btn { font: 600 var(--zd-step-0)/1.2 var(--zd-font); padding: 6px 12px; min-height: 32px;
  border-radius: var(--zd-radius-s); border: 1px solid var(--zd-teal); background: #fff; color: var(--zd-teal); }
.zd-btn--primary { background: var(--zd-teal); color: #fff; }
.zd-btn--quiet { border-color: transparent; background: transparent; }
```

Userscripts cannot read page `:root` variables safely (host pages may define the same names), so the
userscript CSS should use the values with a `--zd-` prefix scoped to its own roots
(`#zoopdog-userscript-popup, #zoopdog-userscript-modals, .zd-selection-bar { --zd-…: … }`).

## Website pages (served from the repository root, e.g. `http://tabidots.io/zoopdog/…`)

### `/index.html` (`/`) - `index.pug`, `css/style.styl`

Screenshots: `index/index-1280-normal.png`, `index/index-390-normal.png`.

Works: friendly mascot, bilingual tagline with the Vietnamese first, short page.

| Rank | Finding | Source | Fix | Effort |
| --- | --- | --- | --- | --- |
| P1 | The only call to action is a Chrome Web Store badge for the extension, which no longer exists (AGENTS.md: "There is no browser extension"); the userscripts, the actual product, are not mentioned | `index.pug:20-22` `#chrome-store-badge` | Replace with two cards: "Popup dictionary (userscript)" linking to the release asset/install docs and "Try it on this site" linking to `popupdict.html` | S |
| P1 | `h1.main-header` "Zoopdog" is `#F2ECE1` on `#BFB5AF` (1.71:1): the page title is barely readable | `style.styl` h1.main-header | `background: var(--zd-teal); color: #fff` (6.40:1) | S |
| P2 | `#container` is 500 px wide: on a 390 px phone the tagline and badge are cut off and the page scrolls sideways | `css/style.styl:57-58` #container | `width: min(500px, 100% - 32px)` | S |
| P2 | Nav links `#E3C4D5` on `#B6638F` (2.54:1); the fixed 40 px nav wraps to three lines on a phone and covers the mascot | `style.styl` nav | Tokens; `nav { height:auto; display:flex; flex-wrap:wrap; gap:4px 12px; justify-content:center }` | S |
| P3 | The fixed footer (`© 2017`) sits on top of content on short screens and expands only on `:hover` (unreachable on touch) | `style.styl` footer | Make the footer static at the end of the page; drop the hover-height trick | S |
| P3 | Hover colour transitions only (`a:hover`), no focus state | `style.styl` a | Add `:focus-visible` | S |

### `/popupdict.html` - `popupdict.pug`, `js/popupdict.js`, `css/style.styl`, `css/pace.css`

Screenshots: `popupdict/popupdict-{1280,390}-{loading,normal,error,popup}.png` (states applied exactly as
`renderState()` and the Pace `done` handler do; the page's own script needs IndexedDB, which jsdom lacks).

Works: the sample text is a real, pleasant passage; the dictionary state line (`#dictionary-status`) and
the Retry button exist; the popup shows the pronunciation chips under the headword.

| Rank | Finding | Source | Fix | Effort |
| --- | --- | --- | --- | --- |
| P1 | The demo is mouse-only (`mousemove` on `#textfield`); on a phone nothing happens when the text is tapped, and the page says "Hover over the text" | `js/popupdict.js:327` wireHoverLookup | Also look up on `pointerup`/`click` for touch (the userscript already does this in `popupdict.runtime.js`); word the hint "Hover (or tap) a word" | M |
| P1 | Phone: `#textfield` is 500 px and `#container` 500 px, so the text is cut on the right and the Shift/pin instructions are irrelevant on touch | `style.styl` #container/#textfield | Fluid widths (X2); hide the Shift line on `(hover: none)` | S |
| P2 | Loading state is a 11pt unstyled line plus Pace's thin bar; nothing says how big the download is (the full `vnedict.json`) or that it is a one-time cost | `popupdict.pug` #loading-message, `pace.css` | A card with a determinate progress bar (bytes loaded from the XHR/fetch), "Downloading the dictionary (≈ N MB, once)" | M |
| P2 | Status line and Retry button are unstyled and centred above left-aligned instructions; the error ("Dictionary unavailable. Retry loading the dictionary data.") repeats "Retry" next to a Retry button | `popupdict.pug`, `js/popupdict.js:233` renderState | Style as a status pill (`--zd-danger` text on `#fdecea`) with the button inside; drop the remedy sentence when the button is shown | S |
| P2 | The mascot background image under `#instructions` overlaps the instruction text ("the 📌 icon") | `style.styl` #instructions background | Put the mascot in its own float/flex column or `padding-right: 80px` | S |
| P2 | Popup headword `#5BB1B7` on `#F2ECE1` 2.12:1; POS badge white on `#B6638F` 4.06:1 | `zoopdog-frame.styl` | Tokens `--zd-teal`, `--zd-plum` | S |
| P3 | The dialect `<select>` is unlabeled (text "Show pronunciation in which dialect?" is not a `<label for>`) | `popupdict.pug` | `label(for="dialect-menu")` | S |
| P3 | `alert()` for Safari on load ("not compatible with Safari") is blocking and dated | `js/popupdict.js:279-281` wireDemoPage | Inline notice, or remove if Safari now works | S |

### `/zd-extension/frame.html` (the popup iframe inside `/popupdict.html`) - `zd-extension/frame.pug`, `zoopdog-frame.styl`, `frame.js`

Screenshots: `frame/frame-480-{single,multi,long}.png` (real `renderResults()` with `hạnh phúc`; `hai mươi`,
`ba lê`, `đi` in Sài Gòn with the pin shown; `ta`, `giờ`). Iframe size is `clampDimensions()`:
≤ 340 px tall, 200-700 px wide.

Works: clear headword → pronunciation → senses order; dividers between entries; `zoopdog-headword`
marks senses that belong to another spelling.

| Rank | Finding | Source | Fix | Effort |
| --- | --- | --- | --- | --- |
| P1 | Every Hán/Nôm form is its own bullet: `ta` gives 41 list items, ~35 of them single characters, before the first English sense - the meaning is off-screen in a 340 px frame | `zd-extension/frame.pug:23-29` `{{#each en}}` | Do what the userscript does (`renderDefinitionItems` in `popup-render.js`): group CJK-only senses into one `li.zoopdog-cjk-def` line "些 · 嗟 · 咱 …", English senses first | M |
| P2 | `Ba Lê / ba lê` repeats the same three senses twice (once per spelling) | data shape; `frame.pug` | Collapse identical `def` values across headwords; keep the `zoopdog-headword` label only on real differences | S |
| P2 | The pin icon is a 16pt emoji at `position: fixed; right: 15px` and overlaps a long headword | `zoopdog-frame.styl` #zoopdog-popup-lock-icon | Reserve `padding-right: 28px` on `h1` | S |
| P3 | `h1` is 18pt/800 teal (2.12:1) and `white-space: nowrap`: a long compound pushes the frame to 700 px | `zoopdog-frame.styl` | `--zd-teal`; `white-space: normal; overflow-wrap: anywhere` | S |

### `/pronunciation.html` - `pronunciation.pug`, `js/zd-pron.js`, `css/pronunciation.styl`, `zd-extension/css/zd-pron.styl`

Screenshots: `pronunciation/pronunciation-{1280,390}-{normal,long,empty}.png` (`long` = three dialects
on, names, a quotation and a number).

Works: the colour-coded phoneme chips (short/long vowel, glide, long consonant) are a distinctive idea;
dialect toggles keep at least one on.

| Rank | Finding | Source | Fix | Effort |
| --- | --- | --- | --- | --- |
| P1 | Three dialect columns in a non-wrapping flex row: on a phone the third column is off-screen and each column is ~110 px wide | `pronunciation.styl` #output-row | `flex-wrap: wrap; .block { flex: 1 1 280px }` | S |
| P1 | Column headers `#96CDD1` on `#5BB1B7` (1.42:1) and inactive toggles `#ECE2D0` on `#BFB5AF` (1.57:1) are near-invisible; the active toggle white on `#0685AA` is 4.25:1 | `pronunciation.styl` | Tokens: header `#fff` on `--zd-teal`; inactive toggle `--zd-text-muted` on `--zd-surface` with a 1px `--zd-line` border | S |
| P2 | The phoneme letters are hidden by colouring text the same as its background (`.phonemic-unit { color = background }`) and redrawn by an absolutely positioned white copy; selection/copy and screen readers get the hidden copy, forced-colours mode shows garbage | `zd-pron.styl` .phonemic-unit, .phonemes.blank-bg | Render the letters once with `color:#fff` on the fills; if the second layer is only for the gradient, use `background-clip` | M |
| P2 | Small-capital phoneme letters (ᴄʜ, ᴛʏ, ɴʏ, U+1D00 block) are not in the subset webfont `DejaVuSansMono_latin+latin-ext+cyrillic` although its `unicode-range` claims U+0020-A78C, so they fall back per glyph to another font inside a monospace layout | `zd-extension/css/fonts/fonts.css` | Subset with U+1D00-1D7F and U+02B0-02FF (modifier letters) included, or narrow the `unicode-range` | S |
| P2 | Empty input leaves three empty beige boxes with `&nbsp;` and no hint | `js/zd-pron.js` pronounceMe | Empty state: "Type Vietnamese text above to see its pronunciation" | S |
| P3 | `margin: 0 5px -30px` with the comment "not exactly sure … but it works" creates the overlap between blocks and the footer | `pronunciation.styl` .pron | Remove the negative margin; give `#main` `padding-bottom` for the footer | S |
| P3 | Tone contours are drawn on canvases sized from `getBoundingClientRect()` once; resizing or zooming leaves them misaligned (no `resize` redraw) | `zd-extension/js/zd-pron-drawtones.js:8-11` ToneCanvas | Redraw on `resize` (debounced) or switch to inline SVG | M |

### `/homophones.html` - `homophones.pug`, `js/zd-pron.js` (homophoneMe), same CSS

Screenshots: `homophones/homophones-{1280,390}-{normal,many,single,empty}.png` (`normal` = the default
sentence with Hà Nội and Sài Gòn on: 8 and 179 results; `many` = a name sentence, three dialects).

| Rank | Finding | Source | Fix | Effort |
| --- | --- | --- | --- | --- |
| P1 | 179 results are one unpaginated column 8 700 px tall; results are lower-cased with a space before `?` ("giảm giá là gì ? nguyễn hoàng là ai ?"), so names lose their capitals | `js/zd-pron.js` homophoneMe; `getMultiWordHomophones` output | Show the first 20 with "Show all 179"; keep the input's capitalisation and punctuation spacing when joining | M |
| P1 | Same non-wrapping three-column row as `/pronunciation.html` | `pronunciation.styl` #output-row | Same fix | S |
| P2 | The `.total` badge is absolutely positioned at `top:10px; right:10px` and overlaps the IPA box in narrow columns; white on `#BFB5AF` is 2.01:1 | `pronunciation.styl` .total | Put the count in the column header ("Sài Gòn · 179") | S |
| P2 | "Too many" is a CSS `::after` text ("The number of results is too large to show."), invisible to screen readers and untranslatable | `pronunciation.styl` .warning::after | Real text node from `homophoneMe` | S |
| P3 | Each result is a plain `<p>`; the differing syllables are not marked, so comparing 179 near-identical lines is hard | `js/zd-pron.js` | Wrap syllables that differ from the input in `<mark>` | M |

### `/pronguide.html` - `pronguide.pug`, `zd-extension/js/zd-pronguide.js`

Screenshots: `pronguide/pronguide-{1280,390}-normal-part{1,2}.png`.

Works: thorough, well-structured guide with examples in English and other languages; sticky section nav.

| Rank | Finding | Source | Fix | Effort |
| --- | --- | --- | --- | --- |
| P1 | Phoneme chips are white on `#BFB5AF` (2.01:1); the example highlight is plum on beige | `zd-pron.styl` #legend .single-phoneme | `--zd-text` on `--zd-surface` with a border, or white on `--zd-teal` | S |
| P2 | `#legend` is 600 px fixed; the guide is unusable on a phone | `zd-pron.styl` #legend | `width: min(600px, 100% - 24px)` | S |
| P2 | Audio comes from `upload.wikimedia.org` (`span[audio]`), plays on click of a `span` (no keyboard, no playing state), and fails silently offline | `pronguide.pug`, `zd-pronguide.js` | `<button aria-label="Play ᴄʜ">🔊</button>` with a playing class; host the ten clips with the site | M |
| P3 | The page has its own nav and no link back to the other pages (the main nav opens it in a new tab) | `pronguide.pug`, `includes.pug` `target="_blank"` | Use the shared nav; open in the same tab | S |

## Injected UI (userscripts, on any page `*://*/*`)

### Popup dictionary - `scripts/userscript/popup-result.js`, `popup-render.js`, `popupdict.css`

Screenshots: `popup/popup-{1280,390}-{open,pinned}.png` (VnExpress-like article, `hòa nhạc` hovered).

Works: placement logic avoids viewport edges and foreign fixed overlays; dictionary senses are compact;
CJK senses are grouped into one line (`zoopdog-cjk-def`).

| Rank | Finding | Source | Fix | Effort |
| --- | --- | --- | --- | --- |
| P1 | The non-local popup's "+ Đánh dấu Nôm" button (`.zd-action-btn`) has **no CSS at all**: the host page's button styles (or the UA's grey button) decide how it looks inside the beige card | `popup-nom-review.js:154` emits it; no rule in `popupdict.css` | `#zoopdog-userscript-popup-body .zd-action-btn { all: revert; margin-top: 6px; font: 600 12px/1.2 var(--zd-font); padding: 4px 8px; border-radius: 6px; border: 1px solid var(--zd-teal); background: #fff; color: var(--zd-teal); cursor: pointer }` and a disabled style for "Đã đánh dấu ✓" | S |
| P1 | Host CSS bleeds in: only `box-sizing` is reset; `li`, `ul`, `h1`, `button` inherit page rules such as `li::before` bullets, `h1 { text-transform }`, `ul { list-style:none }` | `popupdict.css:32` | Reset the subtree: `#zoopdog-userscript-popup, #zoopdog-userscript-popup * { all: revert-layer }` is not reliable in userscripts; use explicit resets for `h1, ul, li, button, span` (font, margin, padding, list-style, text-transform, letter-spacing), or render the popup inside a shadow root | M |
| P2 | Headword `#5BB1B7` on `#F2ECE1` (2.12:1), alt headword `#6b8cae` (2.98:1), POS white on `#B6638F` (4.06:1) | `popupdict.css:53,77,88` | Tokens | S |
| P2 | The userscript's `@description` promises "with Zoopdog pronunciation guide" but the popup has no pronunciation (no `pronunciationGuide` in either popup build); the website frame does | `scripts/userscript/popupdict.runtime.js:3` | Either drop the phrase or add the chips (the dialect setting already exists in the site) | S/M |
| P3 | The pin 📌 sits over the first line of a long headword (`position:absolute; right:8px; top:6px`) | `popupdict.css:36` | `h1 { padding-right: 22px }` while locked (`[data-locked] h1`) | S |
| P3 | No `role`/`aria-live` on the popup, so screen-reader users get nothing | `popup-result.js` ResultPopup | `role="tooltip"` and `aria-live="polite"` on the body | S |

### `-local` popup, selection bar and toast - `popupdict-local.css`, `local-selection-bar.js`, `local-modal.js`

Screenshots: `local/local-{1280,390}-{popup,selbar-ok,selbar-slow,toast}.png`.

Works: the server-health chip ("server slow"/"server down") in the selection bar is a good, honest
signal; the toast says when the server goes away and comes back.

| Rank | Finding | Source | Fix | Effort |
| --- | --- | --- | --- | --- |
| P2 | The local action buttons are 9pt with 3×8 px padding: about 20 px tall, below a usable touch size (the review bar already uses 44 px) | `popupdict-local.css:16` .zd-local-btn | `min-height: 32px` desktop, `@media (pointer: coarse) { min-height: 44px }` | S |
| P2 | "server slow" `#7a5400` on `#fff4d6` is fine (6.19:1) but it is only a colour word; the down state has a `title` with the retry time that touch users never see | `local-selection-bar.js:109-114` | Put the time in the text: "server down · retry in 24 s" | S |
| P3 | Toast is bottom-centred over page content with no close and no `role="status"` | `popupdict-local.css:302`, `local-modal.js:124-134` | `role="status" aria-live="polite"`; on phones `bottom: calc(16px + env(safe-area-inset-bottom))` | S |
| P3 | Teal outline buttons (`#2f7c81` text, 4.86:1) use the old palette while the modals they open use the blue system | `popupdict-local.css:16-28` | Use the shared `.zd-btn` | S |

### "Add Chữ Nôm entry" and "Set Chữ Nôm order" modals - `local-modal-build.js`, `local-nom-form.js`, `local-nom-order-form.js`, `local-entry-diff.js`

Screenshots: `local/local-{1280,390}-{nom,nom-preview,nom-error,order,order-preview}.png`.

Works: clear form layout with uppercase field labels, a real diff preview (old/new lines, changed
segments marked, `new`/`locked` badges), a sticky key row in the diff, drag and resize.

| Rank | Finding | Source | Fix | Effort |
| --- | --- | --- | --- | --- |
| P1 | **`hidden` does not hide three blocks**, because author `display` beats the UA `[hidden]{display:none}`: the empty diff list (`.zd-entry-diff-list { display:flex }`, bordered grey box) shows under every form before a preview; the order modal's word chips row (`.zd-nom-order-words { display:flex }`) shows empty; the "Replace the stored spelling…" checkbox row (`.zd-modal label.zd-modal-checkbox-row { display:flex }`) shows for **new** entries too, where it does nothing | `popupdict-local.css:107,128,199,219` vs `local-modal-build.js:81,117`; `local-nom-form.js:27,34` and `local-entry-diff.js:68` set `.hidden` | One rule: `#zoopdog-userscript-modals [hidden] { display: none !important; }` (the file already does this one by one for `.zd-selection-bar`, `.zd-modal-backdrop`, `.zd-toast`, `.zd-explored-tools`: lines 41, 63, 318, 342) | S |
| P2 | The modal has no backdrop (`pointer-events:none`, transparent) and no `role="dialog"`, `aria-modal`, `aria-labelledby`; focus is not moved into it or trapped, Escape is the only way back | `local-modal-build.js:64,111,143`, `popupdict-local.css:53` | `role="dialog" aria-modal="true" aria-labelledby=<title id>`; focus the first empty field on open, return focus on close; optional `background: rgba(0,0,0,.18)` (keep `pointer-events:none` on it if the page must stay usable) | S |
| P2 | On a 390 px phone the modal is `max-width: 90vw` but `min-width: 336px` plus 26 px side padding; the Notes row (input + ↻ ✕ !? buttons) and the diff list (`min-width: min(480px, 78vw)`) leave the input ~150 px wide | `popupdict-local.css:71,226` | `@media (max-width: 480px) { .zd-modal { min-width: 0; width: calc(100vw - 16px); padding: 16px } .zd-entry-diff-list { min-width: 0 } }`; move ✕ and !? into a small "…" menu | S |
| P2 | "Copy" buttons in the Refresh-all list are unstyled native buttons next to styled field buttons | `popupdict-local.css:325` .zd-notes-all-copy | Reuse `.zd-field-button` sizing | S |
| P2 | Hán/Nôm in the diff lines and inputs use the host/UA font: Ext-B renderings (𢝙) are tofu on systems without a Nôm font; only the order pick input names Nom Na Tong | `popupdict-local.css:217,267` | `--zd-font-han` on `.zd-entry-diff-list ins, del`, `#…-nom`, datalist inputs (X5) | S |
| P3 | The Nôm explanation line `#zoopdog-nom-explain` is green `#1a8a3c` on the `#fbfbfc` card (4.28:1) | `popupdict-local.css:328` | `#1e7a3c` (5.0:1) | S |
| P3 | Error status sits between the fields and the buttons but the Save button stays enabled with no inline field error | `local-modal.js:235` (`zoopdog-nom-form-status`) | Mark the field (`aria-invalid`), keep the status `role="alert"` | S |

### Explored-site highlights and blacklist modal (search pages) - `local-explored-highlight.js`, `local-explored-tools.js`

Screenshots: `explored/explored-{1280,390}-{results,blacklist}.png` (mock Google results; colours/labels
from the mock `/v1/explored-sites/match`).

Works: whole result blocks are tinted, AI chips get `multiply` + outline so their text stays readable.

| Rank | Finding | Source | Fix | Effort |
| --- | --- | --- | --- | --- |
| P2 | The meaning of a colour is only in `title` (hover), so touch users and screen readers never learn "explored / partly / blacklisted"; colour alone carries state | `local-explored-highlight.js:159` (`block.title = entry.label`) | Add a small text badge in the inline tools ("✓ explored", "partly", "blacklisted") with `aria-label` | S |
| P2 | The inline ↻ / ⛔ buttons (11 px, `padding: 0 5px`) are ~16 px tall | `popupdict-local.css:351` | `min-height: 24px; min-width: 24px` (WCAG 2.5.8), 44 px on coarse pointers | S |
| P3 | Colours come from the server unchecked; a dark colour would make result text unreadable | `zooPaintExplored` | Clamp lightness on the client (mix with white 80%) or document a palette in the server contract | S |
| P3 | The inline tools follow the title link inside the `<a>` (text-decoration off), so on Google's block `h3` they fall onto their own line in this mock - confirm on the live page | `local-explored-tools.js` | Check live; if it wraps, absolutely position them at the title's end | S |

### Nôm review bar and export panel (non-local build) - `popup-nom-review.js`, `popupdict.css:105-143`

Screenshots: `review/review-{1280,390}-{selbar,selbar-collapsed}.png` (article selection "Nhà hát Lớn"),
`review/review-{1280,390}-{export,export-error}.png` (on `http://127.0.0.1:8770/control`).

Works: 44 px touch targets, collapse toggle, "Đã đánh dấu ✓" feedback, failure keeps the queue.

| Rank | Finding | Source | Fix | Effort |
| --- | --- | --- | --- | --- |
| P2 | Styles live in `style.cssText` strings (dark `#1f1f24` theme) while the popup is beige: two looks for one feature | `popup-nom-review.js:233-265,372` | Move to CSS classes in `popupdict.css` and use the tokens | S |
| P2 | Export panel: the list of contexts is unbounded; with 50 queued words the Export button is far below the fold | `popup-nom-review.js:250` | `max-height: 50vh; overflow:auto` on the list, the button first or sticky | S |
| P3 | The `−`/`＋` toggle uses a full-width plus (U+FF0B) next to an ASCII minus, so the two states differ in width | `popup-nom-review.js:460-467` | Use `−`/`+` or chevrons with `aria-expanded` (already set) | S |

### nom-ruby layer - `scripts/userscript/nom-ruby.runtime.js` (`rubyCss`), `overlay-labels.js`

Screenshots: `nomruby/nomruby-{1280,390}-article.png` (125 rubies on the article; ruby drawn by a
render-only shim; Ext-B glyphs are tofu here only because this machine has no Nôm font).

Works: readings are small and coloured, so the Vietnamese stays dominant; compounds get one ruby.

| Rank | Finding | Source | Fix | Effort |
| --- | --- | --- | --- | --- |
| P2 | `rt` colour is fixed `#B6638F`: 4.06:1 on white at 0.65 em (small text needs 4.5), 1.84:1 on a dark red site header, invisible on dark pages | `nom-ruby.runtime.js` rubyCss | `color: color-mix(in srgb, currentColor 70%, #B6638F)` so it follows the host text colour, or a `@media (prefers-color-scheme: dark)` variant `#e3a6c6` | S |
| P2 | Site chrome (nav, captions, buttons) is annotated as well as the article, which adds a second line to every nav item | scan scope | Skip `nav, header, footer, button, [role=navigation]` by default, opt-in per site | S |
| P3 | `font-size: 0.65em` on a 13 px meta line gives ~8.5 px glyphs that are unreadable for complex Nôm | rubyCss | `font-size: max(0.65em, 10px)` | S |

### cjk-ruby layer - `scripts/userscript/cjk-ruby.runtime.js` (`STYLE`)

Screenshots: `cjkruby/cjkruby-{1280,390}-article.png` (Traditional Chinese article with Jyutping; one
Japanese line with katakana English and kanji readings; the to-jyutping `@require` stubbed with real
readings; ruby drawn by the shim).

| Rank | Finding | Source | Fix | Effort |
| --- | --- | --- | --- | --- |
| P2 | A whole run of hanzi gets one label (`gam1 maan5 hei3 wan1 haa6 gong3` over 今晚氣溫下降), so `ruby-align: space-around` spreads the six characters far apart and the reader cannot see which syllable belongs to which character | `cjk-ruby.runtime.js:331-337`; `maxRun` splitting exists only as a per-site fix (lines 102-157) | One ruby per character for Chinese (or per word from the segmenter), keep runs only for Japanese okurigana | M |
| P2 | `*:has(> ruby.zd-cjk-ruby) { line-height: 2.1 !important }` (2.7 stacked) overrides every host line-height, which breaks fixed-height UI (buttons, tabs) on app pages | `cjk-ruby.runtime.js:331-332` | Scope to text blocks (`p, li, dd, td, h1-h6, blockquote`) and skip elements with a set `height` | S |
| P3 | Labels have no colour: they compete with the base text; nom-ruby uses plum | STYLE | `.zd-cjk-rt { color: var(--zd-plum); opacity: .9 }` | S |

## Implementation order

1. **`[hidden]` fix in the local modals** (one CSS line, P1, all modal users) - S.
2. **Style `.zd-action-btn` and reset host CSS inside the popup** (P1, every page the popup runs on) - S/M.
3. **Contrast tokens** applied to `colors.styl`, `zoopdog-frame.styl`, `zd-pron.styl`, `popupdict.css` (X1) - M.
4. **Viewport meta and fluid widths** on the site (X2, X3; `/pronunciation.html` and `/homophones.html`
   columns wrap) - M.
5. **Index page call to action** pointing at the userscripts instead of the dead extension - S.
6. **Website frame groups CJK senses** like the userscript - M.
7. Han/Nôm font stack token everywhere (X5), drop the Google Fonts import from the userscript (X4) - S.
8. Touch: tap lookup on `/popupdict.html`, 32/44 px local buttons, explored badges with text - M.
9. Homophones paging/capitalisation; pronunciation empty states; frame/ popup a11y roles; modal dialog
   semantics; reduced motion and focus styles - S each.
10. Ruby polish (nom-ruby colour/scope, cjk-ruby per-character labels and scoped line-height) - M.
