# Visual effects brainstorm (2026-12-17, evening)

## The request and the rules

The owner wrote on 2026-12-17: "pull 3 repos and brainstorm add more styles for all pages. not limited to
current patterns. we can add more innovations for visual affects."

The earlier rounds changed palettes (`docs/2026-12-16-ui-styles.md`) and arrangements
(`docs/2026-12-17-display-styles.md`, built as Conversation, Ledger, Split and Deck behind the Look picker,
`docs/look.md`). This round is about **effects and materials**: depth, texture, light, typography and
motion. New looks go into the same picker; nothing else changes.

Still binding:

- "The layout cn be changed e.g. Button display but the ui elements cannot" (2026-12-16): same controls,
  inputs, links, labels and text; nothing hidden, also not until hover; DOM and focus order unchanged.
  Decorative pseudo-elements (`content: ""`) and backgrounds are fine. An idea that needs a new control is
  **Needs owner OK**.
- Light only (2026-12-14): no `prefers-color-scheme` rules, no dark set.
- The userscript views keep Classic (no answer yet on a userscript Look menu, `docs/TODO.md`).
- Classic and the four existing looks stay exactly as they are.

zoopdog has no owner commit since 2026-12-14 (`git log`); the newest owner code is in the other two
repositories (book-translator's Look and View registries), whose mechanism zoopdog's picker already copies.

## Constraints that shape every effect

| Constraint | Consequence here |
| --- | --- |
| Text contrast 4.5:1 against the *effective* background | Glass text sits on a tint of at least 76 % white; the test composites the tint over every aurora stop and over the solid fallback. Textures (grain, eggshell) darken the page by at most 7 %; the test checks muted text on the darkened page. |
| Diacritics, CJK and Han-Nôm stay legible | No text shadows, no blur on text, no letter-spacing on Vietnamese runs, no gradients clipped into text. Calligraphic or serif faces only from local font stacks, and never on the phoneme chips (their font is the guide's own). |
| The tone canvases (`zd-pron-drawtones.js`) | They read the word's height with `getBoundingClientRect()`. So no `scale()` or `rotate()` on anything that holds a `.zoopdog-word` (output blocks, popup, notation examples); only `translate` and `opacity` in entrance motion there, and only on elements that do not re-render. |
| The generators re-render on every input (debounced 100 ms, `js/zd-pron.js`) | No entrance animation on `#output-row` children: they would replay on each keystroke. Motion there is limited to press depth and focus glow (transitions). |
| Performance on a small Mac and phones | No fonts or images from the network (textures are inline SVG data URIs, rasterised once); `backdrop-filter` only on the nav and a handful of large surfaces (never on list items); at most one soft shadow pair per large card, none on homophone rows or senses; no JS. |
| Motion | CSS only, under 0.6 s, `transform` and `opacity` (plus one `background-position` sweep), every animation and transition switched off under `prefers-reduced-motion: reduce`. Scroll-driven reveals only inside `@supports (animation-timeline: view())`, so other browsers show the page still. |
| Test rule: no `:hover` | Depth is shown on press (`:active`) and on keyboard focus (`:focus-visible`), never hover-only. |

## Pages

The website pages and the popup frame (the userscript views keep Classic):

| # | Page | What is on it |
| --- | --- | --- |
| 1 | `/pronunciation.html` | nav, textarea, three dialect switches, three dialect blocks (heading + lines of phoneme chips with tone canvases), footer |
| 2 | `/homophones.html` | the same, each block with a count, an IPA line, homophone rows and a "Show all N" button |
| 3 | `/pronguide.html` | section nav, four sections: heading, note, `dt` symbol chips (some with audio), `dd` description with highlighted example words |
| 4 | `/index.html` | logo, Vietnamese tagline, title, English tagline, two start links (one primary) |
| 5 | `/popupdict.html` | loading message, dictionary status line (loading / ready / stale / unavailable), retry, how-to lines with a dialect menu, the sample text, credit |
| 6 | popup frame | per entry: headword heading, pronunciation chips, a list of senses (POS badge, CJK sense) |

## Ideas per page

Value / effort: H, M, L. Status: **Implemented (sha)**, **Proposed** (not built), **Needs owner OK**.

### 1. `/pronunciation.html`

| # | Effect | How it maps onto existing elements | Readability / perf | Value / effort | Status |
| --- | --- | --- | --- | --- | --- |
| 1a | Frosted glass over an aurora mesh | page background = four radial gradients from tokens; the textarea and each dialect block become glass panes (`backdrop-filter: blur(14px) saturate(1.3)`, 76 % white tint, solid fallback without support); the nav is a glass bar | text on >= 76 % white: checked against every aurora stop; 4 blurred surfaces + nav | H / M | Implemented (`4d60987`, Glass) |
| 1b | Notebook page | the textarea is a ruled notebook page: lines from a `repeating-linear-gradient` locked to the text's line height, a red margin rule, `background-attachment: local` so the lines scroll with the text | lines are 1 px at 35 % strength under the text baseline, never through glyphs | H / S | Implemented (`4d60987`, Paper) |
| 1c | Layered paper with tape | each dialect block is a sheet of paper with a two-layer soft shadow and a strip of translucent washi tape (`::before`) over its heading | no rotation (tone canvases); one shadow per block | M / S | Implemented (`4d60987`, Paper) |
| 1d | Lacquer panels | dialect headings become deep lacquer plaques with gold-leaf text and a gold hairline; blocks sit on an ivory eggshell ground with a faint crackle texture | gold on lacquer 8.9:1; texture <= 5 % | M / S | Implemented (`4d60987`, Lacquer) |
| 1e | Newspaper columns | the three dialects are columns of a front page, separated by column rules; headings are small-caps kickers over a heavy rule; the input is the lead paragraph in a serif | serif only for English UI text and the input, never on chips | M / S | Implemented (`4d60987`, Press) |
| 1f | Press depth | dialect switches sink 1 px with an inner shadow when pressed (`:active`), glow when focused | transition 120 ms, off under reduced motion | M / S | Implemented (`4d60987`, all four) |
| 1g | Kinetic heading: the dialect names sweep in when a dialect is switched on | `.block.on h1` animation | replays when JS re-adds `.on`; JS already fades the block, so the two would fight | L / S | Proposed (not built: conflicts with growIn) |

### 2. `/homophones.html`

| # | Effect | How it maps | Readability / perf | Value / effort | Status |
| --- | --- | --- | --- | --- | --- |
| 2a | Glass tiles | blocks are glass panes; the IPA line is a stronger glass chip; homophone rows are plain (no blur on rows) | rows on the block's tint | H / S | Implemented (`4d60987`, Glass) |
| 2b | Sticky-note wall | homophones become small flat notes in washi colours (flat fill + darker bottom edge, no shadow per note) | text on note tint >= 4.5:1; up to 20 notes, no per-item shadow | M / S | Implemented (`4d60987`, Paper) |
| 2c | Classified ads | in Press, each dialect is a column of classifieds: a hairline under every homophone, the count as a dateline, the IPA as a boxed headline | no columns inside the 1/3-wide blocks (too narrow at 1280) | M / S | Implemented (`4d60987`, Press) |
| 2d | Gold-leaf rules | in Lacquer, homophone rows are separated by gold hairlines; the IPA is a lacquer plaque | — | M / S | Implemented (`4d60987`, Lacquer) |
| 2e | Shimmer while computing | a progress shimmer while homophones compute | no such loading state exists (computation is synchronous); it would need a new state | L / M | Proposed (no state to hook) |

### 3. `/pronguide.html` (notation guide)

| # | Effect | How it maps | Readability / perf | Value / effort | Status |
| --- | --- | --- | --- | --- | --- |
| 3a | Scroll-driven reveal | each `dt` / `dd` rises 12 px and fades in as it enters the viewport (`animation-timeline: view()`, range entry 0-60 %) inside `@supports`; still elsewhere | translate + opacity only; fully visible once entered; off under reduced motion | H / S | Implemented (`4d60987`, Glass, Paper) |
| 3b | Editorial: drop cap and rules | each section note opens with a raised initial (`::first-letter`), dropped three lines with `initial-letter` where the browser has it (no float, `c653d76`), section headings are newspaper heads between a thick and a thin rule, `dt` symbols sit in a narrow margin column | the drop cap is the note's own letter, not new text | H / S | Implemented (`4d60987`, Press) |
| 3c | Index cards with tape | each `dt`+`dd` pair reads as an index card (paper, one shadow on the `dl`), the section heading is a washi-tape label | — | M / S | Implemented (`4d60987`, Paper) |
| 3d | Lacquer box | sections are ivory boxes with a lacquer heading plaque and gold corner brackets (two `::before`/`::after` borders) | decoration only | M / S | Implemented (`4d60987`, Lacquer) |
| 3e | Calligraphic headings | section headings in a brush-style face | needs a web font (network) or a local brush font most machines lack | L / M | Proposed (no local font) |
| 3f | Isometric symbol keys | phoneme chips as 3D keycaps | changes the chips' semantic look (owner's guide colours) | L / M | Proposed (semantic chips keep Classic) |

### 4. `/index.html`

| # | Effect | How it maps | Readability / perf | Value / effort | Status |
| --- | --- | --- | --- | --- | --- |
| 4a | Aurora hero + glass bento | the container is a glass panel on the aurora; the two start links are bento tiles (primary larger and tinted); entrance stagger (title, taglines, tiles, 60 ms apart) | static page: the stagger plays once | H / S | Implemented (`4d60987`, Glass) |
| 4b | Front page masthead | the title is a masthead between double rules, the Vietnamese tagline a dateline, the English tagline an italic standfirst (a drop cap on a one-line standfirst looked wrong in the renders, `c653d76`), the two links two article teasers split by a column rule | — | H / S | Implemented (`4d60987`, Press) |
| 4c | Scrapbook | the container is a sheet of paper with tape; the two start links are polaroid-style cards, each tilted 1° (no words with canvases on this page) | tilt <= 1.2°: text stays crisp | M / S | Implemented (`4d60987`, Paper) |
| 4d | Lacquer box lid | the container is a lacquer box: ivory panel, lacquer title plaque, gold inlay border, gold-leaf sweep across the title rule once on load | sweep 0.6 s, once; off under reduced motion | M / S | Implemented (`4d60987`, Lacquer) |
| 4e | Holographic primary link | an iridescent foil edge on the primary link | conic gradient border, decoration only | M / S | Implemented (`4d60987`, Glass: foil edge) |

### 5. `/popupdict.html` demo

| # | Effect | How it maps | Readability / perf | Value / effort | Status |
| --- | --- | --- | --- | --- | --- |
| 5a | Loading shimmer | the status line while the dictionary is checked (no `data-state` yet) gets a light sweep; ready, stale and unavailable keep their semantic colours | sweep is a background-position animation on one pill; off under reduced motion | H / S | Implemented (`4d60987`, all four) |
| 5b | Reading surfaces | the sample text is the material's best reading surface: glass pane / notebook paper / lacquered ivory tablet / newsprint column (narrower measure, serif) | the highlighter reads ranges, not styles; no `::first-letter` on the contentEditable text | H / S | Implemented (`4d60987`, all four) |
| 5c | Instructions as a note pinned to the page | Paper: the how-to lines are a sticky note with tape | — | M / S | Implemented (`4d60987`, Paper) |
| 5d | Drop cap on the sample text | `::first-letter` on `#textfield` | could disturb caret and hit-testing in the contentEditable text the popup reads | L / S | Proposed (risk to the popup) |

### 6. Popup frame

| # | Effect | How it maps | Readability / perf | Value / effort | Status |
| --- | --- | --- | --- | --- | --- |
| 6a | Senses stagger in | each sense rises 4 px and fades in, 30 ms apart (the first eight), once per popup | the frame re-renders per lookup, which is exactly when it should play; translate only, no chips moved | H / S | Implemented (`4d60987`, Glass, Paper) |
| 6b | Glass card | the frame body is a glass card on a pale aurora (the frame has its own page, so the aurora is its own background) | blur on one surface | M / S | Implemented (`4d60987`, Glass) |
| 6c | Paper slip / index card | the entry is an index card with a red top rule and blue ruled lines under the senses | lines between senses only | M / S | Implemented (`4d60987`, Paper) |
| 6d | Lacquer plaque headword | the headword is a lacquer plaque; Han-Nôm senses sit on a gold-edged ivory tile in a serif CJK stack | CJK size unchanged | M / S | Implemented (`4d60987`, Lacquer) |
| 6e | Dictionary entry in newsprint | headword in bold serif, POS in small caps, senses as a run-in paragraph separated by bullets | run-in would change list semantics visually but keep DOM; kept as rows for scanning | M / S | Implemented (`4d60987`, Press, as rows with hairlines) |

### Userscript views (stay Classic)

| # | Effect | Status |
| --- | --- | --- |
| 7a | Glass popup over the host page (the popup floats over arbitrary sites: blur would make it readable on busy pages) | Needs owner OK (userscript Look menu, `docs/TODO.md`) |
| 7b | Paper modals for "Add / Update Chữ Nôm entry" (form as a ruled sheet) | Needs owner OK (same) |
| 7c | Lacquer Nôm review bar | Needs owner OK (same) |

### Other directions considered and not built

| Idea | Why not now | Status |
| --- | --- | --- |
| Blueprint (light: white lines on pale blue grid) | overlaps Split's palette; grid lines under phoneme chips add noise | Proposed |
| Risograph duotone (two-ink overprint, offset misregistration) | misregistered shadows on Vietnamese text blur diacritics; only safe on headings | Proposed |
| Neumorphic light | the 3:1 UI-boundary rule fails for soft extruded edges without a border | Proposed |
| Brutalist light | fits the owner's tools badly (learners' pages); low value | Proposed |
| Typewriter | needs a monospaced face for Vietnamese; the local mono stacks lack good diacritics on some machines | Proposed |
| Clay / soft 3D | close to Paper with heavier shadows; costs shadows on lists | Proposed |
| View Transitions between looks | a Look change is a script change of one attribute; wrapping it in `startViewTransition` changes JS behaviour | Needs owner OK |
| Theme toggle for motion ("Motion: on / off") | a new control | Needs owner OK |

## The looks built

Four new looks in the site picker, each covering the five site pages and the popup frame. Each is one
token block in `css/look.styl` plus `css/look-<id>.styl`; the effects share one reduced-motion block.

| id | Label | Material / effects | Cost |
| --- | --- | --- | --- |
| `glass` | Glass | aurora mesh page (four radial gradients), frosted nav and panes with a solid fallback, conic foil edge on the primary start link, focus glow, press depth, index entrance stagger, notation-guide scroll reveal, frame senses stagger, loading shimmer | `backdrop-filter` on the nav and at most four large panes per page (pronunciation and homophones: the input and three blocks; notation guide: the four section lists; index: the panel; demo: the how-to box and the sample text), never on rows; the aurora scrolls with the page (no `background-attachment: fixed`, which repaints on scroll) |
| `paper` | Paper | grain-textured desk (inline SVG noise, 6 % ink), paper sheets with a two-layer shadow, washi tape strips, notebook-ruled textarea with a margin rule, sticky-note homophones, polaroid start links with a 1° tilt, index-card notation entries, scroll reveal, frame senses stagger, loading shimmer | one SVG raster for the grain; one shadow pair per sheet; none on notes |
| `lacquer` | Lacquer | sơn mài-inspired, light: ivory eggshell ground with a faint crackle texture, deep lacquer plaques with gold-leaf text for headings, gold hairlines and inlay borders, one gold-leaf sweep on the index title rule, serif CJK stack for Han-Nôm senses, loading shimmer | one SVG raster; plaques are flat fills |
| `press` | Press | newsprint: masthead between double rules, small-caps kickers, column rules between dialect columns, classified-ad homophone rows, a drop cap on the notation notes, serif reading stack, loading shimmer | no textures, no blur, no shadows: the cheapest look |

Ratios and test coverage: `test/look-styles.test.js` (tokens incl. glass composites and texture
darkening, reduced motion, keyframes end visible, no network `url()`), plus the existing element / order
checks that run for every registered look.

## Renders and what the renderer cannot show

Renders of Classic and the four looks at 1280 and 390 px (the frame at 480 and 390) for the five site
pages, the demo page while the dictionary loads, and the popup frame, with contact sheets (Classic beside
the look) under `/mnt/project-files/visual-review/effects-2026-12-17/zoopdog/` (`<look>-sheet.png`,
`picker_render.py`, `check-results.md`). The renderer is WeasyPrint on jsdom snapshots, not a browser:

| Effect | What the renders show instead |
| --- | --- |
| `backdrop-filter` (Glass) | the solid `--surface` fallback; the frosted state is checked by the contrast test only |
| animations (all looks) | the end state (WeasyPrint does not animate); the end state is also the reduced-motion state |
| scroll reveal (`animation-timeline`) | nothing (inside `@supports`), so the rows are still, as in browsers without it |
| SVG noise textures (Paper, Lacquer) | not drawn (no SVG filters); the page shows `--bg` |
| conic foil edge (Glass) | not drawn |
| the gold rule's sized gradient (Lacquer) | a render-only border in its place (WeasyPrint paints the sized gradient over the whole plaque) |
| repeating ruled lines (Paper) | drawn at irregular intervals (a WeasyPrint gradient bug, reproduced on a bare page); the CSS period equals the line height |
| `initial-letter` (Press) | the raised-initial fallback |
| a floated `::first-letter` (Press index at 390 px, before `c653d76`) | crashed WeasyPrint; the float is gone from the CSS since |

## Status

| Page | Ideas | Implemented | Proposed | Needs owner OK |
| --- | --- | --- | --- | --- |
| 1 `/pronunciation.html` | 7 | 6 | 1 | 0 |
| 2 `/homophones.html` | 5 | 4 | 1 | 0 |
| 3 `/pronguide.html` | 6 | 4 | 2 | 0 |
| 4 `/index.html` | 5 | 5 | 0 | 0 |
| 5 `/popupdict.html` | 4 | 3 | 1 | 0 |
| 6 popup frame | 5 | 5 | 0 | 0 |
| userscript views | 3 | 0 | 0 | 3 |
| other directions | 8 | 0 | 6 | 2 |
| **Total** | **43** | **27** | **11** | **5** |

The needs-owner items are in `docs/TODO.md` (visual effects round).
