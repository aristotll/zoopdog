# Website Look

The website has one **Look** menu. **Classic** is the default, the site's own design (refined on
2026-12-18, `docs/2026-12-18-aesthetic-pass.md`): the site uses its default palette. Other looks turn each page into a different kind of page
with the same elements: the same controls, links, labels and text, in the same reading and
keyboard order. Nothing is added, hidden, reordered or relabelled; only the arrangement and the
colours change. All looks are light (owner, 2026-12-14).

Four more looks (Glass, Paper, Lacquer, Press) keep the arrangement close to Classic and change the
material instead: depth, texture, typography and a little motion.

Three more (2026-12-20; `docs/2026-12-20-style-ideas-research.md`, ideas T1, T3, C1, with C2 inside Specimen)
are type and print looks: Specimen, Exhibit and Đông Hồ. They do not move at all.

Three more came in the same doc's second batch (ideas L2, A1, P1): North to south (a layout look: the dialects as
stations on one railway line), Calm reading (set for reading ease) and Chunky (round shapes on a ledge). North to
south and Calm reading do not move; Chunky's press is its only motion.

Four more came on 2026-12-23 (the same doc, section "2026-12-23 round", R1-R4): Bento (every part of a page a
rounded tile of its own size), Air mail (panels framed by the air-mail stripe, dialect names as stamps), Gạch bông
(the cement-tile pattern of Vietnamese floors as the border band of the nav and of each pane) and Highlighter
(headings swiped with a fluorescent marker, one per dialect). None of them moves.

One more came on 2026-12-26 from a GitHub search (the same doc, "2026-12-26 round", G1): Tufte (a handout:
ivory, a book serif, no boxes, sidenotes on the notation guide). It does not move.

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
| **Specimen** | a type specimen sheet | The Vietnamese (the typed text, the dialect names, homophones, the demo's sample text, the popup's headword) is set large in the site's own Charis SIL with Vietnamese-style diacritics (`cv75`; home and the demo, which do not load `fonts.css`, fall back to the book serif); the English is a small tracked sans; the dialects are numbered specimen rows under a rule; the guide's symbols sit on an even grid. **Tone hues**: under each word a short bar whose hue and pattern say its tone (ngang thin solid, huyền long dashes, sắc dots, hỏi dash and dot, ngã double, nặng heavy), chosen by the word's own tone letters, so where a dialect says ngã as hỏi (Quảng Nam, Sài Gòn) the bar is hỏi's. |
| **Exhibit** | museum labels | A pale gallery wall; every result is a white label panel with its title over a hairline; the home page is the wall text that opens the room (flush left, a large title, an introduction, two labels); guide sections are labels with an introduction; the credits are a small tombstone line. Sans, airy, one umber accent. |
| **Đông Hồ** | a folk woodblock print | Shell paper (giấy điệp) with a faint sparkle; charcoal text and thick printed outlines; an earth-red nav band and headings; the dialect names on leaf, rose and ochre blocks (yellow only ever under charcoal ink); a thin red second outline a little off register behind headings. |
| **North to south** | a railway line | The dialects are already listed north to south (Hà Nội, Quảng Nam, Sài Gòn); each shown one is a station: a white stop ringed in red on one line that runs from the first shown station to the last, the name under the stop, the reading on a white card below. Across over the cards on desktop (the row never wraps, so the line never breaks), down the left beside them on phones; never under a reading. The home page's two start links are a short branch line, the guide's sections stations down the left, the popup's senses hang from its headword. Transit signage: a bold sans, white panels, one red. |
| **Calm reading** | set for reading ease | A cream page; 18 px text (17 px on phones), 1.5 leading, +0.035 em tracking in a local sans with full Vietnamese (Verdana, else Noto Sans or DejaVu Sans); flush left; running text at most 66 characters wide; no italics anywhere; underlined links. Focus is a yellow fill with a thick ink bar under it (fields and menus: a yellow ring with an ink inner edge). The phoneme chips and the IPA line keep their own spacing, so the tone letters stay joined. |
| **Chunky** | round, thick shapes | Big radii and 2 px outlines; the dialect switches, nav links, start links and Retry stand on a 4 px ledge and drop onto it when pressed; cards sit on a static 6 px ledge; a warm page, white cards, one green, sky / sun / coral tints under the dialect names. Plain type, no mascots or bounces. |
| **Bento** | tiles in a bento box | Every part of a page is a rounded tile (22 px corners, no borders, soft tints on a warm grey): the home page is five tiles of a quarter, three quarters and half a row (logo, the Vietnamese line, the title on the accent, the English line, the start links wide and narrow); the generators put the text box in a wide tile beside a narrow tile of dialect switches, each dialect a tile under its own tinted name; the guide's rows are a tinted symbol tile beside a white description tile; the popup's senses small tiles. Wrapping flex, so the order is the page's own. |
| **Air mail** | a letter on envelope paper | The text box, each dialect, the home envelope, the start links, the demo's sample text, the guide's sections and the popup are framed by the diagonal red / paper / blue stripe, text always on plain paper inside; dialect names and guide headings are white stamps with a dashed perforation ring; a double postmark ring beside the home title; nav links are dashed stamp edges over a stripe; a letter serif for the Vietnamese lines. |
| **Gạch bông** | a tiled floor's border | One 24 px encaustic cement tile, drawn with gradients (a mustard dot in a cream ring, terracotta circles where tiles meet, on deep teal), is the nav's bottom band and the border of every pane; text never sits on it; headings are teal plaques with cream letters over a mustard rule; square corners. |
| **Highlighter** | study notes | A white page and plain sheets; each heading swiped by a slanted marker band across its lower half (Hà Nội yellow, Quảng Nam pink, Sài Gòn green, the IPA line blue), carried onto every line a heading wraps to; the home title, key phrase, start-link titles, guide headings and popup headword swiped too; the chosen dialect switch ringed by a hand-drawn loop; ballpoint-blue links. |
| **Tufte** | a Tufte handout | After edwardtufte/tufte-css (2026-12-26, ideas only): an ivory page and near-black ink in the local book serif, italic headings at normal weight, no boxes, panels or shadows (results sit on the page between hairlines), thin underlined links; on the notation guide each section's note is a sidenote in a right-hand column (a float, so the reading order is the page's own), back in the column on phones. |

Classic itself gained five things on 2026-12-20 (`docs/2026-12-20-style-ideas-research.md`), none of them a
menu choice: **fluid type** (the home title, the dialect and guide headings, the generators' text box and the
demo's sample text grow smoothly from a phone to 1240 px, where they reach their old fixed sizes; controls keep
fixed sizes; Classic only), **pattern-coded phonemes** (under each phoneme chip a line in one ink: dotted for a
transition vowel, double for a long vowel or long ending, so the chips no longer rest on colour alone; in every
look, the popup and the Workspace too; the notation guide's Length section says so; `$phoneme-cues = none` in
`css/design.styl` turns it off), and **interlinear ruby** in the nom-ruby and cjk-ruby userscripts (a Nôm reading
of a two-syllable word is spread over both syllables, readings never take the host line's italic, small caps,
upper case or tracking, and a thin white halo keeps them readable over pictures); from the second batch,
**dialect columns that switch as one** (with all three dialects shown, the columns are all side by side or all
stacked, by the width of the row itself, never two and a lone wider third as on 600-900 px windows before;
desktop and phones unchanged; `$dialect-switcher = none` in `css/design.styl` turns it off) and **guide progress**
(on the notation guide a thin line fills along the bottom of the nav as you scroll, where the browser has scroll
timelines and motion is allowed; nothing elsewhere). The IPA line already showed a tone such as ˧˩˦ as one contour
glyph (Charis SIL joins the tone letters by default); `test/joined-tone-letters.test.js` keeps it so.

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
| Ledge press (4 px drop, 0.08 s) | Chunky | dialect switches, nav links, start links, Retry (never "Show all", under `#output-row`) | a transform and box-shadow transition |
| Look morph (cross-fade) | every look and Classic | the whole page, when you pick a look | only where the browser has View Transitions and motion is allowed; the saved look on load and a change from another tab switch at once |

The generators rebuild their results on every keystroke, so nothing under `#output-row` animates.
Nothing is turned or scaled that holds a tone canvas (the canvases measure their word). The tone
contours are drawn on a faint five-level staff in Classic and in every look (2026-12-20): the style comes from
CSS variables on `.zoopdog-word` (`--zd-tone-staff`, `--zd-tone-staff-color`, `--zd-tone-line`, `--zd-tone-dot`,
`--zd-tone-halo`; `docs/2026-12-20-style-ideas-research.md`), set by Classic in `zd-pron.styl` from the tokens in
`css/design.styl`. A look inherits them; one that wants its own contour colours sets these variables under its
`html[data-zd-display]` scope, keeping the line at 3:1 or more against its halo (`test/tone-staff.test.js`). Under
`prefers-reduced-motion: reduce` every animation and transition of the four effects looks and Chunky is off, and
picking a look switches at once. Specimen, Exhibit, Đông Hồ, North to south, Calm reading, Bento, Air mail,
Gạch bông and Highlighter have no motion of their own.

## Where to switch

- **Look**, the last item of the navigation bar, on every page: Home, Popup Dictionary,
  Pronunciation Generator, Notation Guide (its section bar) and Homophone Generator.
- The popup on the Popup Dictionary page follows the page's look. It is a sandboxed frame with no
  storage of its own, so the page sends it the look id before each popup when the look changed.
- A look you pick cross-fades in where the browser has View Transitions and you have not asked for less motion
  (`zdLook.morph` in `zd-extension/js/zd-look.js`); elsewhere it switches at once. The choice is stored at once
  either way, and Classic is one pick away from every look.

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
partials provide the Conversation, Ledger Sheet, Split and Deck arrangements and the
Specimen, Exhibit, Đông Hồ, North to south, Calm reading and Chunky looks, compiled to
`css/look.css` (and, from 2026-12-23, Bento, Air mail, Gạch bông and Highlighter, whose scopes add
`.zd-look-site` / `.zd-look-frame` so they win over `css/look-site.css`, which loads later); the other looks use
`css/look-tokens.css` and `css/look-site.css`.
The selected id is exposed as `data-app-look`. The default is `classic`. A look the reader
picks cross-fades in (View Transitions) where the browser has them and motion is allowed
(`zdLooks.morph`); the saved look on load and a change from another tab switch at once.

To add a look, extend the shared registry, supply scoped styles for the website,
iframe and userscript surfaces, and run `make verify` and `make browser-smoke`.
Check all pages at phone and desktop widths with `scripts/look_sweep.js`.
Do not track (letter-spacing) the IPA line or the phoneme chips: tracking pulls Charis SIL's joined tone
letters apart and moves the chips off their letter overlay (`test/joined-tone-letters.test.js`).
