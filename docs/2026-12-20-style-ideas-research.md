# Style ideas from research (2026-12-20; the pick is built; later rounds 2026-12-23 and 2026-12-26)

Owner, 2026-12-20: "brainstorm more styles, maybe search github/ gitlab/ online for more hints?" Standing rules:
"Remember always make decisions for me no need ask again" (so this doc picks one), light mode only.

**Status (2026-12-20, evening): the pick (D1 Tone staff + D2 Tone atlas) is built** as section 4 says, with the
deviations in "Changed during build" at the end: `1db84cb` and `5687286` (tone staff), `1f8cfd7` (Tones tile).
Owner, after the picks were announced: "impl all of them carefully". The other 13 ideas are built in two batches,
both done; the table below is the status per idea, and "Changed during build (batch 1)" and "(batch 2)" at the end
say what differs from each idea as written.

| Idea | Shipped as | Status |
| --- | --- | --- |
| T1 Specimen | Look `specimen` | Built `3d8e422` |
| T2 Interlinear ruby | Classic change, nom-ruby and cjk-ruby userscripts (CSS only) | Built `5fc71b6` |
| T3 Exhibit | Look `exhibit` | Built `0c3101b` |
| T4 Fluid type | Classic change (`clamp()`; desktop sizes unchanged) | Built `9759452` |
| C1 Đông Hồ | Look `dongho` (menu label "Đông Hồ") | Built `3696326` |
| C2 Tone hues | Part of the Specimen look (tone bars under the words) | Built `3d8e422` (with T1) |
| C3 Pattern-coded phonemes | Classic change, everywhere the chips are (switch `$phoneme-cues`) | Built `b0f5a95`, `4f04c36` |
| L1 Intrinsic dialect columns | Classic change (switch `$dialect-switcher`; Classic only) | Built `ee935e6` |
| L2 North to south | Look `northsouth` (menu label "North to south") | Built `ed30019` |
| M1 Look morph | `zd-look.js` (`zdLook.morph`), every site page | Built `ab93caf` |
| M2 Guide progress | Classic change on the notation guide (CSS only, gated) | Built `cbc56e5` |
| D1 Tone staff | Classic change (gated) | Built `1db84cb`, `5687286` |
| D2 Tone atlas | Workspace tile | Built `1f8cfd7` |
| D3 Joined tone letters | Test-only: already true (see batch 2 below) | Built as guards `7d54d81` |
| A1 Calm reading | Look `calm` (menu label "Calm reading") | Built `6e608ab` |
| P1 Chunky | Look `chunky` | Built `20a86b6` |

This doc began as a plan; nothing in the code changed with the research itself. Every idea below is an idea taken
from a source we read; no code or asset is copied. Where a source's licence matters (code, fonts, data), it is
named in the Sources list.

## 1. What exists (so the gap is visible)

| Layer | What it is | Where |
| --- | --- | --- |
| Classic | The site's own design, refined 2026-12-18: warm paper neutrals, teal accent, plum brand, 1.2 type scale, tokens in `css/design.styl` | `docs/2026-12-18-aesthetic-pass.md` |
| Arrangement looks | Conversation, Ledger, Split, Deck: same elements, different page kind | `docs/2026-12-17-display-styles.md`, `docs/look.md` |
| Material looks | Glass, Paper, Lacquer (sơn mài), Press (newsprint): depth, texture, type, a little motion | `docs/2026-12-17-visual-effects.md`, `docs/look.md` |
| Free layout | The Workspace board (`workspace.html`): tiles, presets, tabs in a tile, drag, Find palette, named layouts, Text A / B | `docs/2026-12-19-free-layout-shell-plan.md` |
| Userscripts | Popup, `-local` bar / forms, nom-ruby, cjk-ruby: Classic only (no settings surface) | `docs/look.md` |
| Rejected before | Blueprint, Risograph, Neumorphic, Brutalist, Typewriter, Clay; View Transitions and a Motion toggle "need owner OK" | `docs/2026-12-17-visual-effects.md` |

The gap: every round so far restyled the **chrome** (nav, panes, buttons, cards). None changed how zoopdog's own
content is drawn: the tone contours, the IPA tone letters, the Nôm / Hán ruby, the dialect comparison. That content
is what learners look at, and it is where the phonetics and CJK sources below have the most to offer.

Facts checked in the code for this plan:

- The engine already writes tones as Chao tone letters: `tones` in `zd-extension/js/zd-pron-data.js` (for example
  hỏi: Hà Nội `˧˩̰_`, Quảng Nam `˧˩˦`, Sài Gòn `˨˩˦`), each `.zoopdog-word` carries it as `tone="…"`, and
  `drawTone` in `zd-pron-drawtones.js` maps the letters to five levels (`levels`). The canvas colours are fixed hex
  (`colors`, top of that file).
- The shipped `zd-extension/css/fonts/CharisSIL-R.woff` is Charis SIL **5.000** (OFL). Its GSUB table has `ccmp`,
  `liga`, `smcp`, `ss01/04/05/06` and many `cvNN` features; its name table lists "Vietnamese-style diacritics" and
  "Tone numbers" among the feature names. Which `cvNN` tag is the Vietnamese one, and whether this version joins
  tone letters into one contour glyph, is **[ASSUMPTION] to confirm with a render** before any idea relies on it.
- nom-ruby sets `ruby-position: over` and a `rubyCss` block (`scripts/userscript/nom-ruby.runtime.js`); cjk-ruby
  colours `rt` plum `#8A3C66` and stacks two rubies (`cjk-ruby.runtime.js`).

## 2. Ideas (15)

Fit columns: **Light** = light only; **Local** = no network font / CDN (file:// works); **Keeps** = a Look keeps
every element (`docs/look.md` rules), a Workspace widget may add a tile. Effort: S one round, M two to three,
L four or more. Sources are numbered as in section 5.

### Typography-led

| # | Name | What it looks like | Pages / views | Hint from | Fit | Effort | Risk |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | **Specimen** (Look) | The typed text as a large display line in the local Charis with Vietnamese-style diacritics (marks side by side, not stacked); dialect readings as specimen rows under their own headings; notation symbols as an even glyph grid | all five site pages, frame | 20, 21, 22 | Light, Local (Charis shipped), Keeps | M | Charis 5.000 feature tag unconfirmed; IPA and notation keep DejaVu |
| T2 | **Interlinear ruby** (Classic change, userscripts) | nom-ruby / cjk-ruby follow the W3C ruby rules: `rt` at half the base size, `ruby-align: space-around` for multi-syllable groups, line height grows only on lines that carry ruby, plum `rt` with a thin paper halo over busy host pages | nom-ruby, cjk-ruby on any site | 14, 15, 16, 17, 18, 19 | Light, Local, Keeps (CSS only) | S | Host page CSS; `ruby-align` needs Chrome 128+, Safari 18.2+, Firefox |
| T3 | **Exhibit** (Look) | Museum-label hierarchy: dialect name as a label title, the reading as body, credits as a small tombstone line; index as wall text; flush left, wide margins, hairline under each title | all site pages, frame | 23, 33 | Light, Local, Keeps | M | Close to Press; must stay sans and airy to differ |
| T4 | **Fluid type** (Classic change) | Headings and the typed text scale smoothly from phone to desktop (`clamp()`, 1.2 ratio at 360 px to 1.25 at 1240 px); controls keep fixed "productive" sizes | all site pages, Workspace | 34, 33 | Light, Local, Keeps | S | `test/aesthetic-pass.test.js` pins fixed sizes; update the pins |

### Colour / material

| # | Name | What it looks like | Pages / views | Hint from | Fit | Effort | Risk |
| --- | --- | --- | --- | --- | --- | --- | --- |
| C1 | **Đông Hồ** (Look) | Giấy điệp page (warm off-white with a faint shell sparkle, ≤ 5 % ink), flat woodblock inks: charcoal text, earth-red headings, ochre and leaf-green blocks under headings, thick printed outlines; a 1 px offset second outline on headings only (never on text) | all site pages, frame | 24, 25 | Light, Local (inline SVG / gradients), Keeps | M | Yellow fails as text colour: use it only as a fill under ink; sparkle must stay under 5 % behind diacritics |
| C2 | **Tone hues** (option inside a look) | Each tone gets one hue on an OKLCH wheel at equal lightness, used only for the source word's underline; tones that merge in a dialect (Quảng Nam and Sài Gòn hỏi / ngã, both `˧˩˦` / `˨˩˦`) share a hue by themselves, since the rule selects on the `tone` value | pronunciation, homophones, Reading tile | 26, 27, 28 | Light, Local, Keeps; semantic chip colours untouched | M | Six hues are hard for colour-blind readers: pair with a dash pattern; selectors per dialect value |
| C3 | **Pattern-coded phonemes** (Classic change) | The phoneme chips keep their fills and get a second cue at their bottom edge (dots for glide, a double rule for long vowel / consonant), so the encoding no longer rests on hue alone | pronunciation, homophones, frame, Reading tile | 40, 42, 38 | Light, Local, Keeps | S | Patterns must sit outside the letters to keep 4.5:1 |

### Layout / composition

| # | Name | What it looks like | Pages / views | Hint from | Fit | Effort | Risk |
| --- | --- | --- | --- | --- | --- | --- | --- |
| L1 | **Intrinsic dialect columns** (Classic change) | The three dialect blocks go from three columns to one by the width of their container (the Switcher pattern), not by the 700 px viewport, so the same rule is right inside a Workspace tile | pronunciation, homophones, Reading / Homophones tiles | 31 | Light, Local, Keeps | S | Phone tests that assume the 700 px breakpoint |
| L2 | **North to south** (Look) | The dialect blocks hang on one line with a stop per block (Hà Nội, Quảng Nam, Sài Gòn are already in north-to-south order): vertical on phones, horizontal on desktop; index start links as stations | pronunciation, homophones, index | 6, 8 | Light, Local, Keeps (order is the page's own) | M | The line must not run under tone canvases |

### Motion / interaction

| # | Name | What it looks like | Pages / views | Hint from | Fit | Effort | Risk |
| --- | --- | --- | --- | --- | --- | --- | --- |
| M1 | **Look morph** (zd-look.js) | Changing the Look cross-fades the page (View Transitions) where the browser has it and motion is allowed; elsewhere the change is instant as today | every site page | 35 | Light, Local, Keeps | S | Was "needs owner OK" on 2026-12-17 (a JS change); under the standing "decide for me" rule: **yes**, because the result (the attribute, the stored id, the frame message) is the same |
| M2 | **Guide progress** (Classic change) | The notation guide's own section bar fills along its bottom edge as you scroll (`animation-timeline: scroll()`), no element added; static where unsupported | pronguide | 36 | Light, Local, Keeps | S | Off under reduced motion |

### Data-viz / state display

| # | Name | What it looks like | Pages / views | Hint from | Fit | Effort | Risk |
| --- | --- | --- | --- | --- | --- | --- | --- |
| D1 | **Tone staff** (Classic change, gated) | Each contour is drawn on five faint Chao levels (the staff of the tone letters), with a start tick and the end dot it already has; colours come from CSS variables, falling back to today's hex | pronunciation, homophones, frame (`dt.zd`), Reading tile | 7, 9, 10, 11, 12, 13, 4 | Light, Local, Keeps (canvas only) | M | Shared file for Classic and Workspace; redrawn on each keystroke (+5 lines a word) |
| D2 | **Tone atlas** (Workspace widget) | A tile with six tones × three dialects as small multiples on the same staff, read from the engine's `tones` table; cells with the same contour (merged tones) are outlined together | Workspace | 5, 6, 8, 13 | Light, Local; adds a tile (allowed in the Workspace) | M | Old Workspace builds drop an unknown widget (the normaliser does that) |
| D3 | **Joined tone letters** (Classic change) | The IPA line is set in the local Charis so `˧˩˦` reads as one contour glyph next to the transcription | homophones IPA line, IPA tile | 7, 20 | Light, Local, Keeps | S | Depends on Charis 5.000 joining tone letters ([ASSUMPTION], render first) |

### Accessibility-forward

| # | Name | What it looks like | Pages / views | Hint from | Fit | Effort | Risk |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A1 | **Calm reading** (Look) | Cream page, 18 px body, 1.5 leading, +0.035 em tracking, flush left, ≤ 66 ch, no italics; focus is a yellow fill with a thick ink bar under it | all site pages, frame | 37, 38, 39 | Light, Local (system faces; Atkinson is not shipped and its Vietnamese coverage is unconfirmed), Keeps | S | The yellow focus must be checked against every surface (3:1) |

### Playful

| # | Name | What it looks like | Pages / views | Hint from | Fit | Effort | Risk |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P1 | **Chunky** (Look) | Round, thick shapes; dialect switches and start links have a 4 px ledge that collapses when pressed; big radii; bright but light palette | all site pages, Workspace bar | 41 | Light, Local, Keeps | S | Can read as childish for adult learners; nothing under `#output-row` moves |

Considered and not proposed:

| Idea | Why not | Hint |
| --- | --- | --- |
| Nôm stroke-order animation | The stroke data behind the known library is Arphic-licensed and covers Hán characters, not the Nôm-specific ones; no data | 43 |
| Board export as JSON Canvas | Interop, not style; the spec page states no licence | 44 |
| Swiss grid look | Close to Ledger; Swiss red collides with the danger colour | 32 |
| Sketchbook (hand-drawn borders, hachure) | Low value for a reading tool; hachure behind Vietnamese text blurs diacritics | 42 |
| 12-step colour scales for Classic | Mostly invisible; worth it only when a new look needs more steps | 29, 30 |
| Parallel Nôm / quốc ngữ line view | The Nôm Foundation page we read did not show its layout; nothing to learn from it yet | 45 |

## 3. Top 3

### 1. Tone staff + Tone atlas (D1 + D2): **my pick**

```
 Sài Gòn                                    Workspace: Tones tile
 5 ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄            ngang huyền sắc  hỏi  ngã  nặng
 4 ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄   Hà Nội   ───   ╲    ╱   ╲_   ─ʔ╱   ╲ʔ
 3 ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄   Q. Nam   ───   ─╲   ╱  ┌╲╱┐ ┌╲╱┐  ╲_
 2 ●━━━━━╮┄┄┄┄┄┄┄●━━╮┄┄┄┄┄╭┄┄┄   Sài Gòn  ───   ╲    ╱  ┌╲╱┐ ┌╲╱┐  ╲╱
 1 ┄┄┄┄┄┄╰━━━●┄┄┄┄┄┄╰┅┅┅┅┅╯┄┄┄                        └ same contour ┘
    [ch|a|o]           [b|a|n]
     chào                bạn
```

The staff lines are hairlines; the contour keeps its weight and its dashes (harsh voice) and thickness (breathy).
The atlas cells use the same drawing, so a learner sees the system once and then the same marks on every word.

**Why this one** (owner asked us to decide): nine looks and a free-layout board already cover the chrome; a tenth
look has less to add. The tone contour is the one thing only zoopdog shows, it sits on every result of the most
used page and in the Workspace, and the data for it (Chao letters per dialect) is already in the engine. The
sources agree on the form: pitch on a fixed five-level scale (tone letters, 7), a curve over faint guides (Praat,
9, 10; OJAD, 11), word-sized and comparable in stacks (Tufte, 13), and per-dialect tables (5, 6). It also unlocks
the Workspace plan's optional Phase 4 step ("drawtones reads CSS variables").

### 2. Đông Hồ look (C1)

```
┌───────────────────────────────────────────┐  giấy điệp: warm off-white, faint shell sparkle
│ ▓▓ ZOOPDOG ▓▓  Home  Popup  Pron  Guide   │  nav: earth-red block, ink outline
├───────────────────────────────────────────┤
│ ┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓  │
│ ┃ Chào bạn! Bạn có khoẻ không?          ┃  │  text box: thick printed outline
│ ┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛  │
│ [Hà Nội] [Quảng Nam] [Sài Gòn]            │  switches: ochre fill, ink text
│ ╔═Hà Nội══╗ ╔═Quảng Nam═╗ ╔═Sài Gòn═╗     │  headings: green / red / ochre blocks,
│ ║ …       ║ ║ …         ║ ║ …       ║     │  1 px offset outline (headings only)
└───────────────────────────────────────────┘
```

A standout material that belongs to the language (folk woodblock prints on shell paper), flat and printed where
Lacquer is deep and glossy. One look file, no new script.

### 3. Specimen look (T1)

```
  Chào bạn! Bạn có khoẻ không?          ← 48 px Charis, Vietnamese-style marks
  ─────────────────────────────────────
  Hà Nội      ▸ readings at 22 px, captions in small caps
  Quảng Nam   ▸ …
  Sài Gòn     ▸ …
  ┌──┬──┬──┬──┬──┬──┐
  │ b│ ɓ│ c│ d│ đ│ ɗ│  notation guide: an even glyph grid
  └──┴──┴──┴──┴──┘
```

Type as the whole design: the local Charis at display size, which no look uses yet for the Vietnamese itself.
Blocked on one check: the render of the Vietnamese-style diacritics feature in the shipped Charis 5.000.

Quick win outside the top 3, worth doing in any round: **T2 Interlinear ruby** (S, daily-use userscripts, CSS only).

## 4. How the pick ships

Two parts, each its own commit, each with its own rollback.

**Part 1: tone staff (a Classic change, gated by a CSS variable, also used by the Workspace).**

| File | Change |
| --- | --- |
| `zd-extension/js/zd-pron-drawtones.js` | `drawTonesAndGradients` reads the drawing style once per call from `getComputedStyle` of the first `.block` / board (not per word): `--zd-tone-staff` (`none` / `lines`), `--zd-tone-line`, `--zd-tone-staff-color`, `--zd-tone-dot`. Missing values give today's hex and no staff. `drawTone` draws five 0.5 px lines at the same `yCoords` the contour uses, before the contour; a start tick beside the start dot |
| `css/design.styl` | Classic sets `--zd-tone-staff: lines` and the staff colour (decorative; the contour keeps 3:1 against the page) |
| `css/workspace.styl` | The same variables for the Workspace's own palette |
| `css/look.styl` | Nothing at first: looks inherit Classic's variables (each may set its own colours later) |

Tests (each fails without the change), in the style of `test/visual-light.test.js` (canvas call recorder):

- Without the variables, the recorded calls for `˧˥`, `˨˩˦`, `˧ʔ˥` and `˨˩̰ʔ_` equal today's (byte-identical drawing).
- With `--zd-tone-staff: lines`, five horizontal strokes at the five level heights come before the contour strokes.
- Colours come from the variables; the fallback is the current `colors` hex.
- `getComputedStyle` is called once per render, not once per word (spy count), so typing stays as fast.
- `test/aesthetic-pass.test.js` / `test/look-styles.test.js`: the contour colour is ≥ 3:1 against every look's
  result surface.

Rollback, one step: delete the `--zd-tone-staff: lines` line in `css/design.styl` (and `css/workspace.styl`); the
first test proves the drawing is then exactly today's. Or `git revert <sha>`.

**Part 2: Tone atlas (a Workspace widget, Classic untouched).**

| File | Change |
| --- | --- |
| `js/workspace/ws-tones.js` (new) | Renders 6 × 3 cells as `.zoopdog-word[tone]` from the engine's `tones` table, with tone and dialect names; draws them with `drawTone` |
| `js/workspace/ws-widgets.js` | Registry entry `tones` in the pronunciation script group; Add tray and Find palette pick it up from the registry |
| `css/workspace.styl` | The atlas grid; merged-tone outline |

Tests: the tray lists Tones; 18 cells whose `tone` values equal `tones` for each dialect; merged pairs grouped
(Quảng Nam hỏi / ngã, Sài Gòn hỏi / ngã); the Workspace contract test (no network, local script groups only)
still passes; a saved layout with a Tones tile read by a build without the widget is normalised (tile dropped,
notice shown). Render sheets at 390 and 1280 px go outside the repository, as in earlier rounds.

Rollback, one step: remove the `tones` registry entry (saved tiles are then dropped by the normaliser), or
`git revert <sha>`.

Gate for both: `make build-pages build-styles`, then `make verify` (at most 2 test workers).

## 5. Sources (45)

Read as data on 2026-12-20; ideas only, no code or assets copied. Licence noted where borrowing more than an idea
would matter.

| # | Source | URL | What we took |
| --- | --- | --- | --- |
| 1 | Interactive IPA Vowel Trapezoid (SFU) | https://www.sfu.ca/~ngsaran/resources/vowel_chart.html | Front / central / back × close…open frame; editable cells, SVG export |
| 2 | westonruter/ipa-chart (MIT) | https://github.com/westonruter/ipa-chart | IPA chart as plain HTML tables; font coverage of tie bars and diacritics varies by font |
| 3 | UVic multimedia IPA chart | https://www.uvic.ca/humanities/linguistics/resources/ipa/chart/index.php | Click a symbol to hear it; row headers with their own audio |
| 4 | Basic Vietnamese, Section 2: tone and tone marks (MSU, CC BY-NC 4.0) | https://openbooks.lib.msu.edu/vietnamese/chapter/section-2-tone-and-tone-marks/ | A pitch-level diagram for the six tones next to plain-word descriptions |
| 5 | VN tone contours (kanji.org, PDF) | https://www.kanji.org/jack/vietnamese/VN_Tone_contours.pdf | Hà Nội / Sài Gòn tones side by side in numeric contours with voice-quality notes |
| 6 | Help:IPA/Vietnamese (Wikipedia) | https://en.Wikipedia.com/wiki/Help:IPA/Vietnamese | Tone table with a column per dialect in Chao letters |
| 7 | Tone letter (Wikipedia) | https://en.wikipedia.org/wiki/Tone_letter | Five-level staff; letters join into contours in supporting OpenType fonts; SIL fonts can hide the staff |
| 8 | vPhon (GPL-3.0) | https://gitee.com/tystudioFF/vPhon | Northern / Central / Southern transcription with a Chao output option |
| 9 | Praat manual, Intro 4.2 | https://www.fon.hum.uva.nl/praat/manual/Intro_4_2__Configuring_the_pitch_contour.html | Pitch as a curve over a fixed vertical range |
| 10 | praatpicture manual: pitch | https://rpuggaardrode.github.io/praatpicture_manual/pitch.html | Line vs speckle; semitone scale; a wide pale line under the trace for legibility |
| 11 | OJAD (Univ. of Tokyo) | https://www.gavo.t.u-tokyo.ac.jp/ojad/eng/pages/home | Pitch contour shown over text for learners (Suzuki-kun) |
| 12 | jaPitchPlotter | https://github.com/lrenaud/jaPitchPlotter | Pitch patterns as SVG with configurable colours and spacing |
| 13 | Tufte, Sparkline theory and practice | https://www.edwardtufte.com/notebook/sparkline-theory-and-practice-edward-tufte/ | Word-sized graphics; mark endpoints; no frames; compare in stacks |
| 14 | W3C, Rules for Simple Placement of Japanese Ruby | https://www.w3.org/TR/simple-ruby/ | Ruby at half size, centred, jukugo / group rules, line-gap options |
| 15 | W3C, CSS Ruby Annotation Layout Level 1 | https://w3.org/TR/css-ruby-1/ | The properties T2 uses (listing read; spec not read in full) |
| 16 | Chrome: line-breakable ruby and `ruby-align` | https://developer.chrome.com/blog/line-breakable-ruby | `ruby-align` values; support Chrome / Edge 128, Firefox 38, Safari 18.2 |
| 17 | caniuse: `ruby-position` | https://caniuse.com/mdn-css_properties_ruby-position | Property supported in all three engines (values not broken out) |
| 18 | r12a, Bopomofo on the web (CC BY 4.0) | https://r12a.github.io/scripts/bopomofo/ontheweb | Per-character annotation; tone marks placed after the syllable; plain `<ruby>` markup |
| 19 | heti | https://codeberg.org/gty/heti | Presets for interlinear notes, vertical text and classical poetry layouts |
| 20 | Charis SIL (Wikipedia; font OFL) | https://en.wikipedia.org/wiki/Charis_SIL | Vietnamese-style diacritics, small caps, staveless tone letters as OpenType options |
| 21 | Typekit Practice: type specimens | https://practice.typekit.com/lesson/getting-the-most-out-of-type-specimens | Specimen anatomy: meaningful sample text, sizes, glyph set |
| 22 | beautiful-web-type (MIT; fonts OFL) | https://github.com/ubuwaits/beautiful-web-type | Specimen page structure per family |
| 23 | CMHR graphic standards: text hierarchy | https://id.humanrights.ca/graphic-standards-for-exhibits/text-hierarchy-and-readability | Label levels (title, subtitle, body, caption) with word limits; two languages side by side |
| 24 | Đông Hồ painting (Wikipedia) | https://en.wikipedia.org/wiki/%C4%90%C3%B4ng_H%E1%BB%93_painting | Giấy điệp (shell-powder paper), natural red and black pigments, one block per colour |
| 25 | UNESCO ICH: Đông Hồ folk woodblock printing (listing) | https://ich.unesco.org/en/USL/art-of-dong-ho-folk-woodblock-printing-01737 | Inscribed 2025; confirms the craft's standing (search listing, page not read) |
| 26 | Sinosplice, Tone and color in Chinese | https://www.sinosplice.com/life/archives/2009/08/11/tone-and-color-in-chinese | Tone-to-colour schemes are arbitrary; warm / cool grouping by perceived similarity |
| 27 | chromapinyin | https://github.com/travisgk/chromapinyin | Tone colour palettes of several dictionaries; per-syllable pitch graph in a table |
| 28 | Evil Martians, OKLCH in CSS | https://evilmartians.com/chronicles/oklch-in-css-why-quit-rgb-hsl | Equal-lightness hues by rotating hue; supported in current browsers |
| 29 | Radix Colors: understanding the scale | https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale | 12 steps by role: backgrounds, borders, solids, text |
| 30 | Open Props (MIT) | https://open-props.style/ | Token categories: easing, shadows, gradients, noise, masks |
| 31 | Every Layout: layouts | https://every-layout.dev/layouts | Switcher and Sidebar: switch by available width, no media query |
| 32 | Swiss International style guide | https://ggprompts.github.io/htmlstyleguides/styles/swiss-international.html | Grid, flush-left, no radius / shadow; red accent (rejected for us) |
| 33 | Carbon: type style strategies | https://carbondesignsystem.com/elements/typography/style-strategies/ | Productive (fixed) vs expressive (fluid) type and when to use each |
| 34 | Utopia: fluid type scale | https://utopia.fyi/type/ | Two-ended scale (360 px / 1.2 to 1240 px / 1.25) as `clamp()` |
| 35 | MDN: Using the View Transition API | https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API/Using | Same-document transition with a feature-detect fallback |
| 36 | WebKit: scroll-driven animations | https://webkit.org/blog/17101/a-guide-to-scroll-driven-animations-with-just-css/ | `scroll()` progress bar pattern; wrap larger motion in reduced-motion |
| 37 | GOV.UK: focus states | https://design-system.service.gov.uk/get-started/focus-states | Yellow fill plus thick black bar, visible on light and dark |
| 38 | Dyslexia Scotland: dyslexia-friendly typed formats | https://dyslexiascotland.org.uk/dyslexia-friendly-typed-formats | 1.5 leading, +0.03–0.035 em tracking, cream backgrounds, flush left, 50–75 characters |
| 39 | Atkinson Hyperlegible (OFL) | https://github.com/googlefonts/atkinson-hyperlegible | Legibility-first letterforms; not used (not shipped, Vietnamese coverage unconfirmed) |
| 40 | iA Writer: syntax highlight | https://ia.net/writer/support/editor/syntax-highlight/syntax-highlight-iphone | Words doing the same job share a colour; each class can be switched on alone |
| 41 | Duolingo: shape language | https://blog.duolingo.com/shape-language-duolingos-art-style/ | Few basic, rounded shapes; rounded buttons |
| 42 | Rough.js (MIT) | https://roughjs.com/ | Hachure, dots and zigzag fills as a non-colour cue (idea only, no library) |
| 43 | Hanzi Writer licence | https://hanziwriter.org/license.html | Code MIT, stroke data Arphic Public License (why the Nôm stroke idea is out) |
| 44 | JSON Canvas 1.0 | https://jsoncanvas.org/spec/1.0/ | Nodes with x / y / size / colour and edges (interop idea, not style) |
| 45 | Nôm Foundation: line-by-line Kiều comparison | https://nomfoundation.org/nom-project/tale-of-kieu/Line-by-line-comparison-between-versions-of-Kieu?uiLang=en | Line lookup across versions; the page did not show its layout |

Not used: a tone-colour article whose host redirected to another host (not followed); a Wikimedia file page that
returned not found; a bento-grid guide whose article body did not come through. Nothing was downloaded, cloned or
run; queries named only generic design topics.

## Changed during build (2026-12-20)

What section 4 said and what was built differ in these places; each choice under the owner's standing "make
decisions for me".

| Section 4 said | Built | Why |
| --- | --- | --- |
| Read the style from the first `.block` / board | Read once per render from the **first word** (`zdToneStyle(words[0])` in `drawTonesAndGradients`; the Tones tile reads its first shown cell) | The word is the element that carries the variables on every page (site, frame, guide, Workspace), so one selector serves all; still one `getComputedStyle` per render (tested) |
| `--zd-tone-staff`, `--zd-tone-line`, `--zd-tone-staff-color`, `--zd-tone-dot` | The same four and **`--zd-tone-halo`** (the band under the line) | The Workspace's white tiles want a white halo; Classic keeps its beige `#F2ECE1`. The glottal mark's fill stays `#ECE2D0` |
| Classic "sets the variables in `css/design.styl`" | `design.styl` holds the tokens and the switch (`$tone-staff = lines`, `$tone-line`, `$tone-halo`, `$tone-staff-color`); **`zd-extension/css/zd-pron.styl` emits them** on `.zoopdog-word` under `:where(html:not([data-zd-page="workspace"]))` | `design.styl` emits no rules and is imported by four sheets (a rule there would be copied four times); `zd-pron.css` is the sheet of the tone canvases on every page that draws them. Scoping it away from the Workspace keeps the two rollbacks separate |
| Rollback: delete the `--zd-tone-staff: lines` line | Set `$tone-staff = none` (Classic) or `$ws-tone-staff = none` (Workspace) and `make build-styles` | A deleted Stylus variable would be emitted as its literal name; `none` is explicit and the first test proves the drawing is then today's |
| Five 0.5 px lines and "a start tick beside the start dot" | Five 0.5 px lines across the word's canvas at the contour's own five heights, and an 8 px tick at the left edge at the level the contour starts on | The first build drew a full-height stave; the render showed it, with the top and bottom levels, framing every word in a box (`5687286` replaced it by the tick) |
| Workspace colours | Deep plum `#9B2966` on a white halo (7.3:1), staff `$ws-muted` at 30 % | The Workspace has no plum token and its accent (ultramarine) means focus and selection; a plum keeps the contour the same thing on both interfaces |
| Atlas: cells drawn with `drawTone` | The board's draw (`engines.draw(root)`) draws the readings, then every Tones tile: shown cells only, once per size (`data-zd-ws-drawn`), and again after a window resize | A hidden tab has no size; a redraw on every keystroke of 18 unchanged cells would be waste |
| Atlas: "tone and dialect names" | A table: tone names with a syllable that carries the mark (ma, mà, má, mả, mã, mạ), dialect names in the dialect tints of the tile chips, under each contour its tone letters as text (as the IPA line writes them, without the engine's `ʔ` and `_`), a note under the table from the data | The letters make the cell readable without the drawing (the drawing is `aria-hidden`); the render showed Charis SIL joining them into one contour glyph, which settles the D3 [ASSUMPTION] for this font build in WeasyPrint (a browser check is still owed) |
| Atlas size | Default 2 x 2, minimum 2 columns; the table scrolls sideways in a narrower tile; on phones a narrower name column | Six columns need about 320 px |
| Classic link of the tile | `pronguide.html` (the notation guide) | The closest Classic page: its "Tones and stops" section |

Tests: `test/tone-staff.test.js` (canvas recorder `test/support/canvas-recorder.js`; the drawing before the
change is kept as `test/fixtures/tone-contours-before-staff.json`, recorded from `ea8271b`) and
`test/workspace-tones.test.js`; the existing Workspace tests now count 14 sources and list `tones` in the
registry. Render sheets (not in the repository): `/mnt/project-files/visual-review/picks-2026-12-20/zoopdog/`.
The renderer (WeasyPrint) runs no script and has no canvas, so the sheets replay the real `drawTone` into SVG at
the size WeasyPrint lays each word out; it cannot show hover, focus, scrolling or a real browser's font
shaping.

## Changed during build (batch 1: T1, T2, T3, T4, C1, C2, C3; 2026-12-20)

Each choice under the owner's standing "make decisions for me". Render sheets (not in the repository):
`/mnt/project-files/visual-review/ideas-2026-12-20/zoopdog/sheets/`.

| Idea | As written | Built | Why |
| --- | --- | --- | --- |
| T1 | "Charis with Vietnamese-style diacritics", feature tag an [ASSUMPTION] | `font-feature-settings: "cv75" 1`: the shipped `CharisSIL-R.woff` maps ấ ầ ẩ ẫ (and the other circumflex + tone letters) to `.VN` glyphs under `cv75` (read with fontTools; the test reads the GSUB table from the WOFF) | Settles the assumption for the font file; how a browser shapes it is still a device check (TODO.md) |
| T1 | All five pages in Charis | Pronunciation, homophones, the guide and the frame link `fonts.css` and get Charis; home and the popup demo do not link it, so their Vietnamese falls back to the book serif (Noto Serif / Palatino / Times) | Adding `fonts.css` to those two pages would change Classic's `<head>`; the fallback is a full-Vietnamese serif |
| T1 | "dialect readings as specimen rows under their own headings" | The three dialect blocks stay side by side on desktop (one column on phones), each opened by a rule and a counter number (CSS counter, from the page's order) and the dialect name in Charis | The chips and canvases need the column width; a full-width row per dialect would triple the page |
| C2 | "option inside a look", "the source word's underline" | Part of the Specimen look: a bar under each word (an absolutely positioned `::after`, so the canvas still measures the word), hue and pattern by the word's own `tone` value: ngang thin solid, huyền long dashes, sắc dots, hỏi dash-dot, ngã double, nặng heavy; six OKLCH hues at L 0.52, C 0.085 (C 0.12 left the gamut for teal) | The source word (`.source-word`) is shown only on hover; a picker for one option would add an element to every page; Specimen is the one look whose only colour is the chips, so the hues read there. Not in the Workspace (it has no looks) |
| C3 | "a second cue at their bottom edge (dots for glide, a double rule for long)" | A 4 px inline bottom border in one ink (`#4a4440`): dotted for a transition vowel, double for a long vowel or long ending, clear on the others; the chip's fill is clipped to its padding box (`!important`, over the glide's inline gradient), so the line sits on the page under the chip | The first build (3 px, `b0f5a95`) drew the line over the chip's own dark fill, where it was lost (render); one ink keeps the pattern as the only cue, and the clear strip keeps all chips one height. The notation guide's Length section says what the lines mean |
| T2 | `rt` at half size, line height only where ruby is, plum `rt` with a halo | `ruby-align: space-around` on Nôm ruby (multi-syllable readings such as 情感 over "tình cảm"); readings reset `font-style`, `font-variant`, `text-transform`, `letter-spacing` (the host line's emphasis); a 1-2 px white text halo. Size stays `max(0.65em, 10px)` | Half size would undo the earlier legibility floor (10 px); the browser already grows only the lines that carry ruby, so no line-height rule was added; cjk-ruby already had `space-around` and its line heights |
| T4 | 1.2 at 360 px to 1.25 at 1240 px | 1.15 at 360 px to the fixed 1.2 at 1240 px: home title 32 to 40 px, dialect and guide headings 21 to 23 px, the generators' text box 18 px to 16 pt, the demo's sample 16 px to 14 pt; Classic only | A desktop page keeps its sizes exactly (a pure improvement, nothing pinned changes at 1240 px and wider); the typed text never drops under 16 px (iOS zoom) |
| T3 | Museum labels, sans, airy | As written: white label panels with the title over a hairline, the home page as flush-left wall text, guide sections as labels with an introduction, the credits a 12 px tombstone line, one umber accent | |
| C1 | Thick printed outlines, "1 px offset second outline on headings only" | 2 px charcoal outlines on panes, 3 px on the home print; the second outline is a `::after` frame in the red, 3 px down and right, on the dialect names, guide headings and the home title (not the frame's headword, which has a red rule); leaf / rose / ochre blocks for Hà Nội / Quảng Nam / Sài Gòn; the sparkle at 5 % | A shifted box-shadow fills the gap; a frame reads as misregistration. Fills only under charcoal ink (tested) |

No look of this batch moves (no animation or transition), so none needs a reduced-motion block. What the renderer
cannot show: canvases (the tone contours are replayed into SVG for the pronunciation and guide sheets only),
hover and focus, a real browser's OpenType shaping (whether `cv75` and the joined tone letters render), the picker
showing the chosen look (the 2026-12-18 snapshots keep "Classic" in the menu), and sticky / fixed positions (the
fixed footer sits over the 800 px viewport's bottom in some sheets, as in Classic).

## Changed during build (batch 2: L1, L2, M1, M2, D3, A1, P1; 2026-12-20)

Each choice under the owner's standing "make decisions for me". Render sheets (not in the repository):
`/mnt/project-files/visual-review/ideas2-2026-12-20/zoopdog/sheets/`.

| Idea | As written | Built | Why |
| --- | --- | --- | --- |
| D3 | Set the IPA line in Charis so `˧˩˦` reads as one contour glyph; "[ASSUMPTION], render first" | Nothing to change: the check found it already so. The shipped `CharisSIL-R.woff` joins the five tone letters in `ccmp` (chained-context lookups pick one of five contour forms of each letter by its neighbour; read from the WOFF's GSUB by `test/support/woff-tables.js`), browsers apply `ccmp` by default, and every IPA line (the homophones line, the hover IPA, the Workspace IPA and Homophones tiles) already names Charis SIL first. Shipped as guards (`test/joined-tone-letters.test.js`): the GSUB joining, Charis first on every IPA line in Classic and every look (desktop and phone), no tracking on the IPA line (letter-spacing pulls the joined pieces apart), and no sheet turning `ccmp` off | A change would have been a no-op; the guards keep it true (Calm reading's +0.035 em tracking would otherwise have broken it). How a browser shapes it is still a device check (TODO.md) |
| L1 | Three columns to one by the container's width, not the 700 px viewport; also inside Workspace tiles | Classic already wraps by the row's width (no viewport rule; `flex-wrap` with 240 px columns), and the Workspace shows one dialect per tile. What was wrong was the 2 + 1 wrap at 600-900 px windows (two columns and a lone wider third). Built the Switcher on the row: with all three shown (`:has()`), `flex-basis: calc((720px - 100%) * 999) !important` (720 px = three 240 px columns, no gap), so they are all in a row or all stacked. Classic only; `$dialect-switcher = none` in `css/design.styl` turns it off | At 720 px of row and wider the basis is 0, as the page script's inline `flex: 1` already made it, so desktop is unchanged; phones already stacked. It changes the arrangement only in the 600-900 px band, keeps order and elements, and removes an unequal column, so it ships in Classic with a switch rather than as a menu choice. `!important` outranks the inline `flex: 1`; browsers without `:has()` keep the old wrap |
| L2 | A line with a stop per dialect block, vertical on phones, horizontal on desktop; index start links as stations | As written, as a railway line (the Thống Nhất line runs Hà Nội to Sài Gòn): white stops ringed in red, the dialect name under each stop, the reading on a white card below; the line runs only from the first shown station to the last (`:not(.block.on ~ .block.on)` and `:not(:has(~ .block.on))`), so switching Hà Nội off moves the start. The desktop row does not wrap (columns shrink instead), so the line never breaks. The guide's sections are stations down the left; the popup's senses hang from its headword | "The line must not run under tone canvases": it sits at the station names (desktop) or left of the cards (phones), and the cards keep 30 px above their first words for the canvases (tested). The stops are drawn over the line (`z-index`) |
| M1 | Cross-fade on a look change where View Transitions exist and motion is allowed | As written, for the picker only: the saved look on load, a change from another tab and the frame's look switch at once. The stored id is written before the transition starts; the attribute, picker and frame message end the same. A skipped transition's rejected `ready` promise is caught (no console error) | Earlier "needs owner OK" (2026-12-17); decided yes under the standing rule, since the result is the same and it is off under reduced motion and where unsupported |
| M2 | The guide's section bar fills as you scroll, no element added, static where unsupported | The nav's own `::after`, a 3 px line in the page colour on the plum nav, `animation-timeline: scroll(root block)` scaling it from 0 to the full width; inside `@supports (animation-timeline: scroll())` and `prefers-reduced-motion: no-preference`, so elsewhere nothing is drawn (rather than a static full bar, which would read as "done"). Classic only | The looks restyle the nav (Split makes it a side rail, where a bottom edge means nothing) |
| A1 | Cream, 18 px, 1.5, +0.035 em, flush left, ≤ 66 ch, no italics; yellow focus with a thick ink bar, checked 3:1 on every surface | As written, in Verdana / Noto Sans / DejaVu Sans (local, full Vietnamese); links underlined. The no-italics rule is `!important`, since the pages set italics with id selectors (the guide's note, the empty hint, the popup's headword). Focus: GOV.UK's pattern for links and buttons (yellow fill, ink text, ink bar under); a yellow ring with an ink inner edge for the text box, the sample text and menus (what is typed keeps its background); a chosen dialect switch keeps an accent ring while focused. The chips and the IPA line stay untracked | The yellow itself is 1.25:1 on the cream page and cannot carry 3:1 there; the ink bar does (18:1 or more on every surface) and ink on the yellow is 14.5:1, which is what the test checks |
| P1 | Round, thick shapes, a 4 px ledge that collapses when pressed, big radii, bright but light | As written: the dialect switches, nav links, home start links and the demo's Retry drop 4 px onto their ledge (0.08 s, `transform` and `box-shadow` only, off under reduced motion through the looks' reduced-motion block); cards on a static 6 px ledge; a warm page, one green, sky / sun / coral tints under the dialect names, ink on all of them. "Show all" sits under `#output-row`, so it keeps a static ledge and does not drop | "Can read as childish": plain type (`ui-rounded` where the system has it, else Fira Sans), no mascots, no bounce, the readings untouched |

What the renderer cannot show: M1 (a view transition), M2 (a scroll timeline), P1's press and A1's focus (no
interaction), the picker showing the chosen look (the snapshots keep "Classic" in the menu), Verdana (the renderer
machine has DejaVu Sans, the third face in Calm's list), `ui-rounded` (Apple only), and canvases except where
`render.py` replays the real `drawTone` into SVG (pronunciation and guide sheets). `classic-l1-820.png` shows L1:
Classic at an 820 px window before (2 + 1) and after (all three stacked).

## 2026-12-23 round

Owner, 2026-12-23: "brainstorming and add more styles. more then 10". Standing: "make decisions for me", light
only, Classic stays the default, every style one step back to Classic. Read before choosing, so nothing below
repeats what exists: the 20 site looks in `zd-extension/js/zd-looks.js` (Classic, Reading Room, Focus, Reading
Desk, Compact, Gallery, Ledger, and the quality-pass looks above), the five popup card styles (Standard, Pocket,
Flashcard, Glossary, Script & Meaning), the nine mobile popup layouts (`docs/mobile-popup-layouts.md`), the page
Views (`docs/looks.md`), the Workspace's Board, Reading Rail and Source Dock, its Tones / DAW / Glyph Galaxy tiles
(`docs/experiences-dec22.md`), and the "not built" lists of 2026-12-17 and section 2 here. The 2026-12-23 review
(`docs/2026-12-23-repository-review-and-improvement-plan.md`) adopted no style rule; its formatting ratchet does
apply (`format:check`).

The gap this round fills: every style so far changes either the whole site page (a Look) or the popup card. The
**Workspace tiles had no style of their own**, and the popup card styles were all "rows" (pocket, ruled,
numbered, two rails). So the round spreads across three surfaces: four site looks, four popup card styles, and a
new **Tile style** menu in the Workspace with four tile styles.

### Candidates (16)

| # | Name | What it looks like | Where it switches on | Hint from | Pick |
| --- | --- | --- | --- | --- | --- |
| R1 | **Bento** (Look) | Every part of a page is a rounded tile packed into a grid of different sizes: the home page's logo, title, intro and two start links as five tiles; the text box a wide tile; each dialect a tinted tile; the guide's symbol rows small tiles. No borders, soft tints, 22 px radii | Look menu, every site page and the popup frame | 1, 2, 3 | **Built** |
| R2 | **Air mail** (Look) | Envelope paper; panels framed by the red-and-blue diagonal air-mail stripe; dialect names as postage stamps (white with a perforated edge drawn as a dotted ring); a round postmark ring beside the home title | Look menu, every site page and the frame | 4, 5 | **Built** |
| R3 | **Gạch bông** (Look) | Vietnamese encaustic cement tiles: a repeating four-petal tile pattern (teal, terracotta, mustard on cream) in the nav band and as each panel's frame; headings on solid teal plaques; text never on the pattern | Look menu, every site page and the frame | 6, 7 | **Built** |
| R4 | **Highlighter** (Look) | Study notes: a white page; headings swiped with a fluorescent marker band behind their lower half; the chosen dialect switch ringed by a hand-drawn loop; each dialect a different marker colour | Look menu, every site page and the frame | 8, 9 | **Built** |
| R5 | Retro window (Look) | System-7-style windows with a pinstriped title bar | — | 10 | Moved to the Workspace (W1): a window per tile reads better than a window per page section |
| R6 | Terminal (light) | Monospaced console text | — | — | Not built: the local mono stacks lack good Vietnamese diacritics (the 2026-12-17 Typewriter reason) |
| R7 | Blueprint | Pale-blue grid | — | — | Not built: the 2026-12-17 reasons stand (Split's palette, grid noise under the phoneme chips) |
| P1 | **Hanging** (popup style) | A printed dictionary's hanging indent: the headword in a left gutter column, the senses beside it under a thin rule; stacks when the card is narrow | Popup style menu (popup demo page, both popup userscripts) | 11, 12 | **Built** |
| P2 | **Chips** (popup style) | Each sense is a rounded pill, wrapping in lines like tags; part of speech in a small inner badge | Popup style menu | 13 | **Built** |
| P3 | **Sense line** (popup style) | The senses hang from one vertical line with a dot per sense, like a timeline; the headword sits on top of the line | Popup style menu | 14, 15 | **Built** |
| P4 | **Receipt** (popup style) | A till receipt: the headword centred, senses separated by dashed rules, a zigzag torn edge along the bottom | Popup style menu | 16 | **Built** |
| P5 | Speech bubble | Senses as chat bubbles | — | — | Not built: the Conversation look already does it |
| W1 | **Window** (Workspace tile style) | Each tile is a retro desktop window: an ink outline, a pinstriped title bar around the tile name, a hard 3 px offset shadow | Workspace → Layout → Tile style | 10, 17 | **Built** |
| W2 | **Sticky wall** (Workspace tile style) | Tiles are sticky notes in four soft colours by position on a whiteboard grey, with a curled-corner shadow; never turned (tone canvases) | Workspace → Layout → Tile style | 18 | **Built** |
| W3 | **Cork board** (Workspace tile style) | A cork page (fine speckle) with white index cards pinned by a red push pin at the top centre | Workspace → Layout → Tile style | 19 | **Built** |
| W4 | **Folder** (Workspace tile style) | Each tile is a manila folder: the tile head becomes a tab on the top-left edge, the body the folder's face | Workspace → Layout → Tile style | 20, 21 | **Built** |

Picked 12 of 16 (R1-R4, P1-P4, W1-W4). Each is a separate option beside Classic / Standard / Board; status per
style, with its commit, is in "Built in the 2026-12-23 round" below (all 12 built).

### Sources (2026-12-23)

Read as data; ideas only, nothing copied. Queries named only generic design topics.

| # | Source | URL | What we took |
| --- | --- | --- | --- |
| 1 | Speckyboy, CSS bento grid layouts | https://speckyboy.com/css-bento-grid-layouts | Mixed tile spans in one grid; soft radii; no borders |
| 2 | freeCodeCamp, Bento grids in web design | https://www.freecodecamp.org/news/bento-grids-in-web-design/ | One idea per tile; size says importance |
| 3 | MDN, common layouts using grids | https://developer.mozilla.org/docs/Web/CSS/Guides/Grid_layout/Common_grid_layouts | Spans with auto placement, so DOM order stays reading order |
| 4 | CSS Script, airmail strips with pure CSS | https://www.cssscript.com/creating-seamless-airmail-strips-with-pure-css/ | The stripe as a repeating diagonal gradient |
| 5 | MDN, repeating-linear-gradient() | https://developer.mozilla.org/en-US/docs/Web/CSS/repeating-linear-gradient() | Hard colour stops for crisp stripes |
| 6 | Clé Tile, cement tile: a colorful history | https://cletile.com/blogs/cle-notes/cement-tile-a-colorful-history | Encaustic cement tiles: pigment inlaid, geometric repeats, borders |
| 7 | ArchDaily, Vietnam's architecture with traditional tiles | https://www.archdaily.com/1032189/whatsapp:/send | Gạch bông in Vietnamese buildings (listing; page not read in full) |
| 8 | Max Hn, highlighter marker effect in CSS | https://max-hn.pages.dev/thoughts/how-to-create-a-highlighter-marker-effect-in-css | A marker band as a background behind the lower part of a line |
| 9 | Go Make Things, highlighting effect with CSS | https://gomakethings.com/highlighting-effect-with-css/ | Gradient bands with hard stops, no images |
| 10 | system.css (Apple System OS look) | https://fr.github.com/sakofchit/system.css | Pinstriped title bars, ink outlines, square windows (idea only; no code) |
| 11 | Paul Luna, typography in lexicography (Euralex 2004) | https://www.euralex.org/elx_proceedings/Euralex2004/092_2004_V3_Paul%20LUNA_Not%20just%20a%20pretty%20face_the%20contribution%20of%20typography%20to%20lexicography.pdf | Headword prominence and the hanging indent in dictionaries |
| 12 | c82.net, hanging indention | https://www.c82.net/typography/term/hanging-indention | The term and its use for entries |
| 13 | Speckyboy / tag-pill pattern (same source family as 1) | https://speckyboy.com/css-bento-grid-layouts | Rounded pills that wrap (generic) |
| 14 | CSS-Tricks, a vertical timeline from a plain list | https://css-tricks.com/?p=288037 | A list's own items on a line drawn by a pseudo-element |
| 15 | DEV, joined bullet-point lists (BBC News style) | https://dev.to/peterc/how-to-create-joined-bulletpoint-lists-with-css-bbc-news-style-1eem | Dots joined by one line, no extra markup |
| 16 | CSS Tip, a CSS-only zig-zag edge | https://css-tip.com/css-zig-zag-edge | The zigzag as gradients (we draw it as a background strip, not a mask) |
| 17 | 98.css / 7.css family | https://github.com/xet7/7.css | Window chrome conventions (title bar, outline) |
| 18 | shadcn blocks, sticky-note wall | https://www.shadcn.io/blocks/features-sticky-note-wall-grid | Notes in a grid, a few soft colours |
| 19 | CodePen, cork board with pinned notes | https://codepen.io/glitchgirl/pen/KKKVKJZ | Push pin on a card (idea only) |
| 20 | CSS-Tricks, folder tabs | https://css-tricks.com/?p=374376 | A tab that grows out of the card's top edge |
| 21 | SAP blog, manila folder tabs in CSS | https://blogs.sap.com/2013/06/14/how-to-create-a-manila-folder-like-vertical-tabs-using-css/ | The manila palette |

Not read: a cork-board stock-photo listing and a few shop listings that came up in the same search.

### Built in the 2026-12-23 round

All 12 picks are built, each one step back to its default (Classic look, Standard popup style, Board tile style).
Sheets (not in the repository): `/mnt/project-files/visual-review/styles-2026-12-23/zoopdog/sheets/`.

| # | Option | Where to switch it on | Status | Safari notes |
| --- | --- | --- | --- | --- |
| R1 | Look `bento` ("Bento") | Look menu, every site page; the popup frame and the userscript popups take its palette | Built `c94b93e`, `0c38253` | Flex-wrap with `gap` (Safari 14.1+); no grid spans, no `:has()` |
| R2 | Look `airmail` ("Air mail") | Look menu | Built `ee420a7` | Stripe = `repeating-linear-gradient` with single-position stops (old WebKit drops two-position stops); `border-image` with a gradient on the nav (Safari 9+) |
| R3 | Look `gachbong` ("Gạch bông") | Look menu | Built `d18e9c9` | Radial gradients with `circle at` and per-layer `/ size border-box`: all in Safari 9+ |
| R4 | Look `highlighter` ("Highlighter") | Look menu | Built `16f2a57` | `box-decoration-break: clone` needs `-webkit-` in Safari (both are set); elliptical `border-radius` everywhere |
| P1 | Popup style `hanging` ("Hanging") | Popup style menu: the demo page, both popup userscripts | Built `2023812` | Floats and `display: flow-root` (Safari 13+); no nesting |
| P2 | Popup style `chips` ("Chips") | Popup style menu | Built `1178772` | Flex `gap` (Safari 14.1+) |
| P3 | Popup style `sense-line` ("Sense line") | Popup style menu | Built `032b75b` | `calc()` in an absolute `left`; nothing newer |
| P4 | Popup style `receipt` ("Receipt") | Popup style menu | Built `0ab5d55` | Two gradients in a `::after`, single-position stops |
| W1 | Tile style `window` ("Window") | Workspace → Layout → Tile style | Built `280a499` (with the menu) | `repeating-linear-gradient` stripes; nothing newer |
| W2 | Tile style `sticky` ("Sticky wall") | Workspace → Layout → Tile style | Built `75419c9` | `:nth-child(4n+k)`, box shadows |
| W3 | Tile style `cork` ("Cork board") | Workspace → Layout → Tile style | Built `602b640` | Two radial-gradient speckles; the pin is a `::before` |
| W4 | Tile style `folder` ("Folder") | Workspace → Layout → Tile style | Built `a233f44` | `align-self` and a general-sibling selector |

None of the 12 moves, so none needs a reduced-motion rule. None uses `:has()`, container queries, `text-wrap`,
view transitions, scroll timelines or CSS nesting. None rotates or scales anything (the tone canvases measure their
words). No web font, CDN or `url()` fetch: the textures are gradients. The userscripts change only through the
shared registry (`zd-extension/js/zd-looks.js`: the new looks and popup styles appear in their menus) and
`css/look-popup.css` / `css/look-tokens.css`, which the builds already inline; `#zoopdog_search`, the endpoints,
the settings keys and the frame protocol are unchanged.

### Changed during build (2026-12-23)

| Idea | As written | Built | Why |
| --- | --- | --- | --- |
| R1 | "packed into a grid of different sizes" | Wrapping flex items sized as shares of the row (the home tiles by width, the generators' tiles 2 : 1, dialects from 260 px, the guide's symbol tile 180 px) | The same picture without grid spans; the first commit used grid spans, `0c38253` replaced them |
| R1-R4 | Scoped like the 2026-12-20 looks | The scope adds `.zd-look-site:not(.zd-look-frame)` (site) / `.zd-look-frame:not(.zd-look-site)` (frame) | `css/look-site.css` loads after `look.css` and paints every look's dialect headings and panes from one `--zd-look-panel` at the same specificity, which would have hidden the per-dialect colours (the Chunky look's tints meet the same rule; not changed here) |
| R2 | A postmark with cancel lines | A double ring (`inset` shadows) | Simpler, and no layered gradient sizes in a pseudo-element |
| R3 | The pattern "in the nav band" | The nav's 10 px bottom border shows the pattern (border-box gradient under a padding-box fill) | Text in the nav never sits on the pattern |
| W1-W4 | "Tile style" menu | A labelled select in the Layout menu before Reset (`js/workspace/ws-skin.js`), kept in `localStorage["zoopdogWorkspaceTileStyle"]` apart from the layouts; `?reset` clears it | Same place and same rules as Reading Rail / Source Dock; an exported layout carries no style |
| W3 | "A cork page" | Only the board is cork | The bar, the hints and the empty-board text keep 4.5:1 on the Workspace's own page |
| W4 | "The tile head becomes a tab" (a tab sticking out above the tile) | The tab is inside the tile (the head, only as wide as its contents); the tile is transparent and everything under the head is the manila face | Tiles clip their overflow (`overflow: hidden`), so nothing can stick out |
| P1 | A 6.5em gutter | One px gutter (`--zd-hang-gutter`: 120 px in the frame, 104 px in the userscript popup) for the headword's width and every other part's margin; a long headword wraps inside it; the first entry's pronunciation keeps 28 px (frame) / 22 px (userscript) for the pin | Overlap check after the render sheets (real in every browser): an em is each element's own size (frame headword 18pt, pronunciation 16px, senses 10pt), so the headword was 156 px wide and the rule stood at 104 px and 87 px, through "hai mươi" and "Ba Lê / ba lê" (`a5791ee`) |
| P4 | Slips the full width | Slips stop 28 px (frame) / 22 px (userscript; none in the docked sheet) short on the right; the frame's pin has `z-index: 1` | Real: a slip is positioned and comes after the fixed pin, so it was painted over it (CSS 2 painting order); the first slip hid all of the pin but a dot (`be5e882`) |
| R1-R4 | The frame's headword in each look's ink and family | A second `$frame:not(#zoopdog-userscript-popup)` rule per look carries the headword's colour and family and the source headword's colour | Real: `css/look-popup.css` colours the frame's h1 from an `:is()` that holds two ids; Gạch bông's headword was teal on its teal plaque (1:1, blank plaques in `looks-frame-390.png`), the others showed the accent; sizes stay at `$frame`'s strength so Large Type still wins (`d6f4ec9`) |
| R1-R4 | Each look's own headword padding | 30 px clear on the right in the frame (Bento, Gạch bông: padding; Air mail: the stamp's margin; Highlighter, an inline headword: a 30 px float at the first entry's top right) | Real, not in the sheets (short headwords): with a long headword the text reached 348-372 px under the pin (from 348 px) in a 390 px frame, Classic keeps 28 px (`0bcb11e`) |

What the renderer cannot show (WeasyPrint 70, no script): the tone contours (no canvas); hover, focus and the
picker showing the chosen option (the snapshots keep "Classic" in the menu); `position: sticky`. Two of its own
limits needed work-arounds that change only the pictures, in `render.py`: Bento's home tiles are drawn with floats
of the same widths (WeasyPrint wraps percentage flex items wrongly), and the short pronunciation text is used
(WeasyPrint paints nothing past a very tall box whose border is a repeating gradient, Air mail on the long text).
Not checked in a real browser or on a phone; see `docs/TODO.md`.

Overlaps in the 2026-12-23 sheets that are the renderer's own, not the CSS's (checked on WeasyPrint's box tree and
with renders that step around the gap): Folder's tab title touching its buttons ("Text^", "About^") and the dialect
chip over the collapse button. WeasyPrint lays the empty `.zd-ws-chips` wrapper out as a box (no `display:
contents`), places the tools one gap to the left of where they belong next to `margin-left: auto`, and sizes the
fit-content tab without the 32 px icon widths; with the gap written as margins the tab shows 8 px between title,
chip, menu and tools (`visual-review/…/sheets/workspace-folder-1280-proof.png`). In a browser the tab's max-content
width includes the gaps (flex gap counts in intrinsic sizes), so nothing touches. Also the renderer's: Bento's home
tiles over the footer at 390 px (the render's float shim, which is applied at every width), Bento's text box wider
than the page at 390 px (WeasyPrint sizes `flex: 0 0 100%` without `box-sizing: border-box`; with `width: 100%` it
fits), Bento's empty homophones page at 1280 px (laid out, not painted), the short lines under the Sticky notes (a
negative-spread shadow) and the select text in the nav menus. The after renders are in the same folder with an
"-after" suffix (`popup-styles-390-after.png`, `looks-frame-390-after.png`, `popup-longhead-390-after.png`).

## 2026-12-26 round: from GitHub

Owner, 2026-12-26: "search GitHub to find more styles for 3 kind of layouts / use the 3 codes repo". Standing:
"make decisions for me", light only, Classic / Standard / Board stay the defaults. The same round put every style
in a real browser for the first time (WebKitGTK 2.52, the engine of Safari and of Stay on the iPhone); what that
found is under "Real-browser check" below. How to add the next one: `docs/how-to-add-a-look-or-style.md`.

**How the search ran.** `gh api search/repositories` and `search/code` (the repository API itself was closed to
repositories outside this session, so licences came from the search results and from each repository's LICENSE
file read raw), `raw.githubusercontent.com` for the files named below, and WebFetch on github.com pages (summaries
only, which described no layouts). Queries were generic: Yomitan themes and popup CSS, Zhongwen / Rikaikun / 10ten
popups, Anki note types and card templates, Hán Nôm dictionaries, furigana and ruby CSS, tone colours, tianzige
grids, flashcard CSS, dashboard tiles, retro window CSS. Nothing was cloned or installed, and no GPL or AGPL code
was copied: from GPL / AGPL / unlicensed sources only an idea is described. From MIT / Apache-2.0 sources the ideas
are re-drawn in this repository's own CSS; the one copied detail is XP.css's title-bar gradient stops (MIT), credited
in `css/workspace.styl`.

Read before choosing, so nothing repeats what exists: the 25 looks, nine popup styles and five tile styles in the
registries (`zd-extension/js/zd-looks.js`, `js/workspace/ws-skin.js`) and the earlier rounds of this doc.

### Candidates

| # | Idea | Surface | Source (licence) | Decision |
| --- | --- | --- | --- | --- |
| G1 | **Tufte**: ivory handout, book serif, italic headings at normal weight, no boxes, sidenotes on the notation guide | Look | edwardtufte/tufte-css (MIT) | **Built** `0c3932a` |
| G2 | Latte: Catppuccin's light palette (base / mantle / crust layers, mauve accent) | Look | catppuccin/palette (MIT) | Skipped: a palette with no new shape; the palette looks already cover it |
| G3 | Solarized Light | Look | altercation/solarized (MIT) | Skipped: its body text (base00 on base3) is 4.0:1, under the 4.5:1 every look keeps; darkening it loses the scheme |
| G4 | **E-ink**: hollow boxes, square corners, no shadows | Popup style | Mansive/yomitan-eink-css (MIT) | **Built** `8fba4c8` |
| G5 | **Handout**: Tufte's type in the card (serif senses, italic headword, italic part of speech, hairlines) | Popup style | edwardtufte/tufte-css (MIT) | **Built** `8fba4c8` |
| G6 | **Pixel frame**: NES.css container with its title on the frame's edge, pixel corners | Popup style | nostalgic-css/NES.css (MIT) | **Built** `8fba4c8` |
| G7 | **Pixel**: the same frame for tiles | Tile style | nostalgic-css/NES.css (MIT) | **Built** `dbd92ec` |
| G8 | **Dashboard**: Homer's service cards, a status dot per kind | Tile style | homer-dashboard/homer (Apache-2.0) | **Built** `dbd92ec` |
| G9 | **Callout**: GitHub's Markdown alerts, one alert colour per kind of tile | Tile style | sindresorhus/github-markdown-css (MIT) | **Built** `dbd92ec` |
| G10 | **Luna window**: Windows XP title bar and window face | Tile style | botoxparty/XP.css (MIT) | **Built** `dbd92ec` |
| G11 | Yellow note / Light blue: 10ten's light popup themes (pale fill, saturated frame, blue headword, green reading) | Popup style | birchill/10ten-ja-reader (GPL-3.0; idea only) | Skipped: a palette, and a popup style changes the card, not the look's palette |
| G12 | Tianzige: the Hán–Nôm line on a character-practice grid | Popup style | yuegeao/hanzi-calligraphy (MIT), softlgl/tianzige (Apache-2.0) | Skipped: CSS cannot box each character of the line (the " · " separators are narrower than a cell) without a DOM change |
| G13 | Card layouts of Anki note types | Popup style | Aquafina-water-bottle/jp-mining-note (MIT), donkuri/lapis (GPL-3.0), 99-Knots/PrettyYomitanCards (none) | Skipped: the text read did not describe their layouts (pictures only), and what is described repeats Flashcard |
| G14 | Tone-coloured syllables | Popup style | leezu/zhongwen (none) | Skipped: repeats Specimen's tone hues (C2) |
| G15 | Inter-character ruby, emphasis dots | Userscripts | hanzipro/han.css (MIT), SPACESODA/yomigana (AGPL-3.0) | Skipped: the ruby userscripts have no settings surface; interlinear ruby (T2) is in |
| G16 | Hán–Nôm dictionaries for Yomitan | Popup style | omnilingual/nomhan-for-yomitan, panda1835/han-nom-dictionary-extension (none) | Nothing to take: descriptions only |

Also seen and not used: yomidevs/yomitan-featured-css (no licence; file list only), Jitendex/Jitendex (AGPL-3.0;
dictionary data), jeffchiou/obsidiflip (MIT; flip motion, and Flashcard exists), jdan/98.css (MIT; Window exists),
lissy93/dashy (MIT; Homer was used for the same idea), melink14/rikaikun (GPL-3.0).

### Sources (2026-12-26)

| Source | URL | Licence (as read) | What we took |
| --- | --- | --- | --- |
| tufte-css | https://github.com/edwardtufte/tufte-css | MIT, "Copyright (c) 2014 Dave Liepmann" | #fffff8 page, 55% text column with sidenotes floated into the margin, italic headings, thin link underlines (read `tufte.css`) |
| yomitan-eink-css | https://github.com/Mansive/yomitan-eink-css | MIT, "Copyright (c) 2026 Mansive" | Hollow tags (white fill, black outline), square corners, no shadows or animation (README and `eink-css.css`) |
| NES.css | https://github.com/nostalgic-css/NES.css | MIT, "Copyright (c) 2018 B.C.Rikko" | 4 px container border, the container title sitting on the top border on the page colour (`scss/elements/containers.scss`) |
| Homer | https://github.com/homer-dashboard/homer | Apache-2.0 | Service cards: card background and shadow, rounded corners, status dots (`docs/theming.md`) |
| github-markdown-css | https://github.com/sindresorhus/github-markdown-css | MIT, "Copyright (c) Sindre Sorhus" | Alerts: `.25em` left border in #0969da / #1a7f37 / #8250df / #9a6700 / #cf222e and the title in the same colour (`github-markdown-light.css`) |
| XP.css | https://github.com/botoxparty/XP.css | MIT, "Copyright 2020 Adam Hammad, Jordan Scales" | The XP title bar: gradient stops, #0831d9 frame, 8 / 7 px top radii, white title with a dark text shadow (`themes/XP/_window.scss`) |
| Catppuccin palette | https://github.com/catppuccin/palette | MIT | Read for G2 (not built) |
| Solarized | https://github.com/altercation/solarized | MIT | Read for G3 (not built) |
| 10ten Japanese Reader | https://github.com/birchill/10ten-ja-reader | GPL-3.0 | Idea only, for G11 (not built): its `css/themes.css` light themes |
| jp-mining-note | https://github.com/Aquafina-water-bottle/jp-mining-note | MIT, "Copyright (c) 2022-2023 Austin S." | Nothing (layout not described in text) |

### Built in the 2026-12-26 round

| # | Option | Where | Status | Safari notes |
| --- | --- | --- | --- | --- |
| G1 | Look `tufte` ("Tufte") | Look menu, every site page and the popup frame | Built `0c3932a` | Floats and padding only; `text-decoration-thickness` (Safari 12.1+) |
| G4 | Popup style `eink` ("E-ink") | Popup style menu (demo page, both popup userscripts) | Built `8fba4c8` | `outline-offset: -1px` for the hollow badge; flat CSS |
| G5 | Popup style `handout` ("Handout") | Popup style menu | Built `8fba4c8` | `font-variant-numeric` (Safari 9.1+) |
| G6 | Popup style `pixel` ("Pixel frame") | Popup style menu | Built `8fba4c8` | Four box shadows and `display: flow-root` (Safari 13+); no border-image |
| G7 | Tile style `pixel` ("Pixel") | Workspace → Layout → Tile style | Built `dbd92ec` | Box shadows |
| G8 | Tile style `dashboard` ("Dashboard") | Workspace → Layout → Tile style | Built `dbd92ec` | An absolutely placed `::before` dot |
| G9 | Tile style `callout` ("Callout") | Workspace → Layout → Tile style | Built `dbd92ec` | Borders only |
| G10 | Tile style `luna` ("Luna window") | Workspace → Layout → Tile style | Built `dbd92ec` | A linear gradient with hard stops |

Every one was loaded in WebKit at 390 and 1280 px (tiles also 1100 px; the popup styles under Classic and the
2026-12-23 looks and Tufte, with a short and a long headword, pinned): no overflow, overlap, clipped control or text
under 4.5:1 that Classic does not also have. Pictures:
`/mnt/project-files/visual-review/webkit-2026-12-26/zoopdog/`.

### Changed during build (2026-12-26)

| Idea | As written | Built | Why |
| --- | --- | --- | --- |
| G6 | Frames stopping short of the 📌, like Receipt's slips | Frames span the card; the 200 px minimum moves from the senses to the frame | WebKit: the frame measures the card at width 0, where a right margin does not count, so the senses' 200 px ran past the frame by the pin room |
| G8 | A status dot before the name, in the head's row | The dot sits in the head's left padding, absolutely placed | WebKit: a dot in the row pushed the ⋯ of a two-chip head out of the tile at 390 px |
| G8 | Homer's 3 px hover lift | No lift | Tile styles add no motion (tested) |
| G1 | Sidenotes from 1024 px | Sidenotes above the phone breakpoint, back in the column at 700 px | Looks use only the site's 700 px breakpoint and the tablet block (tested); the guide's columns still fit at 701 px |
| G1 | The guide heading's own italic on the page | One more type selector (`body #legend h2`) | look-site.css's shared heading rule tied the lifted scope and loads later |

### Real-browser check (WebKit, 2026-12-26)

All site pages (index, popup demo, pronunciation, homophones, notation guide) under every look, at 390×844 and
1280×900; the demo's popup frame under every look and every popup style (short headword "hạnh phúc", long "hai
mươi", pinned); the Workspace under every tile style and layout at 390, 1024, 1100, 1200, 1279 and 1280 px.
Measured: horizontal overflow, elements past the viewport, intersecting boxes (line boxes for inline elements, text
ranges against the 📌), controls cut by a clipping ancestor, text contrast on the computed background (screenshot
samples where a gradient or pseudo-element paints it), and errors recorded in the page. Faults found and fixed:

| Fault (measured) | Where | Fix |
| --- | --- | --- |
| Dialect switches muted ink on ochre, 4.27:1; the three dialect names on one panel colour instead of leaf / rose / ochre | Đông Hồ, pronunciation and homophones | `cd7dfc0`: look-site.css (loaded later) won; class-lifted copies of those colours |
| The three dialect names on one green-grey panel instead of sky / sun / coral | Chunky | `cd7dfc0` (same cause; the owner question in `docs/TODO.md` about lifting Chunky's scope is answered by this) |
| Frame headword the accent on the accent, 1:1 (an empty teal bubble); the card 92 px wide with the pronunciation 84 px left of the frame | Conversation, popup frame | `ba7f975`: colour lifted over look-popup.css's two-id rule; bubbles pushed right by auto margins (an end-aligned item in a width-0 measurement overflows left, outside it); the senses keep the 200 px minimum |
| Frame headword accent red on the lacquer plaque, 1.76:1 | Lacquer, popup frame | `ba7f975`: gold letters lifted |
| At the end of a long homophones list the footer tab was covered at every scroll position (credits not visible or clickable) | Classic and 19 looks (all but the five layout looks, which put the footer after the page), ≥ 1024 px | `f4a7f9b`: 40 px of bottom padding on #main (its margin does not count in the page's scroll height) |
| The ⋯ of the Compare layout's Reading tile cut off (350..382 of 366 px) | Workspace, Window tile style, 390 px | `dbd92ec`: thinner islands and gap on phones |

Last round's renderer-only verdicts, now in a real browser:

| Verdict (2026-12-23, WeasyPrint) | WebKit | Measured |
| --- | --- | --- |
| Folder's tab title "touching" its buttons is the renderer's | Confirmed: renderer only | Title, chip and tools 8 px apart (the head's gap); ⌃ and ⋯ 2 px (their own gap, as on Board) |
| Bento's home tiles over the footer at 390 px is the renderer's | Confirmed: renderer only | No tile intersects the footer |
| Bento's empty homophones page at 1280 px is the renderer's | Confirmed: renderer only | 30 results laid out and painted (the footer-tab fault above is a separate, real one) |
| Worry: Board / Folder Reading tiles clip the ⋯ at 1024-1279 px | Refuted | The ⋯ has 9 px to spare on Board and 123 px or more on Folder at every width and layout; the only clipped ⋯ was Window's at 390 px |

Seen and left as they are: the Split look's popup card is narrow (101 px body) by its own rules, and nothing is cut
off; the notation guide's audio comes from Wikimedia (blocked in the check, no layout effect); Nôm characters show
as boxes in the check because the environment has no Nôm font (`Nom Na Tong` is a local font on the owner's
devices). Not verifiable here, so not changed: `css/look-popup.css` and `css/look-site.css` still use CSS nesting for
Pocket / Flashcard / Glossary and the layout looks; Safari 16.5-17.1 drops nested rules that start with a type
selector (`h1 { … }` inside a rule), so those parts may not apply on an iPhone that has not updated past iOS 17.1.
WebKitGTK 2.52 applies them. Still for a device: everything above on the Mac and in Stay on the iPhone; the
userscripts need `make rebuild-userscripts` and a release before an installed copy shows the new popup styles.

## 2026-12-28 round: the same styles on every page

The owner asked for styles that reach every page, in all three repositories, with tests that hold it. The five site pages
(home, homophones, guide, pronunciation, popup demo) already had the same looks and are held to them by
`test/look.test.js` and `test/look-styles.test.js`. The Workspace was the exception: whatever look was chosen, it kept its own colours.

| Idea | Kind | Verdict |
| --- | --- | --- |
| **Site look**: the Workspace in the palette of the look chosen on the other pages | Tile style | **Built**: Workspace → Layout → Tile style → Site look; `test/workspace-site-look.test.js` |
| The site look on the Workspace by itself, without a choice | Behaviour | Not built: a saved layout with Board's colours would change under people who never asked |
| Porcelain, Sashiko, Batik, Hanji (book-translator's new looks) | Look | Not built here: they are drawn for lists and sheets; Đông Hồ, Lacquer and Ink are this site's own crafts |

The dialect chips, tone contours and notices keep their colours under Site look, because the colours mean something.
