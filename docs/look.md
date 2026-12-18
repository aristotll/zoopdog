# Website Look

The website has one **Look** menu. **Classic** is the default, the site's own design (refined on
2026-12-18, `docs/2026-12-18-aesthetic-pass.md`): the site uses its default palette. Other looks turn each page into a different kind of page
with the same elements: the same controls, links, labels and text, in the same reading and
keyboard order. Nothing is added, hidden, reordered or relabelled; only the arrangement and the
colours change. All looks are light (owner, 2026-12-14).

Four more looks (Glass, Paper, Lacquer, Press) keep the arrangement close to Classic and change the
material instead: depth, texture, typography and a little motion.

The owner asked for the picker on 2026-12-17 ("Add a picker"); the arrangement looks come from
`docs/2026-12-17-display-styles.md`, which maps every element of every page into each look, and the
effects looks from `docs/2026-12-17-visual-effects.md` ("add more styles for all pages ... more
innovations for visual affects", same day).

| Look | Kind of page | What changes |
| --- | --- | --- |
| **Classic** | the site's own design | Nothing (its own rules in `css/style.styl` and the other page sheets; the 2026-12-18 design layer is scoped to Classic with `:where(html:not([data-app-look]), html[data-app-look="classic"])`, so no look inherits it). |
| **Conversation** | a chat thread | What you typed or pointed at is your bubble on the right; the dialect readings, homophones, notation descriptions and the popup's senses answer as bubbles on the left under a speaker name; headings become day dividers; dialect switches and the home page's start links become quick-reply chips. |
| **Ledger Sheet** | a ruled sheet | Dialects become row headers beside their reading; homophones and senses become numbered ruled rows (CSS counters, from the page's own order); the notation guide is a symbol / description table; buttons are square and joined into segmented groups; the nav is a tab strip. |
| **Split** | master and detail | The nav is a left rail; each tool page puts what you set (the text, the dialect switches, the dictionary status and instructions, the headword) in a left pane and what comes out in a right pane. |
| **Deck** | flashcards | What you study is a big card front (the typed text, a reading, an IPA, a symbol, the headword); its explanation is the card back; lists become spreads of small cards on a stacked-deck edge; the nav is a row of index-card tabs. |
| **Glass** | frosted glass | An aurora mesh page (four soft radial gradients); the nav, the input, the dialect blocks, the notation lists, the index panel and the demo's boxes are frosted panes (solid white where the browser has no `backdrop-filter`); the primary start link has a holographic foil edge; focus has a soft glow. |
| **Paper** | sheets on a desk | A grained desk; panes are paper sheets with a soft shadow and a strip of washi tape; the input and the demo's sample text are ruled notebook paper with a red margin; homophones are sticky notes; the start links are tilted instant-photo cards; notation sections are index cards under tape labels. |
| **Lacquer** | sơn mài, light | Ivory with a faint eggshell crackle; headings are deep lacquer plaques with gold-leaf letters; panes have a gold inlay; rows are ruled in gold; the index title's gold rule catches the light once. |
| **Press** | newsprint | A serif reading face; the index is a front page (masthead between rules, a drop cap); the dialects are columns split by column rules; homophones are classified lines; notation sections are newspaper sections with the symbol in a margin column and a drop cap on the note. |

On phones (700 px and narrower, the site's own breakpoint) every look stacks in reading order:
Split's rail becomes the top bar and its panes stack, Ledger's row headers sit above their cells,
Deck's card backs go under the fronts, Press's columns become one. Nothing overflows the screen.

## Motion and cost (the effects looks)

| Effect | Looks | Where | Cost |
| --- | --- | --- | --- |
| Press depth (1-2 px sink, 0.1-0.12 s) | all four | dialect switches, start links | a transform transition |
| Focus glow (ring + halo) | Glass | every focusable element | a box-shadow on focus only |
| Entrance stagger (0.45 s, 60 ms apart) | Glass, Paper | the index panel's parts | once per load (a static page) |
| Scroll reveal (rise 12 px) | Glass, Paper | notation guide rows | only where `animation-timeline: view()` exists; still elsewhere |
| Senses stagger (0.3 s, 30 ms apart) | Glass, Paper | the popup frame's senses | once per popup |
| Loading shimmer (1.4 s loop) | all four | the dictionary status line while it has no state yet | one pill; stops when the state arrives |
| Gold-leaf sweep (0.6 s) | Lacquer | the index title's gold rule | once per load |
| Frosted glass (`backdrop-filter`) | Glass | the nav and at most four panes per page | the costliest effect; never on rows; a solid fallback |
| Textures (inline SVG noise) | Paper, Lacquer | the page background | rasterised once; at most 7 % ink |
| Soft shadows | Glass, Paper, Lacquer | one pair per large pane | none on rows, notes or senses |

The generators rebuild their results on every keystroke, so nothing under `#output-row` animates.
Nothing is turned or scaled that holds a tone canvas (the canvases measure their word). Under
`prefers-reduced-motion: reduce` every animation and transition of the four looks is off.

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
