# Repository review and improvement plan (2026-12-23)

Written 2026-12-23 at `0084fe9`. Sister plans, same date and method: `docs/2026-12-23-repository-review-and-improvement-plan.md`
in `book-translator` and in `online-dict`. This round **reviewed and planned only: no code was changed**.

Status words: **Open** = ready to do; **Owner** = needs a decision or an account only the owner has.
Priorities: **P1** hides a fault, loses data or wastes a lot; **P2** degrades a feature or a measurement; **P3** cleanup.
Effort: S = under an hour, M = half a day, L = more.

## Summary

The code is healthy: `make verify` passes (1,011 tests, 0 failures) and nothing found here breaks what a user sees.
The problems are in what surrounds it:

1. CI has been red on every push since 2026-12-14, for a cause that has nothing to do with the code, so it no longer warns of anything.
2. Release pruning does not see the releases made since the tag format changed on 12-12. The obvious one-line fix is a trap:
   after the next publish it would delete the release that every fresh clone depends on.
3. The quality metrics are measured but nothing stops them getting worse, and they have.

## Scope and method

- Read: the backlog (`docs/TODO.md`), the 12-14 and 12-16 reviews, the release, dictionary-fetch and metrics scripts, the Local
  form code, part of `popup-mobile.js`, and the full diff of `0084fe9` (notes join). Not a line-by-line reading of the repository.
- Ran: `make verify`, `make check-openspec`, `make quality-metrics` with and without `Z8=1` (also at `d8f36fc`, `49c2c0c`,
  `6be3698`), Prettier 3.3.3 `--check`, and the GitHub Actions and Releases history.
- Node 22 was used; `package.json` asks for 24.

## Findings

| # | Pri | Where | What is wrong | Evidence | Fix | Effort | Status |
|---|---|---|---|---|---|---|---|
| 1 | P1 | `.github/workflows/verify.yml` (`metrics`), `scripts/quality-metrics.js` (Z8) | The `metrics` job fails on every push, so a real failure would not stand out | Last green run 2026-12-14 (`60132aa`). Z8 runs the fast tests in a `git archive HEAD` copy, which lacks `zd-extension/db_src/vnedict2.json` (out of git since about 12-06). Result: 11 failures, 12 `ENOENT` on that file. The `verify` and `browser-smoke` jobs pass | See step 1 | S | Done 12-23 |
| 2 | P1 | `scripts/release-userscripts.js:48` (`RELEASE_TAG`), `:113` (`releaseTag`) | `--prune` never sees the releases made since 12-12: the pattern wants `userscripts-YYYYMMDD-HHMMSS`, new tags are `userscripts-v<version>` | 35 releases, 1.17 GB in all, about 82 MB for each new one. Run on the real list, `--keep 5` selects 26 old-format releases (576 MB) and none of the four new-format ones, whatever their age. Nobody has run it with `--apply` yet | See step 2. **Do not just widen the pattern** | M | Done 12-23; `--apply` is the owner's |
| 3 | P1 | `scripts/fetch-dictionary.js:22` | Nothing protects the pinned dictionary release `userscripts-20261206-191156` from pruning; it is spared only by its place in the list | It is the fifth newest today. Simulated with the pattern widened: kept now, **deleted after one more publish**. Then every fresh clone and CI run fails to build | Same change as #2 | - | Done 12-23 |
| 4 | P2 | `scripts/quality-metrics.js` | Metrics have no recorded ceiling, so they only drift up | Table below | See step 4 | M | Done 12-23 (`quality-ratchet.json`) |
| 5 | P2 | `scripts/fetch-dictionary.js:27` (`ghRelease`) | A fresh clone in a Claude cloud session cannot fetch the dictionary | `gh release download` uses GraphQL, refused there with 403. The plain HTTPS address of the same asset worked and matched the pinned SHA-256 | Download over HTTPS first (public repository), `gh` as fallback; keep the hash check | S | Done 12-23 |
| 6 | P2 | `scripts/userscript/cjk-ruby.runtime.js:19`, `cjk-ruby-jyutping.js:10-12` | Third-party code from a CDN runs without an integrity check | `@require` of `to-jyutping@3.1.1` has no `#sha256=`; three fallback addresses load the same file at run time | Add `#sha256=`. The npm package's `dist/index.js` (388,983 bytes) is `c79b54f417e696dcf155fb1d60bc599731e9fbcafaa8574650cd861ddf14ad09`; compare with what jsDelivr serves first (not reachable from the review machine). Check the hash in the run-time fallback too | S | Done 12-23 |
| 7 | P2 | repository | Formatting drifted three days after the Prettier pass | 15 files fail `prettier@3.3.3 --check`; neither `make verify` nor CI checks | Format once in a commit of its own, then add `format:check` to `make verify` | S | Done 12-23 |
| 8 | P2 | `docs/TODO.md` | The backlog listed finished work as open, so it cannot be trusted for choosing what is next | Item 2 (send the Nôm preview's `revision`) has been in the code since `06031a7`: `scripts/userscript/local-entry-diff.js:119`. Item 6 still counted `vnedict2.json` as tracked | Corrected in this round; see step 6 for the cause | S | **Done** |
| 9 | P3 | `meta.pug`, `css/style.styl`, `zd-extension/css/zoopdog.styl` | `og:image` over plain http; Google Fonts imported from CSS, a third-party request on every page | In the source | Serve both from this repository | S | Done 12-23 |
| 10 | P3 | `#zoopdog_search` marker | A page script can forge the message to the search helper | No per-session secret; open since round 8 | A nonce, changed with book-translator in one piece of work | M | Done 12-23 |
| 11 | P3 | tracked files | Large files nothing builds from | `zd-extension/db_src/vnedict.json` 9.7 MB, `img/shareurlimg.psd` 5.7 MB, `vnedict.txt` 2.1 MB, `evdict.txt` 2.0 MB | Move to a release asset with a pinned hash. Check `docs/dictionary-data.md` per file first; history keeps the size, only new checkouts shrink | M | Owner decides |
| 12 | P3 | `openspec/changes` | Two finished changes are still listed as active | `chunom-layer-hardening`, `harden-runtime-and-dictionary-processing` | Archive with `/openspec-archive-change` | S | Done 12-23 |

### Metrics over ten days

| Commit | Z1 | Z2 | Z3 | Z4 | Z5 |
|---|---|---|---|---|---|
| `d8f36fc` (12-16) | 15 | 10 | 0 | 30 | 3 |
| `49c2c0c` (12-20, Prettier) | 21 | 26 | 3 | 60 | 8 |
| `6be3698` (12-20) | - | 37 | 9 | - | 17 |
| `0084fe9` (now) | 22 | 43 | 12 | 64 | 19 |

Read with care. These metrics count lines, and Prettier made lines, so part of the jump is not worse code. But Z2, Z3 and Z5
kept rising after the formatting commit, and that part is real.

## Plan, in order

**Step 1. Make CI green (#1).** Run `make fetch-dictionary` in the `metrics` job, and have Z8 copy the fetched dictionary into its
archive copy. Z8 exists to catch files that were forgotten in git, so copy that one known file by name, never "all ignored files".
*Accept when:* `make quality-metrics Z8=1` prints Z8 = 0 on a fresh clone and the workflow is green.
Do this first: every later step relies on CI meaning something.

**Step 2. Repair pruning safely (#2, #3).** In `selectReleasesToPrune`: match both tag formats; order by the release's date, not
by tag text (as text, `v2026.12.9` sorts after `v2026.12.20`); always exclude `DICTIONARY_SOURCE.tag` and the latest release.
*Tests:* a mixed list keeps the newest five; the pinned tag survives at every `--keep`; an unknown tag is never selected.
*Accept when:* the dry run's list looks right. **Owner:** run `--apply` after reading that list; deletion cannot be undone.
The 576 MB can be freed today with the present code, which keeps the pinned release.

**Step 3. Fetch without `gh` (#5), pin the library (#6).** Independent, small.

**Step 4. Stop the drift (#7, #4).** Format first, then record today's Z1-Z5 in a file that `make verify` compares against: a
rise fails, a fall is recorded. This is the ratchet book-translator already uses. Do it after formatting, or the baseline
includes noise. Then lower Z2 and Z4 when touching those files; no separate refactoring project.

**Step 5. Cleanup (#9, #12), then the owner's items (#10, #11).**

**Step 6. Keep one backlog.** This repository has about 20 dated plan files, and #8 shows the result: the same item
lives in several and is closed in none. From now on `docs/TODO.md` is the only list of open work; dated files are
records; the commit that finishes an item also marks it there.

## Shared with the other two repositories

| Topic | State | Where the plan is |
|---|---|---|
| Private repositories have no working CI | book-translator and online-dict jobs do not start because of GitHub billing. zoopdog is public and does run | book-translator plan, step 1 |
| Formatting check | zoopdog 15 files, book-translator 106, online-dict clean | each repository's plan |
| Cloud sessions cannot use `gh release` | affects this repository's dictionary and book-translator's bulk data | #5 here; book-translator plan |
| Local mode contract (`:8770`) | `0084fe9` and its book-translator half (`c717143`) agree: `note`/`join`, `picks=1`, the older form for scripts not yet updated | nothing to do |

## Checks and what was not verified

| Check | Result |
|---|---|
| `make verify` | pass: 1,011 passed, 0 failed, 3 skipped (after placing the dictionary by hand, see #5) |
| `make check-openspec` | pass |
| `make quality-metrics` | table above; Z6 = 0 |
| `make quality-metrics Z8=1` | **fails**, 11, the same as CI |

Not verified: anything in a real browser or on a phone, the Local mode against a running reader server, and whether
`tabidots.io` serves https.
