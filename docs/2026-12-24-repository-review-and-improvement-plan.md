# Repository review and improvement plan (2026-12-24)

Written 2026-12-24 at `ed30b58`. Covers everything since the review of 2026-12-23 (`25e622a..ed30b58`: 4 commits, 125 files).
Sister plans, same date and method: `docs/2026-12-24-repository-review-and-improvement-plan.md` in `book-translator` and in `online-dict`.
This round **reviewed and planned only: no code was changed**.

Status words: **Open** = ready to do; **Owner** = needs a decision, a device or an account only the owner has.
Priorities: **P1** hides a fault, loses data or wastes a lot; **P2** degrades a feature or a measurement; **P3** cleanup.
Size: S = one file and its test, M = several files, L = more.

## Summary

The changes are sound: ruby in short slices, the Stay (Safari) rules, the label layer inside `<body>`, HTTPS first for the dictionary and
the release pruning were read and no bug was found. Every check passes. What is left is about branches: `master` is far behind
the code in use, and `claude/quality-pass` waits to be merged.

## Findings

| # | Pri | Where | What is wrong | Evidence | Fix | Size | Status |
|---|---|---|---|---|---|---|---|
| 1 | P2 | `master` (the default branch) | Last commit 2026-12-02, 333 commits behind the working branch. A new clone or a visitor gets the old code, and scheduled workflows run on it (the dictionary meaning audit of 12-21 did) | GitHub's compare: 333 ahead, 0 behind | Fast-forward `master`, or make the working branch the default one. The first keeps every link working | S | **Owner** |
| 2 | P2 | `origin/claude/quality-pass` | 26 commits wait, 1 behind; merges without a conflict | `git merge-tree` | Step 1 | S | Done 2026-12-24: merged; its looks are still not seen in a real browser |
| 3 | P3 | `.github/workflows/stay-webkit.yml` | The check is red without a fault in the code: the macOS job is cancelled after 15 minutes because GitHub had no runner for it | "The job was not acquired by Runner ... capacity constraints", 0 steps run. 4 of the last 9 runs; Linux passed in all 9 | Run macOS only on the working branch, on pull requests and by hand; keep Linux on every push. Until then: re-run it, it is not a failure | S | Done 2026-12-24 |
| 4 | P3 | `docs/2026-12-24-ruby-performance-plan.md` | It still lists publishing a release as open | `userscripts-v2026.12.24` was published from `ed30b58` | Mark it done; the check on an iPhone stays open | S | Done 2026-12-24 |

## Plan, in order

1. **Merge `quality-pass` into the working branch (2)** and run `make verify`. *Accept when* it is green, WebKit on Linux passes and
   `git log <working branch>..origin/claude/quality-pass` is empty. Its new looks were never seen in a real browser (its own TODO says so): look
   at them before a release.
2. **Bring `master` up to date (1, Owner)**, after step 1, so that it is done once. *Accept when* `master` and the working branch are the same commit.
3. **WebKit check that is only red for a reason (3).** *Accept when* a push to another `claude/` branch starts no macOS job.
4. **On an iPhone with Stay (Owner):** ruby on a long page, and the labels under the popup on zhihu.com. Then close the ruby plan (4).
5. **Still with the owner since 12-23:** delete the old releases (`--prune --keep 5`, read the list, then `--apply`), and the large files in git.

## Checks and what was not verified

| Check | Result |
|---|---|
| Script tests (`make verify-scripts`) | 1,046 tests: 1,043 passed, 3 skipped, 0 failed |
| `verify-browser`, `check-types`, `lint`, `format-check`, `quality-ratchet-check`, `check-generated`, `check-openspec` | pass |
| GitHub Actions at `ed30b58` | Verify and Stay / WebKit both pass |

Observation: `test/responsive-polish.test.js` ran for more than four of the 6.5 minutes of the script tests (other suites were running on
the same machine). It computes the cascade for every page, look and width; if it becomes a nuisance, split it by page.

Not run: `browser-smoke` and `stay-webkit` on this machine, anything on an iPhone. The contents of `quality-pass` were not reviewed.
