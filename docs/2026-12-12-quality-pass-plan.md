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

Done: Round 1 items 1-5, Round 2 items 6, 7, 8, 10, 11. Open: item 9 and Round 3.
