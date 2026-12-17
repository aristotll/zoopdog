# Website Look

The website has one **Look** menu. **Classic** is the default and is exactly the site as it was:
it sets nothing on the page. The other four looks turn each page into a different kind of page
with the same elements: the same controls, links, labels and text, in the same reading and
keyboard order. Nothing is added, hidden, reordered or relabelled; only the arrangement and the
colours change. All looks are light (owner, 2026-12-14).

The owner asked for the picker on 2026-12-17 ("Add a picker"); the looks come from
`docs/2026-12-17-display-styles.md`, which maps every element of every page into each look.

| Look | Kind of page | What changes |
| --- | --- | --- |
| **Classic** | today's site | Nothing. |
| **Conversation** | a chat thread | What you typed or pointed at is your bubble on the right; the dialect readings, homophones, notation descriptions and the popup's senses answer as bubbles on the left under a speaker name; headings become day dividers; dialect switches and the home page's start links become quick-reply chips. |
| **Ledger** | a ruled sheet | Dialects become row headers beside their reading; homophones and senses become numbered ruled rows (CSS counters, from the page's own order); the notation guide is a symbol / description table; buttons are square and joined into segmented groups; the nav is a tab strip. |
| **Split** | master and detail | The nav is a left rail; each tool page puts what you set (the text, the dialect switches, the dictionary status and instructions, the headword) in a left pane and what comes out in a right pane. |
| **Deck** | flashcards | What you study is a big card front (the typed text, a reading, an IPA, a symbol, the headword); its explanation is the card back; lists become spreads of small cards on a stacked-deck edge; the nav is a row of index-card tabs. |

On phones (700 px and narrower, the site's own breakpoint) every look stacks in reading order:
Split's rail becomes the top bar and its panes stack, Ledger's row headers sit above their cells,
Deck's card backs go under the fronts. Nothing overflows the screen.

## Where to switch

- **Look**, the last item of the navigation bar, on every page: Home, Popup Dictionary,
  Pronunciation Generator, Notation Guide (its section bar) and Homophone Generator.
- The popup on the Popup Dictionary page follows the page's look. It is a sandboxed frame with no
  storage of its own, so the page sends it the look id before each popup when the look changed.

The userscripts (the popup dictionary on other sites, the `-local` selection bar, toast and Chữ Nôm
forms, the Nôm review bar, nom-ruby, cjk-ruby) keep Classic. They have no settings surface, and
the site's choice is stored for the website's origin, which a userscript on another site cannot
read. Giving them the looks needs an owner decision (a userscript menu entry needs a new
`GM_registerMenuCommand` grant in the popup userscript); see `docs/TODO.md`. The previews of the
userscript views under each look are in the 2026-12-17 review folder.

## Storage

- `localStorage["zoopdogLook"]` holds only the look id, per origin and browser profile.
- Nothing stored, a stale or unknown value, or storage that throws: Classic.
- If storage is denied, the menu still switches the page; the choice is just not kept.
- Other tabs of the same site follow a change at once (the `storage` event); another host, port,
  browser profile or device does not.
- The choice is never sent to a server. The only message that carries it is the page's own
  `look` message to its popup frame (`zd-extension/js/zd-popup-protocol.js`).

## How it is built

| Part | File |
| --- | --- |
| Registry (id, label), storage, apply, picker wiring | `zd-extension/js/zd-look.js` |
| The picker markup (one labelled `<select data-zd-look>`) | `look-picker.pug`, included by `includes.pug` and `pronguide.pug` |
| Options from the registry | `scripts/build-site.js` passes `LOOKS` to Pug |
| Tokens and arrangement | `css/look.styl` (tokens) and `css/look-<id>.styl` (arrangement), compiled to `css/look.css` |
| Page hooks | `<html data-zd-page="<page>" data-zd-site>`; the frame has `data-zd-page="frame"` |
| Frame | `ResultFrame.syncLook()` (`showframe.js`) sends `{type: 'look', look}`; `frame.js` applies it |

`zd-look.js` loads in `<head>` without `defer`, so a saved look is on `<html>` before the first
paint. `css/look.css` is the last stylesheet of every page. Every rule in it is scoped under
`html[data-zd-display="<id>"]`; Classic sets no attribute, so no rule applies to it.

## Adding a look

1. Add `{id, label}` to `ZD_LOOKS` in `zd-extension/js/zd-look.js`. Ids are stored in browsers:
   keep published ids stable.
2. Add its token block to `css/look.styl` (the same token names as the others; light only, no
   `prefers-color-scheme` or dark set) and create `css/look-<id>.styl` with `$site` and `$frame`
   scopes like the existing partials; `@import` it from `css/look.styl`.
3. Arrange with flex, grid, floats, columns, size, shape and borders. Do not hide, collapse,
   reorder (`order`, `*-reverse`, `dense`), clip or relabel anything, do not depend on `:hover`,
   and use colours only through `var(--token)`. Keep semantic colours (phoneme chips, POS badge,
   dictionary status) as they are. Put phone rules under `@media (max-width: 700px)`.
4. `make build-pages build-styles`, then `make verify`. `test/look.test.js` checks the registry,
   storage, picker and frame; `test/look-styles.test.js` checks the scoping, token contrast
   (text 4.5:1, UI 3:1), the forbidden rules, and that every page keeps its Classic elements
   under the new look.
5. Look at Classic, the new look and Classic again at desktop and phone widths in a browser.
