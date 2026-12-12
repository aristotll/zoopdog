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
