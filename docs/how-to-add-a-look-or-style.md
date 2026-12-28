# How to add a Look, a popup style or a Workspace tile style

Three switchable surfaces, each with Classic / Standard / Board first and the default. A new option is one
registry line, one block of CSS in a source file, a rebuild of the generated sheet, and tests. Owner rules that hold
for every option: light only; same DOM, controls, labels and order (only arrangement and colour change); Classic
stays the default; Safari/WebKit-safe (the owner runs the userscripts in Stay on iPhone Safari).

## 1. Where each kind lives

| Kind | Registry (id + menu label, in menu order) | Source CSS (edit this) | Generated (never hand-edit) | Applied as |
| --- | --- | --- | --- | --- |
| **Look** (every site page, the popup frame, the userscript popups' palette) | `options` in `zd-extension/js/zd-looks.js` | tokens and `@import` in `css/look.styl`; rules in `css/look-<id>.styl`; the shared `--zd-look-*` palette in `css/look-tokens.css` (hand-written, also inlined into the userscripts) | `css/look.css` | `html[data-app-look="<id>"]`, stored in `localStorage["app.look"]` (site) or `GM_*` `app.look` (userscripts) |
| **Popup style** (the dictionary card: demo page and both popup userscripts) | `popupStyles` in `zd-extension/js/zd-looks.js` | a section in `css/look-popup.css` (hand-written CSS, no build step) | none (the userscript builds inline the file) | `[data-zd-popup-style="<id>"]` on `html.zd-look-frame` and on `#zoopdog-userscript-popup`; stored as `zd.popup-style` |
| **Tile style** (Workspace tiles) | `ZD_WS_TILE_STYLES` in `js/workspace/ws-skin.js` | a block under "Tile style" in `css/workspace.styl` | `css/workspace.css` | `html[data-zd-ws-skin="<id>"]` (Board removes the attribute); stored as `zoopdogWorkspaceTileStyle`, apart from layouts; `?reset` clears it |

A new look reaches the Workspace too: its tile style **Site look** reads `app.look` and `css/look-tokens.css`, so the palette in that
file is all it needs (`test/workspace-site-look.test.js`).

Append new options at the end of their list: a stored id that is no longer listed falls back to the default, and
tests pin the order of earlier rounds (`test/popup-styles-1223.test.js` pins its four after Script & Meaning).

## 2. Writing the CSS

**Look.** Copy a recent partial (`css/look-tufte.styl`, `css/look-bento.styl`) and keep its header:

```stylus
$site = 'html[data-app-look="<id>"][data-zd-site].zd-look-site:not(.zd-look-frame)'
$frame = 'html[data-app-look="<id>"][data-zd-page="frame"].zd-look-frame:not(.zd-look-site)'
```

The class tests matter: `css/look-site.css` and `css/look-popup.css` load **after** `look.css` and paint every
look's switches, dialect headings, panels and the frame's headword from the shared palette. Without the lift a
look's own colours lose in a real browser even though `look.css` alone looks right (the 2026-12-26 WebKit check
found Đông Hồ's and Chunky's colours painted over that way). Where a shared rule still ties, add one more type
selector (`{$site} body #legend h2`). For the frame's headword use the always-true
`{$frame}:not(#zoopdog-userscript-popup) #zoopdog-popup-body h1 { color: …; font-family: … }`.

Also, in `css/look.styl`: a token block (`--bg --surface --surface2 --text --muted --accent --on-accent --tint
--line --control-line --focus`, plus any look-only names), the id in `$pickerSite`, and the `@import`. In
`css/look-tokens.css`: a `--zd-look-*` block for the frame and userscripts (copy the last one).

Rules `test/look-styles.test.js` enforces for every look: more than 40 rules; every selector under
`html[data-app-look…]`; colours only from tokens (no hex outside token blocks; `transparent` is fine); text pairs
4.5:1, borders and focus 3:1; no `display: none`, `visibility`, `order`, reversed flex, `overflow: hidden`,
`:hover` or generated text; media queries only `(max-width: 700px)`, the 701-1023 px tablet block and
reduced motion.

**Popup style.** Add a section at the end of `css/look-popup.css` that starts with a comment like
`/* -- Popup styles of the <date> round …` (the round tests slice the file at those headers). Selectors:
`:is(html.zd-look-frame, #zoopdog-userscript-popup)[data-zd-popup-style="<id>"] .zd-definition …`. Plain CSS:
**no nesting** (Safari before 17.2 drops nested type selectors; the 2026-12-26 tests check this per round).
Colours `var(--zd-look-ink, #291e17)`-style: the look's palette with the Standard card's colour as fallback. Two
frame facts to design for: the frame measures the card at **width 0** first (`zd-extension/js/frame.js`), so a right
margin, or an item aligned to the end of a column, is not counted and the content then overflows; and a pinned
card shows a fixed 📌 at the top right (Standard keeps 28 px on the headword for it).

**Tile style.** A block `html[data-zd-ws-skin="<id>"]` in `css/workspace.styl` with nested Stylus selectors
(Stylus compiles them flat). Inside Stylus, never write `:is(a, b)` with a comma (Stylus splits the selector there):
write two selectors. Tiles clip their overflow, so anything that must stick out has to be a shadow; per-kind
colours can use `.zd-ws-tile[data-widget="reading"]` etc. No `transition`, `animation`, `transform` or `:hover`
(tested). Check the head at 390 px with two chips (the Compare layout): the head is one row, and every pixel a style
adds to it can push the ⋯ out of the tile.

## 3. Build

```sh
make build-styles      # css/*.styl -> css/*.css (look.css, workspace.css, pronunciation.css, …)
make build-pages       # only if a .pug changed
make check-generated   # the committed .html/.css match their sources (part of make verify)
```

Commit the source and its generated file together. Pug or Stylus only through the make targets; use
`./node_modules/.bin/…`, not `npx`. `npm run format` (Prettier 3.3.3 from `package.json`) for `.js` and the
hand-written `.css`; the generated sheets are in `.prettierignore`.

## 4. Tests to extend

| Kind | Update | Add |
| --- | --- | --- |
| Look | the `LOOKS` lists in `test/look-styles.test.js` and `test/look-preference.test.js` | `test/look-<id>.test.js` (see `test/look-tufte.test.js`): place in the picker, one step back to Classic, the look's own geometry via `lookValue`, and its colours in the browser's sheet order (`builtPage` + `flatRules` for the sheets jsdom cannot parse whole + `cascaded`) |
| Popup style | nothing, unless a test pins the end of the list | `test/popup-styles-<date>.test.js` (see `test/popup-styles-1226.test.js`): menu order, the section is flat and scoped, each style's declarations in the frame and the userscript card |
| Tile style | `STYLES` in `test/workspace-tile-style.test.js` (its no-motion test then covers the new style) | `test/workspace-tile-style-<date>.test.js` (see `test/workspace-tile-style-1226.test.js`): each drawing, contrast of every text colour on its own fill |

A fix for something seen in a browser gets a test that fails on the old CSS: check by putting the old generated file
back (`git show HEAD:css/look.css > css/look.css`), running the test, then rebuilding.

Gates: `make verify` (tests, syntax, `tsc`, ESLint, Prettier, quality ratchet) and `make quality-metrics`.

## 5. Check it in a real browser (WebKit)

`make browser-smoke` / `stay-webkit` need Playwright browsers, which the cloud environment does not download. The
cloud session has WebKitGTK (Safari's engine) driven over WebDriver instead (a small helper outside the repository;
one browser per port). What the 2026-12-26 round did, and what to repeat for a new option:

1. Serve the checkout on `127.0.0.1` (e.g. `python3 -m http.server 8703`); page code must reach nothing outside
   (the notation guide's audio links point at Wikimedia: rewrite or block them in the local server).
2. Phone width: MiniBrowser will not make a window narrower than 447 px, so load the page in a same-origin
   `<iframe width=390 height=844>` and switch the WebDriver context into it; 1280 px can be the window itself.
3. Set the option the way a reader's browser stores it (`localStorage`), reload, and for the popup open the demo,
   wait for "Dictionary ready", dispatch a `mousemove` over a word (the handler takes untrusted events), press Shift
   to pin, then switch into the sandboxed frame (`#zoopdog-popup`).
4. Measure, don't eyeball: `scrollWidth > innerWidth`; elements past the viewport not inside a scroller; pairwise
   `getBoundingClientRect` intersections of headings, buttons, links, chips and the pin (use `getClientRects()` for
   inline elements that wrap, and text `Range` rects against the 📌, since the headword's box includes its pin room);
   controls cut by a clipping ancestor; text contrast against the real background (walk up the ancestors' computed
   colours; where a gradient, image or pseudo-element paints it, sample the screenshot); errors recorded by a small
   script injected at the top of `<head>` by the local server.
5. Repeat at 390 and 1280 (Workspace also 1024-1279) under Classic and a few looks, and save contact sheets outside
   the repository (`/mnt/project-files/visual-review/…`).

A real device (Safari on the Mac, Stay on the iPhone) is still the final check; note what was not seen there.
