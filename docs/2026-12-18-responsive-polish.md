# Responsive, consistency and visual polish (2026-12-18)

## The request

The owner wrote on 2026-12-18, from their iPhone (Kuala Lumpur, morning): "fix button size in mobile",
"also check all the ui different size/screen. For icon overlap/size. And ui buttons groups consistency. And
fix any in consistency", and "improve the visual pleasure and ui asetical according when checking". Their
two screenshots (book-translator's home page and its dark phone remote) also show three round floating
buttons over the page on the right edge: a pink 文A, a blue chat bubble with 文A, and a pink 喃.

Still binding: no UI element is removed, hidden, renamed or relabelled (layout, size and styling may change);
light only; Classic stays the default and the looks keep working; text ≥ 4.5:1, UI parts ≥ 3:1; no network
fonts or images; generated files are rebuilt, not hand-edited. The userscripts keep their behaviour, the
`#zoopdog_search` marker, the endpoints and the settings: only size, position, insets, stacking and spacing
change there.

## Where the floating buttons come from

| Button in the screenshots | Source |
| --- | --- |
| Pink **喃** (bottom right) | zoopdog: the Nôm ruby userscript's on/off toggle (`zoopdog-nom-ruby*.user.js`, built from `scripts/userscript/nom-ruby-lifecycle.js` `createToggleButton`). The popup and CJK ruby userscripts make no floating button. |
| Pink **文A** (right edge, a grey half-tab behind it) | Not zoopdog: nothing in this repository draws it (no `文A`, no other fixed round button in `scripts/userscript/`, `zd-extension/js/`, `js/`). It looks like a third-party Safari translation extension's floating ball; this repository cannot change it. |
| Blue chat bubble with 文A | Not zoopdog, for the same reason; also a third-party translation extension or app. |

## How it was checked

- The website pages (index, popupdict in its ready-with-popup and error states, pronunciation, homophones,
  pronguide) and the popup frame (`zd-extension/frame.html`, "the extension UI": zoopdog has no extension
  popup or options page any more, AGENTS.md) were rendered from jsdom snapshots with WeasyPrint at
  320, 375, 390, 430, 768, 1024, 1280 and 1440 px in Classic, and at 390, 768 and 1280 px in each of the
  eight looks. Each stylesheet's media blocks are resolved for the target width; touch rules
  (`pointer: coarse`, `hover: none`) apply at 1024 px and below. A layout pass measured every element box
  for horizontal overflow and the heights in each control group. Tooling and renders:
  `/mnt/project-files/visual-review/responsive-2026-12-18/zoopdog/` (not in the repository).
- WeasyPrint is not a browser: it draws a `<select>` its own way and has no `position: sticky`, so select
  heights and the iOS behaviours below come from the stylesheets (static analysis), not from the renders.
- The userscripts' injected UI (the 喃 toggle in a closed shadow root, the popup, the -local buttons,
  selection bar, review bar, toast and modals) was checked in their CSS and against the owner's screenshot.

## Findings

Kinds: **overlap** (something covers content or another control), **group** (controls in one group differ
in height, radius, spacing or alignment), **touch** (tap target or iOS behaviour on a phone), **overflow**,
**polish** (spacing, type, colour balance).

| # | Page / UI | Width | Kind | Issue | Fix | Status |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | Every site page, Classic, Conversation, Ledger, Deck (the effects looks from about 720 px down) | 701–1023 px (iPad portrait 768–834, phones in landscape 844–932) | overlap | The nav is `position: fixed` above 700 px; between 701 px and about 1000 px its links wrap to two rows (about 70 px) and cover the top of the page: the first line of the text box on the generators, the logo on the home page, the top of the guide. | The nav joins the page flow (sticky) and the footer follows the content up to 1023 px, as on phones; the top margins that made room for a fixed nav become 24 px there (Classic and every look but Split, whose left rail stays fixed). | Done (`4848ca5`) |
| R2 | Every site page, Classic | 320–430 px | polish / overlap | The phone nav keeps the 16 px bold links: 4 rows (about 140 px) at 320 px and 3 at 390 px, and it stays stuck at the top while reading (sticky). The looks already use 13–14 px there. | Links 13 px on phones, as in the looks, with tighter margins and a 4 px row gap (the rows are 32 px touch targets now: three at 390 px, four at 320 px). | Done (`4848ca5`, `fec2f35`) |
| R3 | Nav group (links and the Look picker), every page, every look | all | group / touch | The links are about 23 px tall and the Look `<select>` about 21 px; different padding and radius; both below 28 px on a touch screen. | One nav control height: 28 px with a mouse, 32 px on touch; links are inline-flex boxes centred in it, the select gets an explicit `height` (iOS Safari ignores `min-height` on a native select). Looks whose links are tabs (Ledger, Deck) keep taller tabs on purpose. | Done (`4848ca5`; Split's chevron `0c239c2`) |
| R4 | Look picker and the demo page's dialect menu | touch | touch | Both `<select>`s use a font under 16 px (14 px, and the UA's 13.33 px): iOS Safari zooms the whole page in when one is tapped. | 16 px on touch screens. | Done (`4848ca5`) |
| R5 | popupdict: the instructions' dialect row and Retry | all | group | The dialect `<select>` is the browser default (no height, radius or padding) beside a 32/44 px Retry button; on a phone it drops under its label with a stray 10 px indent. | The label and menu share one wrapping row with a 6 px gap; the menu takes the control height scale (32 px mouse, 44 px touch), the control radius and padding. | Done (`4848ca5`) |
| R6 | pronunciation, homophones: dialect toggles | mouse | group | With a mouse the toggles are inline-blocks 6 px apart (3 px margins), on touch a flex row with a 6 px gap; their 32 px height is incidental. | One flex row with a 6 px gap at every width; the height comes from the scale (32 px mouse, 44 px touch). | Done (`4848ca5`) |
| R7 | Site controls | all | group | Control radii are 5 px (nav links, Look picker, toggles) and 8 px (Retry, Show all). | One control radius, 6 px (Classic; the looks keep their own shapes). | Done (`4848ca5`) |
| R8 | 喃 toggle (Nôm ruby userscript) on any host page | phones | overlap / touch / group | A 36 px circle 12 px from the right and bottom edges, over host content (the owner's screenshot: over a card's text), no safe-area inset (it can sit under the home indicator or a notch in landscape), smaller than a 44 px touch target, dimmed to 55 % so the white 喃 on #B6638F is about 2:1; it has the same z-index as zoopdog's own popup and bars and comes later in the page, so it paints over them. | Touch: a 30 × 44 px tab docked flush to the right edge (inside the safe area): it covers a 30 px strip instead of 48 px, and a finger hits it at the screen edge. Mouse: the 36 px circle stays. Offsets add `env(safe-area-inset-*)`; plum #8A3C66 at 85 % (white text ≥ 5:1 on white or black pages), off #5E5E63; a z-index just under zoopdog's own popup, highlighter and bars; a visible keyboard focus ring. Click and double-click are unchanged. | Done (`a2b7dd5`) |
| R9 | Popup userscript (github build): "+ Đánh dấu Nôm" | touch | touch / group | 28 px on touch, while the -local build's popup buttons and the Nôm review bar's buttons are 44 px there. | 44 px on touch. | Done (`27c6b32`) |
| R10 | Popup userscript (-local): the add / order / blacklist modals' text fields | touch | touch | 15 px inputs: iOS Safari zooms in on focus. | 16 px on touch screens. | Done (`27c6b32`) |
| R11 | Every page and look | 320–768 px | overflow | Measured: no element box ends past the right edge outside a scroller, except the demo page's dialect menu at 320 px in Conversation and Split (326 and 352 px). That one is the renderer's: WeasyPrint draws a `<select>` about 20em wide, a browser sizes it to "Quảng Nam". The measured heights confirm R5: on touch the menu is 31 px beside the 44 px Retry button. | The menu gets `max-width: 100%` anyway (R5). | Done (`4848ca5`) |
| R12 | Popup frame, userscript popup | 320–480 px | overlap | The 📌 pin keeps clear of the headword (padding already reserved), senses wrap. | — | No issue |
| R13 | Host pages under the 喃 toggle | phones | overlap | The userscript cannot add bottom padding to someone else's page without changing that page's layout; the docked tab (R8) is the fix within the rules. | — | Left (by design) |
| R14 | Popup userscript (-local): "Set Chữ Nôm order" modal's Nôm field | all | group / polish | Found while testing R10: the Nôm field's own 20 px (`.zd-nom-order-pick`) loses to `.zd-modal label input` (15 px, more specific), so the Nôm characters are drawn at 15 px like the Latin fields. | The rule names the field inside the modal, so its 20 px applies. | Done (`27c6b32`) |

Counts by kind (an item can be more than one): overlap 4 (R1, R2, R8, R13), group 5 (R3, R5, R6, R7, R8),
touch 5 (R3, R4, R8, R9, R10), overflow 1 guard (R11, a renderer artefact), polish 1 (R2).

## Tokens

One scale per repository, as Stylus variables in `css/metrics.styl` (website) and mirrored by value in the
userscript CSS (plain CSS, one file each):

| Token | Value | Used by |
| --- | --- | --- |
| `$control-h` / `$control-h-touch` | 32 px / 44 px | dialect toggles, Retry, Show all, the dialect menu; the -local and review-bar buttons (28/44 there, unchanged) |
| `$nav-h` / `$nav-h-touch` | 28 px / 32 px | nav links and the Look picker |
| `$radius-control` | 6 px | Classic controls; the userscript popup buttons |
| `$gap-control` | 6 px | toggle rows, the dialect row |
| `$touch-font` | 16 px | every `<select>` and text field on touch screens (no iOS zoom) |

## After the fixes

- **Tablets and landscape phones (R1).** Up to 1023 px the nav is in the page flow (sticky) and the footer
  follows the content, as on phones; Classic and seven looks lose the top margin they kept for a fixed nav
  (24 px there). Split keeps its fixed left rail at those widths; its footer, now after the content, spans
  the content column. Above 1023 px nothing changed.
- **Nav group (R2, R3, R4).** Links and the Look picker are one height (28 px; 32 px on touch). On touch
  the picker is a plain box with a chevron drawn on its label, with 16 px type. The Classic phone nav
  uses 13 px links, as the looks do.
- **Demo page (R5).** Label and dialect menu share a wrapping row; the menu is the Retry button's height
  (32 / 44 px) and radius, with 16 px type and a drawn chevron on touch.
- **Toggles and radii (R6, R7).** One flex row with a 6 px gap at every width; 32 / 44 px; one 6 px radius
  for the Classic controls.
- **喃 toggle (R8).** Touch: a 30 × 44 px tab docked to the right edge; mouse: the 36 px circle. Inside
  the safe area, plum at 85 % (≥ 4.5:1 for the glyph on light and dark pages), focus ring, z-index under
  every other zoopdog layer. Same click and double-click.
- **Popup userscripts (R9, R10, R14).** The github build's Nôm button is 44 px on touch; the -local modals'
  text fields take 16 px on touch; the order form's Nôm field gets its 20 px back.

Tests: `test/responsive-polish.test.js` (nav heights and display in every look at 320, 390, 768 and
1280 px; 16 px touch selects with a drawn chevron in every look; the demo page's menu and Retry heights;
the 6 px radius; the nav position and top room at 701–1023 px in every look; the phone nav type; the
popup buttons and modal fields on touch), the 喃 toggle test in `test/nom-ruby-runtime.test.js` (edge tab,
corner circle, safe-area offsets with fallbacks, z-index under the popup userscript's layers, glyph
contrast), and updated assertions in `test/ui-layout.test.js`, `test/visual-light.test.js` and
`test/look-styles.test.js` (the tablet block may only remove the fixed-nav room, or keep Split's rail).
Each new test fails on the CSS before this round. `test/support/css-cascade.js` gained `viewport(width,
{touch})`, a media matcher for those checks.

Renders: before | after contact sheets at 390, 768 and 1280 px per page family, and `issues-before.md` /
`issues-after.md`, in `/mnt/project-files/visual-review/responsive-2026-12-18/zoopdog/` (not in the
repository). Render limits: WeasyPrint has no `position: sticky` (the harness lays a sticky nav out as a
relative one), draws a `<select>` its own way (its own arrow, its own width, its text at the top of the box), does not
place the picker's chevron (an absolutely positioned `::after` of the inline-flex label) inside the label and
evaluates media against the target width only through the harness's rewrite; iOS behaviours (zoom on
small fields, select height) follow from the CSS and were not seen on a device. Real-device check:
`docs/TODO.md`.
