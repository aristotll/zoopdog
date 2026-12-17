# Website Look

The website has one **Look** menu. **Classic** is the default and is exactly the site as it was:
it uses the classic appearance. The other looks turn each page into a different kind of page
with the same elements: the same controls, links, labels and text, in the same reading and
keyboard order. Nothing is added, hidden, reordered or relabelled; only the arrangement and the
colours change. All looks are light (owner, 2026-12-14).

The owner asked for the picker on 2026-12-17 ("Add a picker"); the looks come from
`docs/2026-12-17-display-styles.md`, which maps every element of every page into each look.

| Look | Kind of page | What changes |
| --- | --- | --- |
| **Classic** | today's site | Nothing. |
| **Conversation** | a chat thread | What you typed or pointed at is your bubble on the right; the dialect readings, homophones, notation descriptions and the popup's senses answer as bubbles on the left under a speaker name; headings become day dividers; dialect switches and the home page's start links become quick-reply chips. |
| **Ledger Sheet** | a ruled sheet | Dialects become row headers beside their reading; homophones and senses become numbered ruled rows (CSS counters, from the page's own order); the notation guide is a symbol / description table; buttons are square and joined into segmented groups; the nav is a tab strip. |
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

The userscripts also use the shared Look registry and maintain their own preference in userscript storage.

## Storage

- `localStorage["app.look"]` holds only the look id, per origin and browser profile.
- Nothing stored, a stale or unknown value, or storage that throws: Classic.
- If storage is denied, the menu still switches the page; the choice is just not kept.
- Other tabs of the same site follow a change at once (the `storage` event); another host, port,
  browser profile or device does not.
- The choice is never sent to a server. The only message that carries it is the page's own
  `look` message to its popup frame (`zd-extension/js/zd-popup-protocol.js`).

## How it is built

The single registry and picker controller live in `zd-extension/js/zd-looks.js`.
`js/look-site.js` persists the site choice and binds the control in `look-control.pug`.
The popup page sends its current choice to the sandboxed frame using the shared popup
protocol. The frame applies it through the same registry. `css/look.styl` and its
partials provide the Conversation, Ledger Sheet, Split and Deck arrangements, compiled to
`css/look.css`; the other looks use `css/look-tokens.css` and `css/look-site.css`.
The selected id is exposed as `data-app-look`. The default is `classic`.

To add a look, extend the shared registry, supply scoped styles for the website,
iframe and userscript surfaces, and run `make verify` and `make browser-smoke`.
Check all pages at phone and desktop widths with `scripts/look_sweep.js`.
