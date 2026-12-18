# Aesthetic pass: a nicer Classic (2026-12-18)

## The request

Owner, 2026-12-18 00:43: "improve the visual pleasure and ui asetical according when checking"; 02:24, quoting
that line: "Not only fixing bugs but this is a feature request". The morning round
([2026-12-18-responsive-polish.md](2026-12-18-responsive-polish.md)) made sizes consistent; this round is a visible
design upgrade of the look the owner sees every day: **Classic** (no Look chosen) on every website page, the popup
frame, and the userscripts' own injected UI (the 喃 toggle, the popup dictionary panel, the -local buttons, bars and
Nôm modals).

Still binding: every element stays (nothing removed, hidden, renamed, relabelled or reordered; no new controls);
light only; text ≥ 4.5:1, UI parts that carry meaning ≥ 3:1; no network fonts, images or `url()`; no JS animation;
generated CSS is rebuilt from Stylus; the morning round's guarantees (one height per control group, 44 px touch
targets, 16 px touch fields, the 6 px control radius, no phone overflow, the docked 喃 tab) and its tests stay.
The userscripts keep their behaviour, `#zoopdog_search`, endpoints and settings.

## How Classic is scoped

The looks (`css/look.css`) override Classic property by property, so a new Classic property (a shadow, a gradient)
would leak into every look that does not reset it. Every rule of this round therefore sits under
`:where(html:not([data-zd-display]))` (Stylus `$classic`, `css/design.styl`): it applies to Classic only, and
`:where()` adds no specificity, so the old Classic rules, the media blocks of the morning round and the looks keep
their order. The looks render exactly as before. The userscripts have no looks; their CSS is edited in place.

## Tokens (`css/design.styl`, imported by every Stylus sheet; the userscript CSS mirrors the values)

### Palette (warm neutrals, teal accent, plum brand)

| Token | Hex | Role | Contrast |
| --- | --- | --- | --- |
| `$page` | `#F2ECE1` | page base (unchanged) | — |
| `$page-top` | `#F8F4EC` | top of the page's light gradient | — |
| `$page-tool` | `#E9E2D6` | generators and notation guide page (was `#BFB5AF`, a dark grey-beige) | — |
| `$surface` | `#FFFFFF` | fields, cards, buttons | — |
| `$paper` | `#FBF8F2` | footer, instructions card, popup panel | — |
| `$sunken` | `#F5EFE5` | the dialect columns and guide sections (was `#ECE2D0`) | — |
| `$ink` | `#2B2622` | body text (was the UA black) | 11.6 on tool page, 12.7 on page, 15.0 on surface |
| `$muted` | `#5F574F` | meta text: credits, captions, notes | 5.5 on tool page, 6.0 on page, 6.7 on paper, 7.1 on surface |
| `$accent` | `#26686c` | teal: headers, primary buttons, active toggles | 5.0 on tool page, 5.5 on page, 6.4 on surface; white on it 6.4 |
| `$accent-hi` / `$accent-lo` | `#2E777B` / `#1F5A5E` | top of the teal gradients / hover and pressed | white on them 5.2 / 7.8 |
| `$plum` | `#8A3C66` | nav, part-of-speech chips (unchanged) | 6.1 on page; white on it 7.2 |
| `$plum-hi` / `$plum-lo` | `#93466F` / `#7D365C` | nav gradient | `#F2ECE1` on them 5.3 / 7.0 |
| `$tint-accent` | `#E6F0EF` | teal-tinted fills (hover, chips) | teal on it 5.5 |
| `$tint-plum` | `#F5E8EF` | plum-tinted fills (part of speech, emphasis) | plum on it 6.1 |
| `$hairline` | `#E2D8C9` | decorative dividers only (never the only boundary of a control) | — |
| `$control-line` | `#857A70` | borders of fields and secondary buttons | 3.3 on tool page, 3.6 on page, 4.2 on surface |
| `$focus` | `#05698a` | keyboard focus ring (unchanged) | 4.8 on tool page, 5.3 on page, 6.2 on surface |

### Type (1.2 ratio, system faces after Fira Sans)

The site keeps its existing Fira Sans import (300 / 800); this round adds no font and puts the system UI faces
behind it (`system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`), as the userscripts already do.

| Token | Size | Use |
| --- | --- | --- |
| `$fs-meta` | 13 px | status pill, credits, captions, labels (labels in small caps get 0.06 em tracking) |
| `$fs-small` | 14 px | instructions, card text |
| `$fs-body` | 16 px | body, toggles |
| `$fs-h3` | 19 px | card titles |
| `$fs-h2` | 23 px | column and section headers |
| `$fs-display` | 40 px | the "Zoopdog" title |

Reading text: line-height 1.6 (1.7 for the instructions), measure ≤ 68 ch in the guide. Counts take
`font-variant-numeric: tabular-nums`.

### Space, radius, elevation, motion

- Space: 4 / 8 / 12 / 16 / 24 / 32 / 48 px (`$s1`…`$s7`).
- Radius: chips 4 px, controls 6 px (the morning token, unchanged), cards 12 px, pills 999 px.
- Elevation, all from the ink colour: `$shadow-1` `0 1px 2px rgba(43,38,34,.06), 0 1px 3px rgba(43,38,34,.08)`
  (resting controls), `$shadow-2` `0 2px 4px rgba(43,38,34,.05), 0 8px 20px rgba(43,38,34,.08)` (cards),
  `$shadow-3` `0 4px 10px rgba(43,38,34,.08), 0 18px 40px rgba(43,38,34,.16)` (popups).
- Motion: 120 ms (press), 160 ms (hover), `cubic-bezier(.2, .7, .2, 1)`; colour, background, border, shadow and a
  1 px lift only; every new transition sits inside `@media (prefers-reduced-motion: no-preference)`. Nothing under
  the generators' `#output-row` moves (it is rebuilt on every keystroke), and no tone canvas is rotated or scaled.

## Per page

- **Every page (shell).** The page gets a faint top-to-bottom gradient; text is ink, not black. The plum nav gets a
  soft vertical gradient and a shadow line; links show a tinted pill on hover (not an underline), the active link
  is a raised beige pill; the Look picker is a bordered white field. The footer is a paper card with a hairline and
  an upward shadow, its text muted. Focus rings keep 2 px `$focus` and add a soft glow on fields.
- **Home.** The mascot casts a soft shadow; "giúp đọc" is a plum-tinted chip; "Zoopdog" is a 40 px teal gradient
  title with a card shadow; the English line is muted. The two start cards become 12 px cards: the install card a
  teal gradient, the demo card white with a hairline; both lift 1 px with a deeper shadow on hover.
- **Popup demo.** The status pill gains a coloured dot by state (teal ready, amber stale, red unavailable) and a
  hairline; Retry is a primary button with hover, press and focus states. The instructions sit on a paper card
  (the mascot keeps its gutter); the Shift key is drawn as a light key cap. The dialect menu and the sample text
  are white fields with a 1 px control border, a card shadow and a teal focus glow (the text box was a 5 px cyan
  frame). The credit line is muted.
- **Pronunciation and homophones.** The page turns from grey-beige to the light tool tone; the text box is a white
  card field; the dialect toggles read as a segmented row: white with a control border, a teal tint on hover, a teal
  fill with a shadow when on, a 1 px press. Each dialect column is a sunken card with a teal gradient header (23 px)
  and a shadow; the homophone count is a tabular pill, homophone rows are lightly striped and highlight on hover,
  "Show all" is a secondary button.
- **Notation guide.** Same tool page; each section is a sunken card with a teal gradient header; symbol rows are
  separated by hairlines, descriptions get a 1.6 line height and a reading measure; the note and the row labels
  are muted. The phoneme chips keep their colours and shapes (they carry meaning).
- **Popup frame.** Paper background, the headword in teal, part of speech as a plum-tinted chip, teal list markers,
  hairline separators between entries.
- **Userscripts.** The popup panel: paper card, hairline border, 12 px radius, `$shadow-3`, ink text, tinted part of
  speech chip, hairline separators; the "+ Đánh dấu Nôm" button gets hover, press and focus states. The -local
  buttons, the selection bar and the Google tool pill get tinted hover and press states; the Nôm modals get a
  softer layered shadow, field hover and focus glows, button press states. The 喃 toggle: a raised plum disc with
  an inner highlight and a deeper shadow on hover (same sizes, colours and positions as this morning).

## Status

| Item | Status |
| --- | --- |
| Tokens (`css/design.styl`) and the Classic scope | Done (`07b684d`) |
| Shell, home, popup demo | Done (`07b684d`) |
| Generators, notation guide | Done (`a836e02`) |
| Popup frame | Done (`c5bd442`) |
| Userscript UI (popup card, -local buttons, bars, modals, 喃 toggle) | Done (`2d3bb43`) |
| Tests (`test/aesthetic-pass.test.js`) | Done (`bc71aa1`) |
| Before / after sheets | Done (outside the repository, below) |

## Checks

- `test/aesthetic-pass.test.js`: the tokens exist (a 1.2 scale from 16 px, the 4 / 8 spacing, radius, three
  shadows, short motion) and every Stylus sheet imports them; every palette pair above meets its ratio; every
  rule of the layer is scoped to Classic, none matches a page under any of the eight looks, and they do reach
  the pages in Classic; every new transition or transform sits under `prefers-reduced-motion: no-preference`,
  none under `#output-row`, none rotates or scales (the userscript CSS and the 喃 toggle too); no network
  `url()` (the site's older Fira Sans import is the one exception); the pages carry the new surfaces, and
  text on them reads at 4.5:1 and field and button borders at 3:1, measured in the resolved cascade. Every
  test fails on the CSS before this round.
- The morning round's tests (`test/responsive-polish.test.js`), the element inventory (`test/ui-layout.test.js`,
  fixture unchanged), the looks' tests and the contrast tests of earlier rounds pass unchanged. The test cascade
  helper now drops nested `:where()` groups from specificity, as a browser does.
- Renders (WeasyPrint, from jsdom snapshots): Classic before | after at 390 and 1280 px for every page family,
  the popup frame, the userscript popup over a mock page with the 喃 toggle, and the Add Chữ Nôm entry modal:
  `/mnt/project-files/visual-review/aesthetic-2026-12-18/zoopdog/*-sheet.png` (not in the repository).
  Conversation and Glass were rendered before and after on every page at both widths: pixel-identical, so the
  looks are untouched.
- Render limits: WeasyPrint has no `position: sticky`, draws box shadows coarsely (thin lines at the corners of
  a shadow), draws `<select>`s and form fields its own way (the modal's fields and its Save button do not lay out
  as in a browser, before and after alike), lays out the home page's start cards' text past their box (a flex
  column it sizes wrongly, before and after alike), and has no hover, focus or motion: those states follow from
  the CSS and the tests, not from the renders.
