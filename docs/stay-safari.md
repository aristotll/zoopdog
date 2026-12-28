# The userscripts in Stay (Safari on iPhone, iPad and Mac)

The owner runs the release userscripts (`dist/*.user.js`: popup, nom-ruby, cjk-ruby) in
[Stay](https://apps.apple.com/app/id1591620171) on iPhone Safari. Everything else was tested in Violentmonkey
on Chrome. This page is what Stay does differently, what the scripts do about it, and how it is tested.

Source: Stay is open source (MPL-2.0) at <https://github.com/shenruisi/Stay>. The newest public code is the
`turbe-engine` branch, extension version 2.3.5 (July 2023); the App Store build is newer, so the rules
below are what that source does. **[UNCLEAR]** whether today's app still decides the same way; on that
branch the decision in `Tampermonkey.m` has an early `return` and looks mid-rewrite.

## What Stay does that matters to us

| Area | Stay (from its source) | Violentmonkey on Chrome | Effect on us |
| --- | --- | --- | --- |
| Where the script runs | `@inject-into content`/`page` is obeyed. With `auto` or none, Stay guesses from the text (`Tampermonkey.m`, `conventScriptContent`): **page** when the script grants or uses `unsafeWindow`, writes `window.<name>` for a name off its list of standard members, or contains three dots before a name (spread/rest) anywhere, comments and strings included. Otherwise **content** (its isolated world). | Page by default, falls back to content when CSP blocks | All six builds were guessed **page** (`window.clearTimeout`, `window.trustedTypes`, `[...x]`). Fixed: they are now guessed **content** |
| Page world | An inline `<script>` appended to `document.body` at `interactive` (even for `document-start`). Refused by a page's CSP (Stay retries in the content world for `script-src` only) and by Trusted Types (no retry). Every granted GM function is also put on the page's `window`, so the site's own scripts can call them, `GM_xmlhttpRequest` included | | Reason to stay in the content world |
| Comments | Only lines that start with `//` in column 0 are dropped before the guess and the run | | Checked: dropping them removes comments only |
| `GM_xmlhttpRequest` (content world) | Made by the extension's background page. Calls `onload` **only for a 200** (or 0). An HTTP error, a cut connection and a timeout call **no callback at all**. Returns nothing (no `abort`). Defined whether granted or not | All callbacks, returns `{abort}` | A request that fails would hang forever. Fixed with watchdogs (below) |
| `GM_xmlhttpRequest` (page world) | Details go through `JSON.stringify` (a `FormData`/`Blob` body is lost); returns `{abort}` | | We send strings only |
| `@connect`, `@updateURL`, `@downloadURL` | Not in Stay's metadata grammar: skipped, not refused. No `@connect` check at all | Checked | None |
| `@grant` | A grant outside Stay's list makes the install fail once the script's text uses that name. All of ours are on the list | | None |
| `GM_getValue` | Synchronous, from the values read when the script started; numbers and objects keep their type | | None |
| `GM_addStyle` | Appends a `<style>` to `<head>`; does nothing when there is no `<head>` yet; returns nothing | Returns the element | We never use the return value |
| `GM_info.script.name` | Holds the **@namespace**, not the @name | The @name | The (Local) CJK build read "(Local)" from it and so never asked the local server under Stay. Fixed: the builder writes the flag in (`BUILT_AS_LOCAL`) |
| `GM_setClipboard` | Granted or not, it does nothing in the content world | Copies | Only the (Local) popup uses it, with a fallback |
| `@require` | Injected separately into the same world before the script | Same scope | `ToJyutping` is found either way |

## What was changed for Stay

- **Content world for every build.** `window.clearTimeout` and `window.trustedTypes` are reached through a
  variable that holds `window` (`zdClearTimer`, `host.trustedTypes`); a string index would not do, because the
  minifier writes `window['x']` back as the dotted form. Spread and rest syntax were replaced by small helpers
  (`codePoints`, `setToArray`, `zooUnique`, `arguments`), never by `Array.from`, which Prototype.js pages
  replace. Comments avoid the two patterns too. `test/stay-compat.test.js` fails when any build, readable or
  minified, would be guessed **page**.
- **No request hangs under Stay.** `request()` in `cjk-ruby-transport.js` settles once, and a watchdog
  (deadline + 1.5 s) falls back to `fetch` when the manager never answers. The (Local) popup's notes stream
  (`zooStreamNotesAll`) gives up after its timeout + 5 s, so the per-channel requests run. The (Local) transport
  already had its own watchdog.
- **Readings stay out of a selection.** Safari knows only `-webkit-user-select`, so the readings were selected with the words, and
  the term marked for Nôm was "kinh tế經濟". The rule has both forms now, and the term and its sentence are read without readings
  whatever the browser gives (`zooSelectionPlainText`). Not yet seen on the iPhone.
- **The (Local) CJK build knows it is local** without `GM_info.script.name`.

We did not add `@inject-into content`: it would also move Violentmonkey on Chrome out of the page, which was
never tested there.

## How it is tested

- `test/stay-compat.test.js` (part of `make verify`): every build is accepted by Stay's metadata rules and
  guessed **content**, the minified release copies too; dropping column-0 comments changes only comments;
  each build runs in jsdom inside Stay's content wrapper (`async function gm_init`, GM functions declared in
  it) with Stay's GM behaviour (`scripts/lib/stay-model.js`); the two requests settle when Stay never calls back.
- `make stay-webkit` (not part of verify): the minified release builds in WebKit, Safari's engine, on an
  emulated iPhone 15 (touch screen, phone width), in Stay's content world: a tap shows the popup and it fits the
  width, nom-ruby annotates (also text added later, also on a page whose CSP refuses inline scripts),
  cjk-ruby puts Jyutping on Han text. GitHub Actions runs it on Linux for every pull request and every push to
  master or a `claude/` branch, and on macOS too for a pull request, master and the working branch, or by hand
  (`.github/workflows/stay-webkit.yml`: a Mac is often not to be had), so no local machine needs WebKit;
  first run 2026-12-20, 13 of 13 checks passed on both. Locally it needs `npx playwright install webkit` once.

## What only the real iPhone shows

- **Stay's real choice of world**: open the script in Stay; its detail page or the Safari console
  (Develop menu on the Mac, with the iPhone connected) shows whether it was injected as page or content.
- **Taps**: a tap on a word shows the popup and does not also follow a link or select text.
- **Fonts**: rare Nôm characters are drawn, not boxes. They come from jsDelivr in pieces, so a site with a strict
  `font-src` can still refuse them unless Nom Na Tong is installed on the phone.
- **Memory**: the popup embeds the whole dictionary (about 6 MB minified); iOS reloads a tab that uses too
  much memory.
- **Reddit, the first line without Nôm** (seen 2026-12-20 on a translated ad title in iPhone Safari: the
  next lines of the same sentence had their readings). Not reproduced in WebKit 2.52 (WebKitGTK) with plain,
  clipped (`overflow: hidden`, fixed `line-height`), line-clamped and inline-block blocks: WebKit grows the first
  line to hold its reading in all of them. **[UNCLEAR]** cause; candidates are a box that clips or an element
  painted over the reading. The Stay menu now has **Nom Ruby: report hidden readings**: on the page, open Stay's
  menu, tap it, tap Copy, and send the text. It names, for each reading on screen that does not show, the reason
  (hidden by its style, flattened, no box, clipped by `<element>`, painted over by `<element>`) and the boxes
  around it. Found on the way: WebKit's `-webkit-line-clamp` counts a ruby's reading as a line, so a clamped
  block with readings shows fewer lines than it should.

The release nom build was also run in WebKitGTK 2.52 (Ubuntu 24.04, `gir1.2-webkit2-4.1`) inside Stay's content
wrapper: it annotates, and the report finds a reading that a positioned block paints over.

Stay for Mac (same app, Mac App Store) with Safari's Web Inspector is the quickest way to look at a page in
the real Stay; the iOS Simulator runs Safari but cannot install Stay from the App Store.
