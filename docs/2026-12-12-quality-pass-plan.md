# Quality pass plan (2026-12-12)

Three-repo quality pass (book-translator, online-dict, zoopdog): review, plan,
implement and commit, looping until overall code quality has improved by at
least 10% across the three repositories. Scoring rules are in
`book-translator/docs/2026-12-12-quality-pass-plan.md`: per metric
improvement = (baseline - now) / baseline, repo score = mean of its metrics,
overall = mean of the three repos, no metric may get worse.

Baseline commit: `4fe4f7a` (master, 2026-12-02 23:37 +08:00).

## Baseline at 4fe4f7a

| # | Metric | Value | How measured |
|---|---|---|---|
| Z1 | Source JS files outside the JSDoc type check | 64 of 92 | `tsconfig.json` files + transitive imports |
| Z2 | Functions over 80 lines | 30 | brace scan, `scripts/quality-metrics.js` once added |
| Z3 | Source files over 600 LOC | 4 | `wc -l` |
| Z4 | Empty catch blocks (+ `.catch(() => {})`) | 42 | scan |
| Z5 | Same-name helpers defined in 2+ source files | 10 groups | scan |
| Z6 | Unused `scripts/lib` exports | 19 | scan |
| Z7 | Known defects from the review (below) | 6 | this file |
| Z8 | `make test-fast` failures in a checkout without `../book-translator` | 10 | `node scripts/test-fast.js` |

`make verify` (tests, `node --check`, `tsc`, eslint, userscript lint) must stay
green; it needs `npm ci` on Node 24.

## Work items

Edit sources, never generated files; regenerate with `make build-pages
build-styles` and the userscript rebuild targets when a change reaches them.
Leave `js/lib/`, `zd-extension/js/lib/` and the Chu Nom shard store alone.

### Round 1: mechanical

1. `scripts/test-fast.js`: create the same temporary book-translator fixture
   `test-isolated.js` uses when `BOOK_TRANSLATOR_DIR` is unset.
2. Add the five source files that already type-check cleanly to
   `tsconfig.json`; fix the four with one or two errors and add them too.
3. Move duplicated script helpers into `scripts/lib` and extend the
   "defined once" list in `test/scripts-structure.test.js`:
   `splitCandidateText`, `asTextArray`, `loadPlaywright`, `GM_SHIM`, date
   `pad`.
4. Use `atomicWrite` (`scripts/lib/fsutil.js`) for the local userscript and
   the other non-atomic writes Violentmonkey or builds read.
5. Trim the unused `scripts/lib` exports that no caller or test needs.

### Round 2: defects (each with a test)

6. `js/popupdict.js` paste cleanup: greedy `<p.*>` drops paragraphs, the div
   rule lacks `g`, the tag strip also eats `<pre>`/`<picture>`. Extract a pure
   function and test it.
7. `js/popupdict.js` resize creates a new `Highlighter` and canvas each time;
   add `resize()` to `zd-extension/js/highlighter.js`.
8. Both highlighters call `fill()` inside the rect loop, painting earlier
   rects several times; fill once after the loop.
9. `nom-ruby.runtime.js` site fixes are first-match-wins; share the merging
   picker cjk-ruby already uses.
10. `scripts/watch-local-userscripts.js` dies on a shard removed mid-scan;
    catch in `checkAndRebuild`, add `main().catch`.
11. `build-cjk-ruby-userscript.js` reads CSV columns by position; map by
    header name.

### Round 3: structure

12. One word-range walk for both highlighters (`zd-words.js`).
13. Shared `chooseMode` / `registerModeMenu` for the two ruby runtimes.
14. Remove the dead `chrome.*` extension branches in `showframe.js`.

### Round 3: chosen after a fresh review (2026-12-12)

What was left after round 2: item 9 (the one open defect), items 12-14, Z1 56 files outside the
type check, Z2 30 long functions, Z3 4 large files, Z4 40 empty catches. Ranked by value:

1. **Item 9, the open defect.** A `-local` site rule for a host with a built-in fix (reddit.com)
   is hidden behind it in nom-ruby, because `pickSiteFix` returns the first match. Move the
   merging picker cjk-ruby already has into `zd-userscript-common.js` (inlined into both ruby
   runtimes) and use it in both; a runtime test that fails first. Z7 1 -> 0.
2. **Item 13.** `chooseMode` and `registerModeMenu` are the same code in both ruby runtimes except
   the storage key, the menu label and cjk-ruby's `mobileOnly` rules; share them in
   `zd-userscript-common.js` with those as parameters. Removes a duplicated storage/menu path and
   three of its empty catches (Z4).
3. **Item 12.** Both highlighters carry the same 50-line word-range walk. Make it one pure
   function in `zd-words.js` (`zdWordRanges`, returning `{node, start, end}` spans) with unit
   tests; each highlighter only turns spans into `Range`s and paints. Shortens the popup
   `Highlighter.prototype.on` below 80 lines (Z2).
4. **Item 14.** `showframe.js` still has `chrome.storage` / `chrome.runtime.getURL` branches from
   the removed extension; the website always passes a frame URL. Drop them and the `chrome`
   ESLint global.
5. **Z1, cheap files.** Type-check the small Node scripts and pure browser files that need only a
   few JSDoc annotations (each under ten `tsc` errors when probed alone).
6. **Z3.** `popupdict.runtime.js` (610 lines) and `check-openspec-lifecycle.js` (603) are just over
   the limit; move a self-contained group out of each if one exists without renames.

Not chosen, and why:

- Z2: 12 of the 30 "functions" are whole-file IIFE wrappers or factories (`cjk-ruby.runtime.js`
  1478 lines, `zd-pron-core.js` 529, `popupdict.runtime.js` 595, the `local-*` fragments); they are
  long because the file is, and splitting them is a broad rewrite of browser-facing code.
- Z3: `cjk-ruby.runtime.js` (1521) and `dictionary-identity.js` (804) need a real module split; too
  large for this round's risk budget.
- Z4: the other empty catches were read one by one. They are deliberate and commented: best-effort
  `localStorage` reads and writes (blocked or full storage), `GM_registerMenuCommand` and beacon
  writes, `worker.terminate()` on a dead worker, a per-result `try` so one odd search result does
  not stop the rest, and request failures whose retry is the next repaint or a manual refresh.
- Z5 left: the three builders' `VARIANTS` / `buildUserscript` differ in body; `addStyle` differs in
  behaviour between the runtimes.

### Round 5: what the metrics miss (review 2026-12-12)

A fresh read for bugs, security, missing tests and structure, ranked by severity. There is no
browser extension any more (no `manifest.json`, no `chrome.runtime` message handlers), so the
message-passing review covered the website popup frame's `MessageChannel` protocol
(`zd-popup-protocol.js`, already validated both ways and sender-checked on init) and the shift
relay in `zd-words.js`. `child_process` is only ever called as `execFileSync` / `spawnSync` with
argument arrays; no `eval` / `new Function`; no secrets in the tree; the shard path is a hash, so
no input reaches a file path. Every HTML sink in the userscripts goes through `zooSetHTML` with
`escapeHtml`ed values, and the popup frame's template uses escaping `{{ }}` only.

Fixed, each with a test that failed first:

| Sev. | Finding | Fix |
|---|---|---|
| Medium | `make nom-annotate TEXT=...` / `make nom-popup TERM=...` pasted the value into a double-quoted shell word: a `"` broke the command and `` `...` `` / `$(...)` ran as shell. `make nom-popup` with no `TERM=` silently looked up the terminal type (`xterm-256color`), because `TERM` always comes from the environment. | Pass the raw value (`$(value ...)`) through an exported variable; `nom-popup` requires `TERM` on the command line. |
| Low | `check-openspec-lifecycle.js --archive`: a promotion write that failed partway (disk full) left a partial canonical spec that the rollback skipped, since the step was recorded only after the write. | Record the step before writing and write through `atomicWrite`. |
| Low | `minify-userscripts` and the release's version stamp wrote `dist/*.user.js` with a plain `writeFileSync`; an interrupted write left a truncated script whose header still validates, ready to publish. | `atomicWrite`; a structure test now rejects a raw `fs.writeFileSync` in `scripts/` outside `fsutil.js` and the test fixtures. |
| Low | The pronunciation core tokenized with a regex without the `u` flag, so an astral character (an emoji, CJK Extension B, which Chu Nom uses) became two lone surrogates joined by a space, and a combining mark with no precomposed form (`x̃`) split off its base. Both showed as garbage on the pronunciation and homophone pages and in the popup frame. | `u` flag, combining marks kept with their base. |
| Low | The local popup's search fallback `window.open`ed whatever URLs the reader server returned; a `javascript:` URL would run in a tab inheriting the page's origin. The server is the user's own, so this is defence in depth. | Only `http:` / `https:` URLs are opened. |

Recorded, not fixed (owner's call or out of scope):

| Sev. | Finding | Why not fixed / recommendation |
|---|---|---|
| Medium | `-local` build: the Chu Nom, order and blacklist modals live in the page's own DOM, so a page script can fill them and press Preview / Confirm (or `requestSubmit()` the blacklist form) and write to the shard store through the reader server. | Needs a design choice: move the modals into a closed shadow root, or require `event.isTrusted` on the Confirm clicks (does not cover form submits, which `requestSubmit()` fires as trusted). Either changes how the Playwright smoke tests drive them. |
| Medium | `-local` build: `local-ai-search.js` types and sends any `#zoopdog_search=` text on chat.qwen.ai / yuanbao.tencent.com, so any page can link there and send a prompt from the user's signed-in account. | Proving the tab came from the reader needs a nonce issued by book-translator: a cross-repo contract change, out of this pass's limits. |
| Low | `zdCreateShiftRelay` accepts a relay message from any window. | A `event.source` check would only stop the page itself and openers; a hostile child frame still passes, and the effect is toggling the pin. |
| Low | The website demo's paste handler cleans the field before the browser inserts the paste; the pasted markup is cleaned on the next key-up instead. | Old demo behaviour with no reported problem; the field is the user's own text. |

`--dry-run` stamping `dist/` and writing the manifest was checked and is documented behaviour
(`docs/build.md`), not a defect.

### Round 6: the parts round 5 did not read (review 2026-12-12)

Round 5 read the Makefile inspect targets, the OpenSpec archive, the release and minify writes, the
pronunciation tokenizer, the `-local` modals, AI search hand-off and search fallback, the popup
frame's `MessageChannel` protocol, the shift relay, every userscript HTML sink, and scanned for
`child_process` / `eval` / secrets. This round read what that left:

- Dictionary data builders: `build-extension-dictionary.js`, `build-extension-vnedict-json.js`,
  `lib/nom-merge.js`, `lib/sources.js`, `extract-mdx-nom-data.js`, `merge-mdx-nom-into-vnedict2.js`,
  `import-chunom-standard.js` with `lib/chunom-standard.js`, `build-realwords-lexicon.js`,
  `user-nom-entries.js`, `user-nom-order.js`, and the shard store (`lib/nom-entries-store.js`,
  `lib/nom-entries-csv.js`, `lib/shard-path.js`).
- Website scripts: `js/popupdict.js`, `js/zd-pron.js`, `zd-extension/js/zd-pronguide.js`, `frame.js`,
  `showframe.js`, `zd-dictionary-runtime.js`, and the shared `zd-words.js`. There is no extension
  background or content script any more (round 5), so nothing else receives messages.
- Userscript runtimes other than cjk-ruby: `nom-ruby-scan.js`, `nom-ruby-lifecycle.js`, the popup's
  `popup-nom-review.js`, and the `-local` transport and notes stream (`local-server.js`,
  `local-requests.js`).
- Dev tooling: `watch-local-userscripts.js`, `build-site.js`.

Checked and fine: no global regex is used with `.test` / `.exec`; the NOM_MAP and popup dictionary
lookups go through `hasOwnProperty`; the runtime metadata `payload` is pinned to
`vnedict.<revision>.json` before it becomes a path; the NDJSON stream from book-translator always
ends its lines; the watcher's builders read their inputs inside `main`, so a cached `require` never
serves stale data.

Found, ranked by severity (fixed ones each get a test that fails first):

| Sev. | Finding | Plan |
|---|---|---|
| Low-Medium | Website demo: the phrase length to look up comes from the matching headword with the most *characters*, not the most words, so a longer phrase is never tried: for 68 first words of the real dictionary ("do sức ép từ thị trường" loses to "do Trung Quốc kiểm soát"). | Fix: take the most words (`zdMostWords` in `zd-words.js`). |
| Low-Medium | `getWordAndContext` ends the clause at a no-break space or newline inside one text node, while the walk into the following nodes treats any whitespace as a space. Pages that put `&nbsp;` between words (common CMS output) never get a multi-word lookup; affects the website, the popup userscript and the `-local` server lookup. | Fix: one whitespace rule for both walks. |
| Low | Shard store: `upsertEntries` indexes a shard's rows by normalized key, so when a hand edit left two rows with the same key (`Hà Nội` / `hà nội`), any upsert into that shard silently drops one of them. The readers merge both, so the loss shows only after the write. | Fix: fold such rows (in the order the readers already show them) instead of dropping one. |
| Low | `user_nom_order.jsonc` / a shard row listing the same variant twice: the hoist synthesizes the missing variant twice (a duplicated candidate) and ranks by the variant's *last* mention. | Fix: first mention ranks, one row per variant. |
| Low (privacy) | The public popup build renders the offline Nom-review queue (flagged words with their sentence from the page) into the DOM of any page at path `/control` on localhost, a private IP or a `.local` host, and its Export button POSTs the queue to that origin. Any LAN device's or local dev server's `/control` page can read it. | Recorded: owner's call between checking the reader's port (8770 is book-translator's default, but `--port` can change it) and a closed shadow root for the panel; either changes how the panel is found. |
| Info | `build-nom-userscript.js` sorts NOM_MAP keys with `localeCompare('vi-VN')`, which depends on the Node build's ICU data (the reason the shard writer uses code-point order); two machines can embed the same map in different key order and bump the version for nothing. | Recorded: switching to code-point order changes every released userscript's bytes once; the owner decides when. |
| Info | The pronunciation core passes a non-Vietnamese token through as raw HTML; it is safe only because the tokenizer always spaces out `<` and `&` (no tag or entity can form). Inputs are the user's own text and dictionary headwords. | Test added that pins this. |

Metrics: `zd-words.js` (the shared word walk, 590 lines) joins the type check (Z1); the dictionary
coordinator's single refresh run moves out of `createCoordinator`, with its four identical
"fall back to the installed dictionary" tails made one helper (Z2). The long DOM builders and IIFE
wrappers stay, for the reasons under round 4.

Left alone on purpose: round 5's open design items (page scripts driving the shard-store forms, the
`#zoopdog_search` nonce, the shift relay origin).

### Round 7: last sweep of what rounds 5 and 6 did not read (review 2026-12-12)

Rounds 5 and 6 read the files listed under their headings. This round read what was left:

- cjk-ruby runtime fragments: `cjk-ruby-transport.js` (GM request with fetch fallback),
  `cjk-ruby-endpoints.js` (romaji/katakana tables, Google endpoints), `cjk-ruby-jyutping.js` (library
  loading), `cjk-ruby-label-store.js` (label cache), `cjk-ruby-translate.js` (the `-local` loanword
  lookup and learn queue).
- nom-ruby: the site rules and mode choice in `nom-ruby.runtime.js`, `readAhead` and the text-node
  annotation in `nom-ruby-annotate.js`, and the shared matcher `zd-nom-match.js` (term index, run
  splitting, segmentation DP).
- `-local` popup fragments round 5 did not open: `local-explored-highlight.js`,
  `local-explored-tools.js`, `local-entry-diff.js`, `local-transport.js`, `local-metaso-sources.js`,
  `local-selection.js`, `local-form-helpers.js`; the public popup's `popup-result.js` pin storage and
  `nom-review-store.js`.
- Build and release tooling: `lib/userscript.js` (placeholder rendering, version stamping, local site
  rules), `lib/release-manifest.js`, `release-inputs.js`, `publish-runtime-dictionary.js`,
  `chunom-standard-layer.js`, `migrate-user-nom-entries-to-shards.js`, `lib/jsonc-strip.js`,
  `lib/text.js`, `lib/cjk.js`, `lib/fsutil.js`, `test-isolated.js`, `test-fast.js`, and every
  `rmSync` / `renameSync` in `scripts/` (all on temporary directories or rollbacks of their own writes).

Not read line by line: the canvas and overlay drawing (`zd-pron-drawtones.js`, `overlay-labels.js`,
`cjk-ruby-dom.js`), `local-selection-bar.js`, and the dev-only tools (`browser-perf.js`,
`browser-smoke.js`, `bench-nom.js`, `quality-metrics.js`).

Checked and fine: placeholders are substituted with `split` / `join` (no `$&` patterns) and a
leftover or repeated one fails the build; the version stamp only moves when the bytes do and stays
monotonic on a same-day or clock-skewed rebuild; the publish step refuses a payload whose hash or
name does not match its metadata; both test runners delete only the temporary directory they made;
the learn queue drops only the words the server acknowledged, rereading storage first; the local
transport settles once and keeps the server's error payload; server-built action buttons only call
the reader server.

Found, ranked by severity (the fixed one gets a test that fails first):

| Sev. | Finding | Plan |
|---|---|---|
| Low (privacy) | `-local` popup: the explored-site answers (which result sites the user has explored, with the reader's labels) are cached in the search engine's own `localStorage` (`zooExploredMatches`), where Google's, Bing's or Baidu's page scripts can read them, and they accumulate over every search. | Fix: keep the cache in the userscript manager's storage (`GM_getValue` / `GM_setValue`, already granted to both builds), and remove the copy an older build left in the page's storage. |
| Low (supply chain) | cjk-ruby loads to-jyutping 3.1.1 from three CDNs with no integrity check: `@require` has no `#sha256=`, the Worker `importScripts` it, and the main-thread fallback runs the downloaded text with an indirect `eval` in the userscript's scope. The version is pinned, so the risk is a compromised CDN. Round 5's "no `eval`" line missed this call. | Recorded: pinning needs the published file's hash (a network fetch, outside this pass) and a hash check before the Worker or `eval` path; the owner decides whether to keep the network fallbacks at all once `@require` is pinned. |
| Info | `stripJsonComments` drops trailing commas with a regex over the whole text, string contents included, so a value holding `, ]` or `, }` would lose its comma. `user_nom_order.jsonc` holds Vietnamese terms and Nom forms, none of which can contain that, and book-translator writes the file. | Recorded, not fixed: no real input reaches it. |
| Info | cjk-ruby's label cache: each tab writes its whole in-memory map, so two tabs open at once overwrite each other's new labels. | Recorded: the cache only saves requests; a lost label is fetched again. |

### Round 8: closing the open findings of rounds 5-7 (2026-12-12)

Each open item from the round 5, 6 and 7 tables, with the default taken: the safest one that keeps
what legitimate use sees. Every fix has a test that failed on the code before it. No endpoint,
payload, lock or the `#zoopdog_search` marker shared with book-translator or online-dict changed.

| From | Finding | Outcome and choice | Test |
|---|---|---|---|
| R5 Medium | `-local`: a page script can fill the Chu Nom, order and blacklist modals and press Preview / Confirm or `requestSubmit()` the form. | Fixed with a gesture check rather than a closed shadow root (which would change how the modals are found, styled and driven). Confirm acts only on a trusted click (`zooUserOnly`). A form submit counts only within 1 s of a trusted click on one of its submit buttons or a trusted Enter in it, once (`zooUserSubmitOnly`), because `requestSubmit()` and a scripted `button.click()` both fire a trusted submit; a rejected submit is cancelled so the page does not navigate. Residual: the fields are still page DOM, so a page can change a value just before the user presses Save (Preview and the diff show what is written). Playwright's clicks and keys are trusted, so browser tests are unaffected. | `test/popup-local-runtime.test.js` "a page script cannot submit or confirm the shard-store forms without the user"; the order-preview and blacklist tests now submit the way a user does |
| R5 Medium | `-local`: any page can link to chat.qwen.ai / yuanbao.tencent.com with `#zoopdog_search=` and have the prompt typed and sent. | Mitigated locally; the full fix stays open. The search button now notes its term in the userscript manager's storage (`zooNoteAiSearchRequest`, which no page can write) before asking the reader to open the tabs. The hand-off still types the term into an empty editor and removes the marker for any marked tab, but presses Send only for a matching note under 2 minutes old. A search started from the reader's own page is filled for the user to send (one key press more than before). Sending those too needs a nonce from book-translator, a shared-protocol change not made here. book-translator's `docs/research/search_engines_explored/README.md` still says the hand-off always sends: update it when that repo is next touched. | `test/ai-search-handoff.test.js` "a marked link this userscript did not ask for is typed in but not sent"; `test/popup-local-runtime.test.js` "the search button notes its term before the reader opens the AI search tabs" |
| R5 Low | `zdCreateShiftRelay` accepts a relay message from any window. | Fixed: a message counts only when `event.source` is the parent or one of this window's own frames, the only windows a relayed press comes from. No origin check: the frames are routinely cross-origin (115.com). A hostile child frame can still toggle the pin; nothing in a message tells it from the script instance in that frame. | `test/zd-shift-relay.test.js` "a relay message from a window that is not a direct neighbour does not toggle"; `test/popup-frames.test.js` now gives its messages a source |
| R5 Low | Website demo: the paste handler cleans before the browser inserts the paste. | Fixed: clean on the `input` event whose `inputType` is `insertFromPaste` or `insertFromDrop`, saving the caret first; typing is still cleaned on key-up as before. | `test/popup-runtime.test.js` "website demo cleans a paste once the browser has inserted it, not before" |
| R6 Low (privacy) | The public popup shows the Nom-review queue on any local/LAN `/control` page and Export posts it to that origin. | Fixed by port, not by shadow root: the panel needs plain `http:` on port 8770, the reader's port that the `-local` build already hard-codes (`ZOO_LOCAL_BASE`) and that book-translator documents for the phone remote. A reader started with another `--port` no longer gets the panel. Residual: a LAN device serving `/control` on :8770 still passes; nothing a page shows can prove it is the reader. | `test/popup-runtime.test.js` "the Nôm export panel recognises the reader /control page ..." (new port and protocol cases) |
| R6 Info | `build-nom-userscript.js` sorts NOM_MAP keys with `localeCompare('vi-VN')` (ICU-dependent). | Fixed: plain code-unit order, as the shard writer uses. Nothing reads the keys in order (`zdNomBuildIndex` looks up by key). The built userscripts are not tracked, so nothing was regenerated; the next release's bytes change once (keys that start with an accented letter or `đ` move after `z`). | `test/scripts-lib.test.js` "the Nom map embeds its keys in code-unit order, whatever the locale data" |
| R7 Info | `stripJsonComments` drops trailing commas with a regex over string contents too. | Fixed in the scanner: the last comma outside a string is dropped only when the next token past whitespace and comments closes an object or array. `user_nom_order.jsonc` parses to the same value as before. | `test/scripts-lib.test.js` "JSONC trailing commas are dropped only outside strings" |
| R7 Info | cjk-ruby's label cache: two open tabs overwrite each other's new labels. | Fixed by merge on write: `saveCache` re-reads the stored cache, keeps its entries, and puts this tab's labels remembered since the last save last (newest), then trims to 5000. An unreadable stored value is reported (`cache-merge`) and replaced by this tab's copy, as before. | `test/cjk-ruby-userscript.test.js` "saving the label cache keeps what another tab saved since this one loaded" |
| R7 Low (supply chain) | to-jyutping 3.1.1 is loaded from CDNs with no integrity check (`@require`, Worker `importScripts`, indirect `eval`). | Left open. Pinning needs the published file's SHA-256, which needs a network fetch that this pass may not make, plus a hash check before the Worker and `eval` paths. Recommendation unchanged: add `#sha256=` to the `@require`, check the same hash before running a fallback download, or drop the fallbacks. | none |

### Round 10: fresh review, defects and metric work (2026-12-13)

A fresh read of the pronunciation engine, the website and extension popup scripts, the shard-store
CSV readers and the `-local` popup fragments. Every fix has a test that failed on the code before
it. No relay endpoint, payload, lock or the `#zoopdog_search` marker changed.

| Severity | Finding | Fix | Test |
|---|---|---|---|
| Medium (wrong output) | `numbersToWords` rewrote every " năm" to " lăm", so 150, 105, 1500, 1 500 000 and 3.5 were read wrong ("lăm" is only the units digit after mười / mươi), and a decimal zero used the tens-place "linh" / "lẻ" instead of "không". | The units form is chosen from the token before it (`unitsAfterTens`); a decimal zero reads "không". `docs/pronunciation-engine.md` updated. | `test/zd-pron-core.test.js` "regression: a 5 reads "lăm" only as the units digit after mười / mươi", "regression: a decimal zero reads "không"…" |
| Low (crash) | The pronunciation guide found its active anchor with a selector built from the URL fragment; a fragment with a raw `'` or `]` (`pronguide.html#it's`) made `querySelector` throw and the guide never rendered its examples. | Compare hrefs instead, falling back to `#consonants`. | `test/zd-pron-adapter.test.js` "the pronunciation guide still renders when the URL fragment is not a valid selector" |
| Low (crash) | `getShortLongPairs` threw a `TypeError` for a word whose rime is not in the table (any non-Vietnamese input). | Returns empty per-dialect lists for such a word. Pairs for all 6588 lexicon words are unchanged. | `test/zd-pron-core.test.js` "vowel-length pairs are empty, not a crash, for input without a Vietnamese rime" |
| Low (silent data loss) | `build-cjk-ruby-userscript.js` read book-translator's loanword CSV with its own lenient parser, which read an unbalanced quote as a field running to the next quote and merged rows without a word. | Both readers use one strict `parseCsv` (`scripts/lib/csv.js`) that names the place of malformed quoting; the shard store keeps its three-column check as an option. | `test/scripts-lib.test.js` "the shared CSV parser reads RFC 4180 and names the place of malformed quoting"; `test/cjk-ruby-loanwords-csv.test.js` "a malformed quote fails the build and names the file and the place" |
| Low (hidden failure) | The explored-site highlighter swallowed every repaint error, so a page change that broke painting left no trace. | `paintNow` reports the error once per distinct message with `console.error('[Zoopdog explored]', …)`. | `test/popup-local-runtime.test.js` "explored highlight reports a repaint that throws, once, and keeps going" |
| Info (test gap) | `238afcd` split the `-local` modal markup into per-modal functions, which left `test/userscript-safe-html.test.js` reading a function that no longer existed. | The test runs the three new functions (markup byte-identical). | itself |

Metric work, honest only: functions over 80 lines were split where the pieces read as named steps
(word IPA and Zoopdog transcriptions, the tone canvas, the overlay layout pass, the `-local` link
drag, modal markup, the Nom-review export, the nom matcher's run cache, the selection tools'
readers, the explored-highlight starter); the website pronunciation scripts, the extension popup frame, highlighter and result frame, the popup userscript's highlighter, rendering and result box, the `-local` server seam and explored-site tools, the nom benchmark and the OpenSpec checker joined the type check (Z1 35 → 20), with typedefs in
`zd-pron-data.js`, `scripts/lib/openspec-tasks.js` and three `.d.ts` files
(`zd-extension/js/zd-page-globals.d.ts`, `scripts/userscript/popupdict-runtime.d.ts`,
`scripts/userscript/userscript-globals.d.ts`); `parseCsv` and `addStyle` were merged
(`scripts/lib/csv.js`, `scripts/userscript/zd-add-style.js`); seven `scripts/lib` constants that
only their own module used are no longer exported. The OpenSpec checker's `tasks.md` parsing moved to
`scripts/lib/openspec-tasks.js` after typing pushed the checker past 600 lines.

Not done, and why:
- The nom-ruby fragments (`nom-ruby.runtime.js`, `nom-ruby-scan.js`, `-annotate.js`, `-lifecycle.js`)
  cannot join `tsconfig.json`: every checked file shares one global scope, and
  `cjk-ruby-runtime.d.ts` already declares `doc`, `newNodes` and `poll` with other types. They need
  a second TS program (a second tsconfig wired into `make verify`); that is a build change for the
  owner to choose.
- `scripts/browser-smoke.js` and `scripts/browser-perf.js` stay untyped and unsplit: they drive real
  sites, which this pass may not reach, so a change could not be run. (One `browser-smoke` run was
  started early this round by mistake, stopped at the proxy's 403, and stopped by hand.)
- The other 11 long functions are mostly whole-runtime IIFEs or factories (`popupdict.runtime.js`,
  `cjk-ruby.runtime.js`, `nom-ruby.runtime.js`, `overlay-labels.js`, `zd-pron-core.js`) whose length
  is the fragment itself; `local-nom-form.js` and `local-nom-order-form.js` are one form each.
- The 35 remaining empty catches were read one by one: storage that may be blocked, per-result
  isolation on third-party pages, beacons, unhandled-rejection guards and `browser-smoke`. Each
  carries a comment saying what is given up; replacing them with a do-nothing helper would only
  hide them from the count.
- Z5's last three groups are per-builder (`VARIANTS`, `buildUserscript`) or differ in meaning
  (`isCjkDefinition`: the runtime also checks that the sense has no part of speech).

### Round 11: the fragments earlier rounds did not read (2026-12-14)

A read of the code rounds 5-10 left unread: the `-local` fragments (`local-requests.js`,
`local-form-helpers.js`, `local-modal.js`, `local-selection-bar.js`, both form files,
`local-modal-build.js`), `overlay-labels.js`, `popupdict.runtime.js`, `popup-nom-review.js`,
`cjk-ruby.runtime.js`'s matcher and `js/popupdict.js`, plus the website pages. Every fix has a test
that failed on the code before it. No relay endpoint, payload, lock or the `#zoopdog_search` marker
changed.

| Severity | Finding | Fix | Test |
|---|---|---|---|
| Medium (lost labels) | Overlay mode (nom-ruby and cjk-ruby): a layout pass that found a text node out of the document dropped its records but kept its remembered text, so a node the page put back (a cached view, a re-attached list row) was skipped by the next scan and never labelled again. | `forgetNode` drops the records and the remembered text together. | `test/overlay-labels.test.js` "a text node taken out of the page and put back is annotated again" |
| Low (race) | `-local` popup: a reader-server lookup answered after a scroll, resize or mouseout had cleared the hover was still shown, over a page the reader had moved on from. | A clear drops the pending lookup and forgets its word, so the next move asks again. | `test/popup-local-runtime.test.js` "local build: a server answer that arrives after the hover was cleared is not shown" |
| Low (false success) | Public popup, Nôm review selection bar: the flag button caught a throw `zooQueueNomReview` never let out (it reports a failed GM storage write itself), so after a failed save it read "Đã đánh dấu ✓", was disabled and the bar closed. | `zooQueueNomReview` returns whether the term is queued; the bar passes its button, which says the save failed and stays pressable. | `test/nom-review-selection.test.js` "a flag whose storage write fails keeps the button pressable and says so" |
| Low (stuck gesture) | `-local` selection bar: a link drag released outside the window never saw its `mouseup`, so every later mouse move went on selecting text from the old press. | A move with the primary button up ends the drag. | `test/popup-local-runtime.test.js` "a link drag released outside the window ends at the next move with the button up" |
| Low (404) | Website: every page linked `images/favicon/manifest.json` (no such folder) and the manifest named its icons from the site root. | `meta.pug` links `img/favicon/manifest.json`, icon paths are relative to the manifest, pages regenerated. | `test/generated-site.test.js` "every local file the built pages and the web-app manifest name exists" |
| Medium (lost update), **open** | `-local` Chữ Nôm and order modals: Confirm posts without the `revision` token the preview answered with. book-translator's reader sends it (`reader_nom.js`, `reader_nom_order.js`) and the server refuses a stale one with 409 (`scripts/reader/nom_revision.py`), but treats a missing one as a legacy client and skips the check. So an entry changed between Preview and Confirm (another tab, the reader, a page script editing the field without an `input` event) is overwritten with what the diff did not show. | Not changed: sending the token adds a field to the `-local` request, and this pass changes no payload. The fix is small (keep `payload.revision` from the preview, send it on Confirm, clear it in `resetPreview`, on 409 go back to Preview) and is listed in `docs/TODO.md`. | none |

Metric work, honest only: `overlay-labels.js` (its record, layer and pass shapes as typedefs),
`local-modal-build.js` and `local-requests.js` (the reader server's answers as interfaces in
`popupdict-runtime.d.ts`) joined the type check, and `bench-nom.js`, annotated in `53d72a9` but never
listed in `tsconfig.json`, was added (Z1 20 -> 16). `GM_xmlhttpRequest` is now declared as the managers
implement it (it may return an abortable handle). The website demo's 239-line
`initializePopupDictionary` became `openEntriesDatabase`, `startDictionary`, `wireDemoPage`,
`wireHoverLookup`, `hoverAtPoint` and `showEntries` around one hover state object; a new end-to-end
hover test passes on the old and the new code (Z2 11 -> 10).

Not done, and why:
- The revision token above (payload change; owner's call).
- The nom-ruby fragments still need a second TS program (as in round 10).
- `local-modal.js`, `local-form-helpers.js`, the two form files, `local-selection-bar.js`,
  `local-explored-highlight.js`, `popup-nom-review.js`, `popupdict.runtime.js`, `cjk-ruby.runtime.js`
  and `js/popupdict.js` stay untyped (59-112 errors each when probed); the -local ones are cheaper now
  that `popupdict-runtime.d.ts` declares the server answers.
- Z4: the 35 empty catches are unchanged; round 10's reading of them still holds.

### Round 12: the new features of docs/TODO.md (2026-12-14)

Built from `docs/TODO.md` (each item there is now marked **Done (2026-12-14, round 12)** or says why
not). Every behaviour change has a test that fails on the code before it. No relay endpoint, request
path, payload, lock or the `#zoopdog_search` marker changed; the `-local` Nôm Confirm request is
unchanged (no `revision`, as the owner asked).

| TODO item | What was built | Where | Test |
|---|---|---|---|
| 1 (P1) + P3 disk cost | A local build keeps the new and the previous `vnedict.<sha256>.json` and deletes older ones; it prints how many it kept and their size. A static deploy never prunes. | `scripts/build-extension-vnedict-json.js` | `test/publish-runtime-dictionary.test.js` |
| 3 (P1) | Circuit breaker: 3 consecutive connection failures or timeouts fail fast for 30 s with a clear error, then one probe; reset on success; `health()` ok/slow/down. Requests with their own long timeout (Refresh all) do not trip it. | `scripts/userscript/local-transport.js` | `test/popup-local-runtime.test.js` (fake send, fake timers) |
| 4 (P1) | `--prune --keep N` (default 5) lists `userscripts-*` releases and deletes the oldest beyond N (never the latest) only with `--apply`; `make prune-releases`. | `scripts/release-userscripts.js`, `Makefile` | `test/release-version.test.js` (pure selection, mocked `gh`) |
| 5 (P2) | A 2xx non-JSON answer rejects as `bad response (<status>)`; a JSON `null` error body no longer hangs until the watchdog. | `local-transport.js` | two transport tests |
| 7 (P2) | The search button's 15 s timer releases only its own in-flight entry. | `local-requests.js` | fake-timer test |
| 8 (P2) + P3 Z4 | `zooReportOnce(tag, error)` logs the first error per tag; used in the selection bar, the explored cache and the other catches that hid real failures. The empty catches left guard optional APIs, each with a comment. | new `scripts/userscript/popup-report.js` | three runtime tests |
| P2 health + P3 timings | The selection bar shows "server slow" / "server down"; a toast says when requests pause and when the server is back; `window.__zoopdogLocalStats` gives the last 20 requests, the health and the error counts. | `local-selection-bar.js`, `local-server.js` | two harness tests |
| P2 Nôm form refresh | Separate form and notes guards; the `nomRefresh` error path checks `isCurrent`; opening the modal cancels a pending `refreshDebounced`. | `local-nom-form.js` | two harness tests (word A, then B before A answers) |
| P3 Escape | The test showed unsaved edits were lost; Escape on a dirty form now asks first. | `local-modal.js` | jsdom test |
| P3 `action.path` | The transport refuses a path that does not start with `/`. | `local-transport.js` | transport test |
| P2 corrupt review queue | The raw value is kept under a backup GM key, the queue starts empty, and it is reported once. | `nom-review-store.js`, `popup-nom-review.js` | `test/nom-review-store.test.js` |
| P3 to-jyutping | A console warning at start when the `@require` did not load. | `cjk-ruby.runtime.js` | `test/cjk-ruby-userscript.test.js` |
| P3 storage quota | The explored cache keeps the newest 1000 keys; a failed write is counted. | `local-explored-highlight.js` | runtime test |
| P2 typing | `local-form-helpers.js` joins the type check (JSDoc only). | `tsconfig.json` | `tsc` |
| 10 (P2) | `quality-metrics --z8` measures Z8; a `metrics` CI job gates on it and runs `bench-nom.js` as information. | `scripts/quality-metrics.js`, `.github/workflows/verify.yml` | `test/quality-metrics.test.js` |

Not done, and why:
- Item 2, the revision token on Nôm Confirm: the owner said "not yet".
- Item 6, moving large tracked files to a release: needs the owner's decision per file.
- Item 9, the to-jyutping integrity hash: computing it needs network access.
- The `#zoopdog_search` nonce: a cross-repo contract, frozen here.
- Making browser-smoke blocking: needs 20 CI runs of history.
- The phase-4 items: awaiting owner review.
- `og:image` over https: nothing in the repository shows `tabidots.io` serving https, and the host
  cannot be checked from here, so `meta.pug` is unchanged.
- Z7 stays a hand count: the defect lists in this file are prose with no marker a script could count.

## Cross-repo rule

Local mode is a two-repo feature. None of these items change an endpoint,
payload, hotkey or `/control/userscripts`; if one does, book-translator
changes in the same piece of work.

## Progress log

Filled in per round with before/after numbers. Z1-Z6 come from `make quality-metrics`
(`scripts/quality-metrics.js`; for the baseline, run on an export of `4fe4f7a`), Z7 and Z8 are
counted by hand (Z8: `node scripts/test-fast.js` with `BOOK_TRANSLATOR_DIR` unset, in a copy of
the tracked files with no `../book-translator` beside it).

### Rounds 1 and 2 (branch `claude/quality-pass`, 2026-12-12)

| # | Metric | Baseline `4fe4f7a` | After | Improvement |
|---|---|---|---|---|
| Z1 | Source JS files outside the type check | 64 of 92 | 56 of 94 | 12.5% |
| Z2 | Functions over 80 lines | 30 | 30 | 0% |
| Z3 | Source files over 600 LOC | 4 | 4 | 0% |
| Z4 | Empty catch blocks | 40 | 40 | 0% |
| Z5 | Duplicate helper groups | 10 | 5 | 50% |
| Z6 | Unused `scripts/lib` exports | 19 | 7 | 63% |
| Z7 | Known defects open | 6 | 1 | 83% |
| Z8 | `test-fast` failures without the sibling | 20 | 0 | 100% |

zoopdog score: mean 38.6%; no metric got worse.

Notes on the numbers:

- Z1 counts files, not the share: the two new source files (`scripts/lib/playwright.js`,
  `scripts/quality-metrics.js`) are both type-checked. Eight existing files joined `tsconfig.json`;
  `scripts/lint-userscripts.js` stays out because it pulls in the untyped builders (about 100
  errors).
- Z4 and Z8 differ from the table above: the script's scan gives 40, not 42 (the earlier count
  matched the two `.catch(function () {})` callbacks twice), and the baseline `test-fast` run
  failed 20 tests, all in `test/cjk-ruby-userscript.test.js`, not 10.
- Z5 left: `parseCsv`, `VARIANTS`, `buildUserscript` (different bodies per builder),
  `isCjkDefinition` and `addStyle` (userscript runtime vs builder; out of this round's scope).
- Z6 left on purpose: the shard CSV schema (`HEADER`, `LIST_SEPARATOR`), the shard algorithm
  mirrored by book-translator (`FOLDERS_PER_ROOT`, `FILES_PER_FOLDER`, `shardIndexFor`),
  `GROUPED_SCHEMA_VERSION` and `MissingShardError` (callers can test with `instanceof`).
- Z7: items 6, 7, 8, 10 and 11 are fixed, each with a test that failed first; item 9
  (`nom-ruby.runtime.js` first-match-wins site fixes) is still open.

Done: Round 1 items 1-5, Round 2 items 6, 7, 8, 10, 11. Open after round 2: item 9 and Round 3.

### Round 3 (branch `claude/quality-pass`, 2026-12-12)

| # | Metric | Baseline `4fe4f7a` | After round 2 | After round 3 | Improvement vs baseline |
|---|---|---|---|---|---|
| Z1 | Source JS files outside the type check | 64 of 92 | 56 of 94 | 48 of 95 | 25.0% |
| Z2 | Functions over 80 lines | 30 | 30 | 28 | 6.7% |
| Z3 | Source files over 600 LOC | 4 | 4 | 2 | 50.0% |
| Z4 | Empty catch blocks | 40 | 40 | 37 | 7.5% |
| Z5 | Duplicate helper groups | 10 | 5 | 5 | 50.0% |
| Z6 | Unused `scripts/lib` exports | 19 | 7 | 7 | 63.2% |
| Z7 | Known defects open | 6 | 1 | 0 | 100% |
| Z8 | `test-fast` failures without the sibling | 20 | 0 | 0 | 100% |

zoopdog score: mean 50.3% (38.6% after round 2); no metric got worse.

Notes on the numbers:

- Z1: eight files joined `tsconfig.json` with JSDoc (six small scripts, `local-ai-search.js`,
  `local-explored-engines.js`), and the one new file, `popup-targets.js`, is type-checked too.
- Z2: the popup `Highlighter.prototype.on` (item 12) and `check-openspec-lifecycle.js`'s `run()`
  dropped below 80 lines.
- Z3: `check-openspec-lifecycle.js` (now 587; its file helpers moved to `scripts/lib/fsutil.js`)
  and `popupdict.runtime.js` (558; the pointer-target helpers moved to `popup-targets.js`).
- Z4: the three empty catches of the duplicated mode choice and mode menu (item 13).
- Z6: `make quality-metrics` now prints 0, because this file names the seven kept exports; the
  count with this file left out is still 7, the same seven as after round 2.
- Z7: item 9 is fixed with a runtime test that failed first. Two small defects found in this
  round were fixed too: `check-openspec-lifecycle.js --archive --root <dir>` named a conflicting
  delta relative to this checkout (`../../tmp/...`; test failed first), and `user-nom-entries.js`
  passed `map`'s index to `cleanText` as its options (harmless today, found by the type check, no
  test).
- Item 13 also dropped cjk-ruby's `mobileOnly` mode-rule check: no built-in or `-local` rule set it.

Done: Round 1 items 1-5, Round 2 items 6-11, Round 3 items 12-14 and the round 3 list above.
Left, and why, is under "Round 3: chosen after a fresh review": the IIFE-wrapper "functions",
`cjk-ruby.runtime.js` and `dictionary-identity.js`, and the deliberate empty catches.

### Round 4 (branch `claude/quality-pass`, 2026-12-12)

| # | Metric | Baseline `4fe4f7a` | After round 3 | After round 4 | Improvement vs baseline |
|---|---|---|---|---|---|
| Z1 | Source JS files outside the type check | 64 of 92 | 48 of 95 | 36 of 102 | 43.8% |
| Z2 | Functions over 80 lines | 30 | 28 | 26 | 13.3% |
| Z3 | Source files over 600 LOC | 4 | 2 | 0 | 100% |
| Z4 | Empty catch blocks | 40 | 37 | 37 | 7.5% |
| Z5 | Duplicate helper groups | 10 | 5 | 5 | 50.0% |
| Z6 | Unused `scripts/lib` exports | 19 | 7 | 7 | 63.2% |
| Z7 | Known defects open | 6 | 0 | 0 | 100% |
| Z8 | `test-fast` failures without the sibling | 20 | 0 | 0 | 100% |

zoopdog score: mean 59.7% (50.3% after round 3); no metric got worse.

Notes on the numbers:

- Z6: `make quality-metrics` now leaves `docs/` out of the reference scan, so it prints the honest
  7 (round 3's table already used 7; the script printed 0).
- Z1: 21 files joined `tsconfig.json` (two were already checked through the modules that require
  them, so 19 newly count): the six new cjk-ruby fragments (with
  `cjk-ruby-runtime.d.ts` for the names they share with the runtime), `sense-redundancy.js`, the
  three dictionary builders and their two order layers, the release, publish and site scripts,
  `lint-userscripts.js`, `nom-inspect.js`, `watch-local-userscripts.js`, `extract-mdx-nom-data.js`,
  `build-cjk-ruby-userscript.js` and `eslint.config.js`. Seven of them are new files from the
  splits, so the total grew to 102.
- Z2: `groupEntries` (its per-sense folding is now `addSense` / `pickRicherSense`; grouping the
  83085 real rows gives byte-identical output) and `release-userscripts.js` `main` (asset
  collection moved out).
- Z3: `cjk-ruby.runtime.js` (1488 -> 502) is split into six fragments the builder inlines at
  `__ZOOPDOG_*__` placeholders, pinned by characterization tests written first; both variants
  minify to byte-identical output before and after. `dictionary-identity.js` (804 -> 335) moved its
  sense-folding rules to `scripts/lib/sense-redundancy.js`.
- Z7: one new defect found and fixed with a test that failed first: `extract-mdx-nom-data.js` cut
  the raw key's length off the definition after matching the whitespace-collapsed key, losing the
  first CJK character. Two more `map(cleanText)` index-as-options calls became arrows (harmless).

Realistic ceilings, and why the rest stays:

- Z1 (about 20 left, ~69%): the rest are DOM-heavy runtimes and popup fragments that share one
  IIFE scope and need a declaration file each, plus dev-only tools (`browser-smoke.js`,
  `browser-perf.js`, `bench-nom.js`, `check-openspec-lifecycle.js`).
- Z2 (about 20 left, ~33%): 13 of the 26 are the IIFE wrappers and factories whose closures hold
  shared state (`zdCreateNomMatcher`, the runtimes, `zd-pron-core.js`); splitting them would only
  thread that state through parameters. The rest are DOM builders with few real seams.
- Z4 (~7-15%): every remaining empty catch is a deliberate best-effort path (blocked storage, no
  menu in the userscript manager, cross-origin frames, one odd search result) and says so.
- Z5 (50%): `VARIANTS` / `buildUserscript` are per-builder conventions with different bodies,
  `isCjkDefinition` / `addStyle` differ between builder and runtime, and merging `parseCsv` would
  apply the shard parser's strict three-column check to book-translator's loanword CSV.
- Z6 (63%): the seven exports are shared schema and shard constants mirrored by book-translator.

Realistic repo ceiling without cosmetic changes: about 65-68%. 80% would need either counting
tricks on Z4/Z6 or rewriting the runtimes' IIFE structure.

### Round 5 (branch `claude/quality-pass`, 2026-12-12)

| # | Metric | Baseline `4fe4f7a` | After round 4 | After round 5 | Improvement vs baseline |
|---|---|---|---|---|---|
| Z1 | Source JS files outside the type check | 64 of 92 | 36 of 102 | 36 of 102 | 43.8% |
| Z2 | Functions over 80 lines | 30 | 26 | 26 | 13.3% |
| Z3 | Source files over 600 LOC | 4 | 0 | 0 | 100% |
| Z4 | Empty catch blocks | 40 | 37 | 37 | 7.5% |
| Z5 | Duplicate helper groups | 10 | 5 | 5 | 50.0% |
| Z6 | Unused `scripts/lib` exports | 19 | 7 | 7 | 63.2% |
| Z7 | Known defects open | 6 | 0 | 0 | 100% |
| Z8 | `test-fast` failures without the sibling | 20 | 0 | 0 | 100% |

zoopdog score: mean 59.7%, unchanged; no metric got worse. This round went to what the metrics do
not count. Z7 stays the baseline review's list; the round 5 findings are tracked in the
"Round 5: what the metrics miss" tables above, with the two medium `-local` findings left open for
the owner.

Fixed this round, none of it visible in Z1-Z8 (each with a test that failed first; `make verify`
651 pass, 0 fail, up from 642):

- `make nom-annotate` / `make nom-popup` no longer let the shell read `TEXT` / `TERM` (quotes,
  backticks, `$(...)`), and `make nom-popup` without `TERM=` no longer looks up the terminal type
  (`test/makefile-inspect-args.test.js`).
- The OpenSpec archive rolls back a canonical spec whose write failed partway, and writes it
  atomically.
- `dist/*.user.js` (minified build and release version stamp) are written atomically; a structure
  test keeps bare `fs.writeFileSync` out of `scripts/`.
- The pronunciation guide keeps astral characters (emoji, CJK Extension B) and combining marks
  whole instead of printing lone surrogates.
- The local popup's search fallback opens only `http:` / `https:` links.
- The two rollback tests in `test/openspec-lifecycle.test.js` now pick the failing move by path, not
  by call count, so they keep testing what they say when a write starts renaming too.

### Round 6 (branch `claude/quality-pass`, 2026-12-12)

| # | Metric | Baseline `4fe4f7a` | After round 5 | After round 6 | Improvement vs baseline |
|---|---|---|---|---|---|
| Z1 | Source JS files outside the type check | 64 of 92 | 36 of 102 | 35 of 103 | 45.3% |
| Z2 | Functions over 80 lines | 30 | 26 | 24 | 20.0% |
| Z3 | Source files over 600 LOC | 4 | 0 | 0 | 100% |
| Z4 | Empty catch blocks | 40 | 37 | 37 | 7.5% |
| Z5 | Duplicate helper groups | 10 | 5 | 5 | 50.0% |
| Z6 | Unused `scripts/lib` exports | 19 | 7 | 7 | 63.2% |
| Z7 | Known defects open | 6 | 0 | 0 | 100% |
| Z8 | `test-fast` failures without the sibling | 20 | 0 | 0 | 100% |

zoopdog score: mean 60.7% (59.7% after round 5); no metric got worse.

Notes on the numbers:

- Z1: `zd-extension/js/zd-words.js` joined `tsconfig.json` with JSDoc `@typedef`s for its DOM
  parameters (the check found no defect). Its Shift relay, which only the popup userscript uses,
  moved unchanged into the new, type-checked `scripts/userscript/popup-shift-relay.js`; that keeps
  `zd-words.js` at 597 lines (Z3) and the total grew to 103.
- Z2: `createCoordinator` (124 lines) and its inner `run` (86) in `zd-dictionary-runtime.js`: one
  refresh is now `refreshDictionary`, its digest check `verifiedEntries`, and the four identical
  "keep the installed dictionary if whole" tails one `fallbackResult`. The 18 coordinator tests in
  `test/popup-runtime.test.js` pass unchanged.
- Z8: `node scripts/test-fast.js` in a `git archive HEAD` copy with no sibling: 556 pass, 0 fail.

Fixed this round, none of it visible in Z1-Z8 (each with a test that failed first; `make verify`
656 pass, 0 fail, up from 651):

- Website demo: the phrase length to try is the matching headword with the most words, not the
  most characters (`zdMostWords`); 68 first words of the dictionary never had their longest phrase
  looked up.
- `getWordAndContext` treats a no-break space or newline inside the hovered node as a word gap,
  like the walk into the following nodes already did; `&nbsp;`-separated pages get multi-word
  lookups again (website, popup userscript, `-local` server lookup).
- The shard store folds two rows for one term on upsert instead of keeping only the later one.
- An order row (or a shard row) that names a variant twice ranks it at its first mention and
  inserts it once; candidate 0 now agrees with book-translator's hoist.
- A test pins that the pronunciation HTML never forms a tag or character reference from its input.

Recorded, not fixed: the Nom-review export panel on any local/LAN `/control` page (privacy, owner's
call) and the ICU-dependent NOM_MAP key order (changes release bytes once); see the round 6 table
under "Work items". Round 5's three open design items stay open.

### Round 7 (branch `claude/quality-pass`, 2026-12-12)

| # | Metric | Baseline `4fe4f7a` | After round 6 | After round 7 | Improvement vs baseline |
|---|---|---|---|---|---|
| Z1 | Source JS files outside the type check | 64 of 92 | 35 of 103 | 35 of 103 | 45.3% |
| Z2 | Functions over 80 lines | 30 | 24 | 24 | 20.0% |
| Z3 | Source files over 600 LOC | 4 | 0 | 0 | 100% |
| Z4 | Empty catch blocks | 40 | 37 | 37 | 7.5% |
| Z5 | Duplicate helper groups | 10 | 5 | 5 | 50.0% |
| Z6 | Unused `scripts/lib` exports | 19 | 7 | 7 | 63.2% |
| Z7 | Known defects open | 6 | 0 | 0 | 100% |
| Z8 | `test-fast` failures without the sibling | 20 | 0 | 0 | 100% |

zoopdog score: mean 60.7%, unchanged; no metric got worse. Z8: `node scripts/test-fast.js` in a
`git archive HEAD` copy with no sibling: 557 pass, 0 fail.

Fixed this round (test failed first; `make verify` 657 pass, 0 fail, up from 656): the `-local`
popup keeps its explored-site cache in the userscript manager's storage instead of the search
engine's `localStorage`, and removes the copy an older build left there.

Recorded, not fixed: the unpinned to-jyutping download that cjk-ruby runs through a Worker or an
indirect `eval` (needs the published file's hash), and two info notes (the JSONC trailing-comma
regex over string contents, concurrent tabs overwriting each other's label cache); see the round 7
table under "Work items". Rounds 5 and 6's open design items stay open.

Verdict: further review rounds are not worth it. This sweep covered the last unread runtime
fragments and tooling and found one low-severity privacy fix, one supply-chain item that needs a
network fetch, and two notes with no real input behind them. What is left is the owner's decisions
(the five open design items from rounds 5-7 plus the to-jyutping pin) and the metric ceilings
described under round 4, which only a rewrite of the runtimes' IIFE structure would move.

### Round 8 (branch `claude/quality-pass`, 2026-12-12)

| # | Metric | Baseline `4fe4f7a` | After round 7 | After round 8 | Improvement vs baseline |
|---|---|---|---|---|---|
| Z1 | Source JS files outside the type check | 64 of 92 | 35 of 103 | 35 of 103 | 45.3% |
| Z2 | Functions over 80 lines | 30 | 24 | 24 | 20.0% |
| Z3 | Source files over 600 LOC | 4 | 0 | 0 | 100% |
| Z4 | Empty catch blocks | 40 | 37 | 37 | 7.5% |
| Z5 | Duplicate helper groups | 10 | 5 | 5 | 50.0% |
| Z6 | Unused `scripts/lib` exports | 19 | 7 | 7 | 63.2% |
| Z7 | Known defects open | 6 | 0 | 0 | 100% |
| Z8 | `test-fast` failures without the sibling | 20 | 0 | 0 | 100% |

zoopdog score: mean 60.7%, unchanged; no metric got worse. The two new best-effort storage paths
report their failure (`noteError('cache-merge')`, `console.warn`) instead of adding empty catches.
Z8: `node scripts/test-fast.js` in a `git archive HEAD` copy with no sibling: 562 pass, 0 fail.

Fixed this round (each test failed first; `make verify` 665 pass, 0 fail, 3 skipped, up from 657):
seven of the nine open items from rounds 5-7, and the `#zoopdog_search` hand-off mitigated; see
"Round 8" under "Work items" for each choice and its test. The Shift relay commit (`54f071b`) left
`test/popup-frames.test.js` failing until its follow-up (`0f3a419`) gave the harness's messages a
source; every other commit passes on its own.

Still open: the `#zoopdog_search` nonce for searches started from the reader's own page
(cross-repo protocol) and the to-jyutping integrity pin (needs a network fetch for the hash).

### Round 10 (branch `claude/quality-pass`, 2026-12-13)

| # | Metric | Baseline `4fe4f7a` | After round 8 | After round 10 | Improvement vs baseline |
|---|---|---|---|---|---|
| Z1 | Source JS files outside the type check | 64 of 92 | 35 of 103 | 20 of 106 | 68.8% |
| Z2 | Functions over 80 lines | 30 | 24 | 11 | 63.3% |
| Z3 | Source files over 600 LOC | 4 | 0 | 0 | 100% |
| Z4 | Empty catch blocks | 40 | 37 | 35 | 12.5% |
| Z5 | Duplicate helper groups | 10 | 5 | 3 | 70.0% |
| Z6 | Unused `scripts/lib` exports | 19 | 7 | 0 | 100% |
| Z7 | Known defects open | 6 | 0 | 0 | 100% |
| Z8 | `test-fast` failures without the sibling | 20 | 0 | 0 | 100% |

zoopdog score: mean 76.8%, up from 60.7%; no metric got worse. The 90% target is not reached
honestly: Z4 and Z2 hold it down, for the reasons under "Round 10" in "Work items". The three new
files (`scripts/lib/csv.js`, `scripts/lib/openspec-tasks.js`, `scripts/userscript/zd-add-style.js`)
are all type-checked, so the larger file count does not flatter Z1.
Z8: `node scripts/test-fast.js` in a `git archive HEAD` copy with no sibling: 569 pass, 0 fail,
3 skipped.

Fixed this round (each test failed first; `make verify` 674 pass, 0 fail, 3 skipped, up from 665): five defects and one broken test, listed under
"Round 10" in "Work items". `238afcd` left `test/userscript-safe-html.test.js` failing until
`67d028d`; every other commit passes on its own. `book-translator/memory/japanese_loanword_learned.csv`
was missing from the sibling checkout during this round (not touched here), so suites that build
cjk-ruby were run with `BOOK_TRANSLATOR_DIR` pointed at a one-row fixture, as `make verify`'s
isolated run does.

Still open: the `#zoopdog_search` nonce and the to-jyutping integrity pin (as in round 8); a second
TS program for the nom-ruby fragments; Z1's other untyped `-local` fragments (`local-modal.js`,
`local-modal-build.js`, `local-requests.js`, the two form files, `local-form-helpers.js`,
`local-explored-highlight.js`, `local-selection-bar.js`, `popup-nom-review.js`, 40-80 type errors
each), `overlay-labels.js`, `popupdict.runtime.js`, `cjk-ruby.runtime.js` and `js/popupdict.js`.

### Round 11 (branch `claude/quality-pass`, 2026-12-14)

| # | Metric | Baseline `4fe4f7a` | After round 10 | After round 11 | Improvement vs baseline |
|---|---|---|---|---|---|
| Z1 | Source JS files outside the type check | 64 of 92 | 20 of 106 | 16 of 106 | 75.0% |
| Z2 | Functions over 80 lines | 30 | 11 | 10 | 66.7% |
| Z3 | Source files over 600 LOC | 4 | 0 | 0 | 100% |
| Z4 | Empty catch blocks | 40 | 35 | 35 | 12.5% |
| Z5 | Duplicate helper groups | 10 | 3 | 3 | 70.0% |
| Z6 | Unused `scripts/lib` exports | 19 | 0 | 0 | 100% |
| Z7 | Known defects open | 6 | 0 | 0 | 100% |
| Z8 | `test-fast` failures without the sibling | 20 | 0 | 0 | 100% |

zoopdog score: mean 78.0%, up from 76.8%; no metric got worse. Z7 counts the baseline review's six
defects; the revision-token finding of this round is open and listed under "Round 11" in "Work
items" and in `docs/TODO.md`, not counted there. Z8: `node scripts/test-fast.js` in a `git archive
HEAD` copy with no sibling: 574 pass, 0 fail, 3 skipped.

Fixed this round (each test failed first; `make verify` passes): five defects, listed under "Round 11"
in "Work items". Every commit passes on its own. `docs/TODO.md` is new: the forward-looking list
(correctness, completeness, metrics, fault tolerance, observability, disk use) from a scan of the
whole repository.

Still open: the revision token (above), the `#zoopdog_search` nonce and the to-jyutping integrity pin
(as in round 8), a second TS program for the nom-ruby fragments, and the untyped fragments listed
under "Round 11".

### Round 12 (branch `claude/quality-pass`, 2026-12-14)

| # | Metric | Baseline `4fe4f7a` | After round 11 | After round 12 | Improvement vs baseline |
|---|---|---|---|---|---|
| Z1 | Source JS files outside the type check | 64 of 92 | 16 of 106 | 15 of 107 | 76.6% |
| Z2 | Functions over 80 lines | 30 | 10 | 10 | 66.7% |
| Z3 | Source files over 600 LOC | 4 | 0 | 0 | 100% |
| Z4 | Empty catch blocks | 40 | 35 | 30 | 25.0% |
| Z5 | Duplicate helper groups | 10 | 3 | 3 | 70.0% |
| Z6 | Unused `scripts/lib` exports | 19 | 0 | 0 | 100% |
| Z7 | Known defects open | 6 | 0 | 0 | 100% |
| Z8 | `test-fast` failures without the sibling | 20 | 0 | 0 | 100% |

zoopdog score: mean 79.8%, up from 78.0%; no metric got worse at the end of the round. Z1 counts the
new fragment `popup-report.js`, which is type-checked from the start. Z4 went down because five
catches that hid real failures now call `zooReportOnce`, so they are no longer empty; Z4 does not count
`zooReportOnce` itself. Z8 is now printed by `make quality-metrics Z8=1` (a `git archive HEAD` copy, no
`BOOK_TRANSLATOR_DIR`, two workers): 0 failures; the same run by hand gave 601 pass, 0 fail, 3
skipped. `make verify`: 710 tests, 707 pass, 0 fail, 3 skipped.

One commit in the middle of the round (`580fda7`, the circuit breaker) raised Z2 to 13 and Z5 to 4;
the next commit on the transport (`d159a03`) split it and brought both back. Each commit was checked
with the tests it touches, `tsc`, eslint and the userscript lint; `make verify` ran on the last one.

Still open: see "Round 12" under "Work items" and `docs/TODO.md`.

### Visual round, light mode only (branch `claude/quality-pass`, 2026-12-14)

**Owner decision (2026-12-14): light mode only.** zoopdog has no dark mode; no dark mode is planned
(owner, 2026-12-14). No dark-mode work was made in zoopdog in this or any earlier round, so nothing
had to be undone. Dark-page findings in `docs/2026-12-14-visual-review.md` are marked **By design:
light mode only (owner, 2026-12-14)**.

Every P1 of `docs/2026-12-14-visual-review.md` is **Fixed (2026-12-14)**, each with its commit in the
review doc: `[hidden]` in the `-local` modals (`82367f6`); the popup's review button and host-CSS reset
(`065fc85`); AA brand colour pairs, same hues darkened (X1, `7a22a74`, `065fc85`); phone layouts and a
zoomable viewport (X2, X3, `6b2f88d`); the home page's userscript and demo cards (`7d9d41d`); the
frame's one-line Hán/Nôm senses (`b0e213b`); tap lookup on `/popupdict.html` (`996c764`); homophone
paging and capitals (`0c5825c`, moved to `zd-pron-format.js` in `73fcc6f`). The round-2 brainstorm is
in the review doc ("Light-mode improvements, round 2"); done there: X4-X8 (`d025c38`, `0dfdef2`,
`920d86f`, `d771709`) and the polish commits `3e8c466`, `22520c5`, `dd93a2d`, `7a1c6eb`. The
contrast pairs are tested with a small cascade resolver (`test/support/css-cascade.js`, because
jsdom's computed style ignores specificity) in `test/visual-light.test.js`; each new test failed on
`b7932a4` first.

Two commits left a test failing until a later commit: `0dfdef2` (a pug comment naming
`js/zd-pron.js` ahead of its script tag broke the load-order test; fixed in `3e8c466`) and `920d86f`
(the Trusted Types fallback parser rejected the new `role`/`aria-*` attributes; fixed in `d6ed1e8`).
`0c5825c` took `zd-pron-core.js` over 600 lines (Z3 0 -> 1); `73fcc6f` moved the formatter out, so
Z3 is 0 again. Metrics at the end: Z1 15 of 109, Z2 10, Z3 0, Z4 30, Z5 3, Z6 0 (no metric worse
than after round 12; Z1's total grew by the two new type-checked files). `make verify` on `73fcc6f`:
737 tests, 734 pass, 0 fail, 3 skipped.

Still open (light mode): the round-2 rows marked open in the review doc and "Visual (light mode only)"
in `docs/TODO.md`; the largest is moving the dark review bar and export panel to light classes.

### UI styles round (2026-12-16)

Owner, 2026-12-16: "brainstorm more ui styles. The layout cn be changed e.g. Button sidplH but the ui
elements cannot"; light mode only. zoopdog has no style picker, so none was added: four styles
(`paper`, `crisp`, `compact`, `soft`) are preview stylesheets outside the repository, rendered in the
review harness; palettes, type, button display, spacing, per-page layout and contrast are in
`docs/2026-12-16-ui-styles.md`. In the repository only layout refinements of the current look:
`test/ui-layout.test.js` pins the element inventory of the site pages, the frame and the `-local`
modals (`8e2c674`, fixture recorded at `e6a2b34`, unchanged); mascot gutter, homophone count in the
flow, 44 px touch toggles (`36e3b5b`); `-local` modals at full width on phones with Cancel and Confirm
sharing the row (`72460aa`); "Confirm update" displayed as the main action (`3b459ff`). Ideas that
need a new or removed element are under "Needs owner OK" in `docs/TODO.md`.
`make verify`: 743 tests, 740 pass, 0 fail, 3 skipped. Metrics unchanged: Z1 15 of 109, Z2 10, Z3 0,
Z4 30, Z5 3, Z6 0.

### Recent-code review (2026-12-16)

Owner, 2026-12-16: "review 3 repos recent code extremely carefully and commit the improvement plan and
improve them accordingly." Scope: the owner's 2026-12-02 commits where earlier rounds had not read them
(the `/v1/zoopdog/lookup` path end to end, the `innerHTML` lint rule), round 12, the visual rounds and the
UI styles round. Plan and findings: `docs/2026-12-16-recent-code-review.md` (committed before the fixes,
`17e4f0a`). 9 findings, no P0 or P1. Fixed, each with a test that failed first: a throwing health
listener left a `-local` request hanging (`ce44a7c`, `84e14be`); a failed `-local` lookup (e.g. the
server's 503 when `popup_local_dictionary.json` is not built) is said once in the console, and the lookup
sends only the 2000 characters of context the server reads (`05817f4`); a same-revision rebuild kept one
dictionary payload instead of two (`599cbf2`); the review-queue reset tag is constant and a second backup
never overwrites the first (`ce900b2`); the request log drops a path's own query (`b98490f`); the
userscript lint names `outerHTML` and `insertAdjacentHTML` as HTML sinks (`2763863`). Not done: the
overlay's 9 px floor for Nôm labels (a visual change to both overlay scripts) and building the modals just
to show the "server down" toast (low value). `make verify`: 748 tests, 745 pass, 0 fail, 3 skipped.
Metrics unchanged: Z1 15 of 109, Z2 10, Z3 0, Z4 30, Z5 3, Z6 0.

### Display styles round (2026-12-17)

Owner, 2026-12-17: "read the latest codes in the dot and brainstorm and create similar effects: currently
layouts of pages do not have big changes to the page. can we brainstorm e.g. like chats page , so that we
can totally different display style? brainstorm for all pages"; the 2026-12-16 rule (layout may change, UI
elements may not) and light mode only still apply. `docs/2026-12-17-display-styles.md` (`772ec10`):
17 pages and views surveyed, 52 ideas (2-6 per page), grouped into four cross-page styles. zoopdog has no
style picker, so none was added: `conversation`, `ledger`, `split` and `deck` were built as preview
stylesheets outside the repository and rendered at 1280 and 390 px for 11 views each, with contact sheets;
the checks there (DOM identical to Classic, no visible element lost, no phone overflow, 84 colour pairs,
CSS lint) pass. Classic arrangement kept for the explored marks, the export panel and the ruby layers.
The picker is under "Needs owner OK" in `docs/TODO.md`. No code changed in the repository.


### Look picker (2026-12-17)

Owner, 2026-12-17, asked "Should zoopdog get a Look picker so its 4 display styles can be used?":
"Add a picker". Built after book-translator's Look switch: a registry of five looks (Classic, Conversation,
Ledger, Split, Deck) in `zd-extension/js/zd-looks.js`, one labelled `Look` menu as the last item of the
navigation bar on every website page (`ebc66ae`), the four display styles from
`docs/2026-12-17-display-styles.md` ported into `css/look.styl` and `css/look-<id>.styl`, scoped under
`html[data-zd-display]` so that Classic is unchanged (`7b2ffb8`, `c64e6f4`), and the popup frame on the
demo page following the page's look through a `look` protocol message (`ff12dfc`). The choice is stored
in `localStorage` only, falls back to Classic when unknown or when storage is denied, and other tabs follow
it. The element inventory fixture changed only by the picker (`101fbed`). Tests: `test/look.test.js`
(registry, storage, picker labelling, early apply, cross-tab, frame) and `test/look-styles.test.js`
(scoping, token contrast, picker contrast, no hiding or reordering rules, same elements and markup under
every look). The userscript views keep Classic (no settings surface; follow-up under needs owner OK in
`docs/TODO.md`). Renders of Classic and the four looks are outside the repository. How it works:
`docs/look.md`.

### Visual effects round (2026-12-17, evening)

Owner, 2026-12-17: "pull 3 repos and brainstorm add more styles for all pages. not limited to current
patterns. we can add more innovations for visual affects." Same rules as before (same elements, light
only, userscript views keep Classic). `docs/2026-12-17-visual-effects.md` (`3863324`): 43 ideas over the
six website pages and the popup frame (materials, textures, typography, motion), each with readability
and cost notes. Built as four more options in the Look picker (`4d60987`, fixes from the renders
`c653d76`): **Glass** (aurora mesh, frosted nav and panes with a solid fallback, foil edge, focus glow),
**Paper** (grained desk, taped sheets, notebook-ruled input, sticky-note homophones, tilted start links),
**Lacquer** (sơn mài-inspired ivory, lacquer plaques with gold-leaf text, gold inlay, one gold-leaf sweep)
and **Press** (newsprint masthead, double rules, column rules, a drop cap). CSS only; motion is short,
never on the re-rendering results, and off under `prefers-reduced-motion`. New tests in
`test/look-styles.test.js`: glass tints composited over every aurora stop (and the nav over black),
texture ink and the darkened page, `backdrop-filter` only behind `@supports` with a solid fallback and on
at most five surfaces per page, keyframes ending visible, durations, reduced motion covering every
animated look, no `url()` to the network, no rotate or scale on anything that holds a tone canvas; the
existing checks (same elements and markup as Classic, no hiding or reordering, picker contrast) cover the
four new looks. Renders and contact sheets are outside the repository
(`/mnt/project-files/visual-review/effects-2026-12-17/zoopdog/`). Needs owner OK: effects for the
userscript views, a motion switch, a View Transition on look change (`docs/TODO.md`). `docs/look.md`
describes the nine looks.

### Responsive, consistency and polish round (2026-12-18)

Owner, 2026-12-18 (iPhone): "fix button size in mobile", "check all the ui different size/screen. For icon
overlap/size. And ui buttons groups consistency", "improve the visual pleasure". Audit first
(`docs/2026-12-18-responsive-polish.md`, `a6989eb`): every site page and the popup frame at 320–1440 px in
Classic and the eight looks, plus the userscripts' injected UI. Fixed: between 701 and 1023 px the fixed
nav wrapped over the top of every page; it joins the flow there (`4848ca5`). One size scale in
`css/metrics.styl`: nav links and the Look picker one height, the demo page's dialect menu the height of
its Retry button, dialect toggles one flex row with one gap, a 6 px control radius, 16 px type and a drawn
chevron on touch selects (no iOS zoom, a height iOS honours) (`4848ca5`, Split's chevron `0c239c2`), the
Classic phone nav at the looks' 13 px (`fec2f35`). The
Nôm ruby userscript's 喃 toggle docks to the right edge as a 30 × 44 px tab on touch, keeps to the
safe area, reads at 4.5:1 and sits under zoopdog's other layers (`a2b7dd5`). Popup userscripts on touch:
44 px Nôm button, 16 px modal fields, the order form's Nôm field at its 20 px (`27c6b32`). The pink 文A and
the blue chat-bubble buttons in the owner's screenshots are not zoopdog's. Tests:
`test/responsive-polish.test.js` and the toggle test in `test/nom-ruby-runtime.test.js`, all failing on the
old CSS. Before | after sheets outside the repository
(`/mnt/project-files/visual-review/responsive-2026-12-18/zoopdog/`).

### Aesthetic pass (2026-12-18)

Owner, 2026-12-18: "improve the visual pleasure and ui asetical according when checking", then "Not only
fixing bugs but this is a feature request". A visible design upgrade of Classic, the look the owner uses
(`docs/2026-12-18-aesthetic-pass.md`, `cc665e6`): one design system in `css/design.styl` (warm palette with
measured contrast, 1.2 type scale, 4 / 8 spacing, card radius, three soft shadows, 120–160 ms motion), every
rule scoped by `:where(html:not([data-zd-display]))` so the eight looks render pixel-identical. Plum gradient
nav with tinted hover pills, paper footer, teal gradient title and lifting start cards (`07b684d`); status
pill with a state dot, primary Retry, instructions card with a key cap, white card fields with a focus glow
(`07b684d`); light tool page, card text box, segmented toggles, sunken dialect and guide cards with gradient
headers, striped homophone rows, a count pill (`a836e02`); the popup frame as a paper card with a tinted part
of speech chip (`c5bd442`); the userscripts' popup card, -local buttons, bars, modals and 喃 toggle get
layered shadows and hover / press states (`2d3bb43`). New motion only under
`prefers-reduced-motion: no-preference`, none under `#output-row`. Tests: `test/aesthetic-pass.test.js`
(`bc71aa1`), all failing on the old CSS; the morning round's tests and the element inventory pass unchanged.
Before | after sheets outside the repository (`/mnt/project-files/visual-review/aesthetic-2026-12-18/zoopdog/`).

### Workspace, Phase 1 (2026-12-19)

Owner, 2026-12-19: "our current interfaces are still in the frame of the classic(old) and never transcends
it ... free combine ... keep the backend code similar ... so that we can easily switch back??", then "Build
phase 1". Built per `docs/2026-12-19-free-layout-shell-plan.md`: `workspace.html`, its own light "studio"
sheet (`css/workspace.styl`) and scripts under `js/workspace/` (`dce2d97`): a board of tiles (Text, Reading,
Homophones, About) in any order and size on a 4 / 2 / 1 column grid, two presets, a dialect chip per tile,
collapse, a per-tile arrange panel, Arrange mode, Alt+arrow keys with focus kept and moves announced, one
shared text, the pronunciation scripts loaded only when a tile needs them, layouts saved in this browser
(`zoopdogWorkspace`, versioned, normalised, `?reset`) and exported to / imported from a file. Classic's one
change is a "Workspace" link next to Look (`5e98fc2`, inventory fixture for that link only). Tests
`test/workspace-layout.test.js`, `test/workspace-shell.test.js` (`4ae0685`), including a contract test that
the Workspace calls no endpoint and results equal to Classic's pages. Phone Text tile fix `d8b0785`. Sheets
outside the repository (`/mnt/project-files/visual-review/shell-2026-12-19/zoopdog/`).

### Workspace, Phase 2 (2026-12-19)

Owner: "Build phase 1", then "Remember always make decisions for me no need ask again". Built the plan's
Phase 2 (`ab02c4d`): a Dictionary tile (the demo page's dictionary in IndexedDB `entries`, same schema; the
popup frame docked in the tile over the unchanged protocol, never shorter than `FRAME_BOUNDS.maxHeight`;
status and Retry), pointer lookup in the Dictionary tile's text and in Homophones lists (docked, or the
floating popup when no open Dictionary tile is on screen), IPA and Guide tiles (a section of `pronguide.html`,
sounds played only on a press), the Reading preset, and one allowlisted file reader (`ws-data.js`). Decisions
in the plan's "Decided during build (Phase 2)". Tests `test/workspace-dictionary.test.js` (`bcfef68`). Sheets
outside the repository (`/mnt/project-files/visual-review/shell-phase2-2026-12-19/zoopdog/`).

### Workspace, Phase 3 (2026-12-19)

Built the plan's Phase 3 on the owner's standing "make decisions for me": layout schema v2 with a v1 migration
(`a6aa36d`); tabs in a tile (Stack / Unstack, the tabs pattern), pointer drag by a grip in Arrange mode with the
others gliding (Escape puts it back), the Find palette (Ctrl+K / ⌘K), named layouts in the Layout menu, Text A /
Text B with a Compare preset, and keyboard lookup (Ctrl+Enter / ⌘+Enter, Look up, the palette) (`092916a`,
look `f9e0535`). Classic popup headword bug verified and fixed in `frame.js` (`ec44090`, `test/frame-width.test.js`).
Tests `test/workspace-phase3.test.js` (`6be93ee`, `a359c29`). Decisions in the plan's "Decided during build
(Phase 3)". Sheets outside the repository (`/mnt/project-files/visual-review/shell-phase3-2026-12-19/zoopdog/`).

### Tone staff and Tone atlas (2026-12-20)

Built the research round's pick (`docs/2026-12-20-style-ideas-research.md`, section 4, deviations in its
"Changed during build"): `zd-pron-drawtones.js` reads its drawing style from CSS variables once per render and
draws the contours on the five Chao levels; unset, the drawing is call for call the one before (`1db84cb`,
`5687286`). Classic opts in from `css/design.styl`, the Workspace from `css/workspace.styl`. The Workspace's new
Tones tile shows six tones x three dialects on the same staff, tones that sound alike outlined (`1f8cfd7`). Tests
`test/tone-staff.test.js`, `test/workspace-tones.test.js`. Sheets outside the repository
(`/mnt/project-files/visual-review/picks-2026-12-20/zoopdog/`).

### Style ideas, batch 1 (2026-12-20)

Owner: "impl all of them carefully". Built seven of the research doc's ideas (status table at its top, deviations
in its "Changed during build (batch 1)"): fluid type in Classic (`9759452`), pattern-coded phonemes under the chips
(`b0f5a95`, `4f04c36`), interlinear ruby in the two ruby userscripts (`5fc71b6`), and three new looks in the Look
menu: Specimen with tone hues (`3d8e422`), Exhibit (`0c3101b`) and Đông Hồ (`3696326`). Classic's desktop sizes,
the backend, the endpoints and the frame protocol are unchanged. Tests `test/fluid-type.test.js`,
`test/phoneme-cues.test.js`, `test/interlinear-ruby.test.js`, `test/look-type-print.test.js`. Sheets outside the
repository (`/mnt/project-files/visual-review/ideas-2026-12-20/zoopdog/sheets/`).

### Style ideas, batch 2 (2026-12-20)

The other seven of the research doc's ideas (status table at its top, deviations in its "Changed during build
(batch 2)"): three new looks in the Look menu, North to south (`ed30019`), Calm reading (`6e608ab`) and Chunky
(`20a86b6`); a cross-fade when a look is picked, where the browser has View Transitions and motion is allowed
(`ab93caf`); in Classic, dialect columns that switch as one on 600-900 px windows (`ee935e6`, switch
`$dialect-switcher`) and a scroll progress line on the notation guide's nav (`cbc56e5`); and the joined tone
letters, found already true and kept by tests (`7d54d81`). The backend, the endpoints, the frame protocol and
Classic's desktop and phone layouts are unchanged. Tests `test/joined-tone-letters.test.js`,
`test/guide-progress.test.js`, `test/dialect-switcher.test.js`, `test/look-northsouth.test.js`,
`test/look-calm.test.js`, `test/look-chunky.test.js`, and the look-morph cases in `test/look.test.js`. Sheets
outside the repository (`/mnt/project-files/visual-review/ideas2-2026-12-20/zoopdog/sheets/`).

### More styles (2026-12-23)

Owner: "brainstorming and add more styles. more then 10". Sixteen candidates, twelve built, each one step back to
its default (`docs/2026-12-20-style-ideas-research.md`, "2026-12-23 round": status, commits, Safari notes and what
changed during the build). Four looks in the Look menu: Bento (`c94b93e`, `0c38253`), Air mail (`ee420a7`),
Gạch bông (`d18e9c9`), Highlighter (`16f2a57`). Four popup card styles in the Popup style menu (demo page and both
popup userscripts): Hanging (`2023812`), Chips (`1178772`), Sense line (`032b75b`), Receipt (`0ab5d55`). A new
Tile style menu in the Workspace's Layout menu with Window (`280a499`), Sticky wall (`75419c9`), Cork board
(`602b640`) and Folder (`a233f44`). No motion, no new dependency, backend, endpoints, `#zoopdog_search`, settings
keys and frame protocol unchanged. Tests `test/look-bento.test.js`, `test/look-airmail.test.js`,
`test/look-gachbong.test.js`, `test/look-highlighter.test.js`, `test/popup-styles-1223.test.js`,
`test/workspace-tile-style.test.js`. Sheets outside the repository
(`/mnt/project-files/visual-review/styles-2026-12-23/zoopdog/sheets/`).
