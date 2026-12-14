# TODO: what to do next (2026-12-14)

A forward-looking list from a scan of the whole repository after quality-pass round 11
(`docs/2026-12-12-quality-pass-plan.md`). Every item says what and why, where, and a concrete first
step. Each claim was checked in the code on branch `claude/quality-pass`; anything not checked is
marked **[ASSUMPTION]**. Priorities: **P1** loses data, money or disk, or hides a fault; **P2**
degrades a feature or blocks a metric; **P3** cleanup.

Context the items rely on: the `book-translator` reader server (`http://127.0.0.1:8770`) runs on
the owner's Mac, which has little free disk, so large or repeated local copies are a cost and large
files that are not needed locally can go to GitHub Releases (within fair use).

## Top 10

| # | P | Item | Theme |
|---|---|---|---|
| 1 | P1 | Prune old `zd-extension/js/vnedict.<revision>.json` generations | Disk |
| 2 | P1 | `-local` Nôm forms: send the preview's `revision` token on Confirm | Correctness |
| 3 | P1 | `-local`: back off when the reader server is down or slow | Fault tolerance |
| 4 | P1 | Keep a bounded number of `userscripts-<timestamp>` GitHub releases | Disk / fair use |
| 5 | P2 | Local transport: tell a bad answer from a timeout | Fault tolerance |
| 6 | P2 | Move large tracked files that are not built from to a release archive | Disk |
| 7 | P2 | `zooOpenGoogleSearch`: release only its own in-flight entry | Correctness |
| 8 | P2 | Log the errors the selection bar and the explored cache swallow | Observability |
| 9 | P2 | Pin the to-jyutping `@require` with an integrity hash | Correctness / security |
| 10 | P2 | Make the manual metrics (Z7, Z8) and the benchmark run in CI | Metrics |

Details follow, grouped by theme; the top 10 are numbered as above.

## Disk use and backups

**1. P1: prune old dictionary generations.**
- What and why: `publishDictionaryAndMetadata` in `scripts/build-extension-vnedict-json.js` writes
  the immutable `zd-extension/js/vnedict.<sha256>.json` (9.7 MB today) for each new dictionary
  revision. It also keeps the mutable `vnedict.json` (another 9.7 MB) and never deletes an older
  revision; there is no `readdirSync`/`rmSync` of old payloads. `test/helpers/ensure-built.js`
  rebuilds whenever `zd-extension/db_src` changes, so every edit to a user Nôm entry that changes the
  dictionary leaves another 9.7 MB file behind in every checkout. The files are gitignored, so
  nothing shows the growth.
- Where: `scripts/build-extension-vnedict-json.js` (`publishDictionaryAndMetadata`).
- First step: after the metadata is written, delete `vnedict.<64 hex>.json` files other than the new
  revision and the one the previous metadata named (keep one generation for clients mid-load). Add a
  test that publishes three revisions into a temp dir and finds exactly two payloads left.

**4. P1: bound the userscript releases.**
- What and why: `scripts/release-userscripts.js` creates a new release per publish, tagged
  `userscripts-YYYYMMDD-HHMMSS` (`releaseTag`), with the dictionary (about 9.7 MB) and the scripts as
  assets, and never deletes one. Installed copies update from `releases/latest/download`
  (`releaseBaseUrl` in `scripts/lib/paths.js`), so older releases are only storage on GitHub.
- Where: `scripts/release-userscripts.js` (`main`, after `gh release create`).
- First step: add a `--keep N` option (default 5) that lists `userscripts-*` releases with
  `gh release list` and deletes the oldest beyond N with `gh release delete --cleanup-tag`, behind a
  dry-run that prints what would go. Test the selection logic as a pure function.

**6. P2: archive large tracked files that nothing builds from.**
- What and why: the largest tracked files are `zd-extension/db_src/vnedict.json` (9.7 MB, a build
  intermediate), `zd-extension/db_src/vnedict2.json` (6.8 MB), `img/shareurlimg.psd` (5.7 MB, a
  design source) and `zd-extension/db_src/evdict.txt` (2.0 MB). `docs/dictionary-data.md` says which
  are source, generated or unused; the decision is the open item M5 in
  `docs/plans/performance-and-maintainability-review-2026-11.md`. Each change to a tracked 9.7 MB
  JSON adds its full size to every clone's history.
- Where: `zd-extension/db_src/`, `img/`.
- First step: owner decision per file. For files marked unused or design-only, upload them as assets
  of one `archive-YYYY` release, record the asset name and sha256 in `docs/dictionary-data.md`, then
  remove them from the tree (history keeps them; no rewrite).

**P3: show the on-disk cost of a build.** `make verify` prints nothing about the bytes it leaves in
`zd-extension/js/` and `dist/`. First step: have `build-extension-vnedict-json` print the total size of
the payloads it keeps, so growth is visible in the log.

## Correctness

**2. P1: send the Nôm preview's revision on Confirm.**
- What and why: book-translator's reader sends the `revision` token that the preview returns, and the
  server refuses a stale one with 409 `stale_nom_revision`. It treats a missing token as a legacy
  client and skips the check. The `-local` Chữ Nôm and order modals never send it (no `revision` in
  `scripts/userscript/local-nom-form.js` or `local-nom-order-form.js`). So an entry changed between
  Preview and Confirm, for example in another tab or in the reader, is overwritten with what the diff
  did not show.
- Where: `local-nom-form.js`, `local-nom-order-form.js`; contract in `docs/local-mode.md`.
- Status (2026-12-14): the owner answered "not yet"; the code stays as it is until the owner asks.
- First step: owner sign-off, because it adds a field to a `-local` request (the round-11 attempt was
  stopped for that reason). Then keep `payload.revision` from the preview, send it on Confirm, clear
  it in `resetPreview`, and on 409 return to Preview with a message. Add a harness test where the
  server answers 409.

**7. P2: release only the request's own in-flight entry.**
- What and why: `zooOpenGoogleSearch` (`scripts/userscript/local-requests.js`) deletes
  `zooSearchInFlight[key]` on a fixed 15 s timer. If that request settled earlier and a newer one for
  the same key started, the timer deletes the newer entry, and a third click starts a duplicate.
- Where: `local-requests.js`, `release`.
- First step: delete only when `zooSearchInFlight[key] === run`; add a fake-timer test with two
  requests for one key.

**P2: the `-local` Nôm form's refresh paths.** The `nomRefresh` error path does not check `isCurrent`
and shares its guard with `refreshSuggestions`, so it can drop the notes fill. `zooOpenNomModal` does
not cancel a pending `refreshDebounced`. Where: `local-nom-form.js`. First step: a harness test that
opens the modal for word A, then for word B before A's refresh answers, and expects B's notes.

**P3: Escape closes a modal with unsaved edits.** [ASSUMPTION: not reproduced; a datalist popup may
take the key first.] Where: `local-modal.js` (`zooBindModalDismiss`). First step: a test with a dirty
field and an Escape keydown.

**P3: check `action.path` from the server.** `-local` joins a server-supplied path to the base URL
without checking that it starts with `/`. The server is trusted, so this is defensive only. First
step: reject a path that does not start with `/` in the transport.

## Fault tolerance

**3. P1: back off when the reader server is down or slow.**
- What and why: every `-local` request goes through `createZooLocalTransport` with an 8 s timeout
  (`ZOO_LOCAL_REQUEST_TIMEOUT` in `scripts/userscript/local-server.js`) and no memory of failures. When
  the Mac's server is stopped or busy, each hover, search and highlight sends a new request that waits
  up to 8 s, so they pile up, and the reader sees only missing results.
- Where: `scripts/userscript/local-transport.js`, `local-server.js`.
- First step: a small circuit breaker in the transport. After 3 consecutive connection failures or
  timeouts, fail fast for 30 s, then let one probe through, with the state readable by the UI. Test it
  with a fake `send`.

**5. P2: tell a bad answer from a timeout.**
- What and why: in `local-transport.js` `onload`, a 2xx body that is not JSON resolves as `{}` (the
  caller sees an empty result, not an error). A non-2xx body of JSON `null` throws on
  `payload.error` inside `onload`; the promise then settles only by the watchdog, as "request timed
  out", which hides the server's real status.
- Where: `local-transport.js`, `onload`.
- First step: reject 2xx non-JSON as `bad response (status)`, and read `payload && payload.error`.
  Add two transport tests.

**P2: a corrupt Nôm review queue blocks flagging and export.** If the stored queue fails to parse or
validate, `read()` in `scripts/userscript/nom-review-store.js` throws. Every flag then fails (the
button says so since round 11), and the export panel only logs to the console and does not show, with
no repair path. Where: `nom-review-store.js`, `popup-nom-review.js`. First step: on a parse failure, keep the raw value under a
backup key, start an empty queue and say so once.

**P3: CDN failure for to-jyutping.** If the `@require` fails to load, the cjk-ruby Jyutping layer has no
fallback message. [ASSUMPTION: the userscript manager's behaviour on a failed `@require` was not
tested.] First step: check `typeof ToJyutping` at start and show one console warning.

**P3: storage quota.** `zooExploredCacheWrite` (`local-explored-highlight.js`) drops a failed write
silently, and the cache of explored-site matches has no visible size bound. [ASSUMPTION: growth was not
measured.] First step: cap `matches` at a fixed number of keys (oldest out) and count failed writes.

## Observability

**8. P2: log what is swallowed.**
- What and why: `zooHandleSelectionChange` (`local-selection-bar.js`) catches every error to protect
  third-party pages, and logs nothing. `zooExploredCacheWrite` ignores quota errors. A broken
  selection bar or cache is therefore silent.
- Where: those two functions; the 35 empty catches counted by Z4.
- First step: a shared `zooReportOnce(tag, error)` that logs the first error per tag to the console
  with a `[Zoopdog]` prefix. Use it in these two places and count it in Z4.

**P2: a health indicator for `-local`.** The reader cannot see whether the server is reachable. First
step: once item 3 exists, show its state (ok, slow, down) in the existing toast or the selection bar.

**P3: server request timings.** No `-local` request records how long it took. First step: keep the
last 20 durations and failures in memory, readable from the console (`window.__zoopdogLocalStats` or
the manager's menu) for bug reports.

## Metrics and CI

**10. P2: automate Z7, Z8 and the benchmark.**
- What and why: `make quality-metrics` prints Z1-Z6 only; Z7 (open defects) and Z8 (`test-fast`
  without the sibling) are counted by hand each round. `scripts/bench-nom.js` is not run in CI
  (`.github/workflows/` has no bench step).
- Where: `scripts/quality-metrics.js`, `.github/workflows/verify.yml`.
- First step: add a CI job that runs `node scripts/test-fast.js` in a `git archive` copy with no
  `BOOK_TRANSLATOR_DIR` (Z8 as a gate), and print its failure count from `quality-metrics`.

**P2: browser smoke is informational.** `browser-smoke` in `verify.yml` is `continue-on-error: true`.
First step: record its pass rate over the next 20 runs; make it blocking once it has had no flaky
failure.

**P2: type the rest.** Still outside `tsconfig.json`: `js/popupdict.js` (112 errors when probed),
`local-modal.js`, `local-form-helpers.js`, `local-nom-form.js`, `local-nom-order-form.js`,
`local-selection-bar.js`, `local-explored-highlight.js`, `popup-nom-review.js`,
`popupdict.runtime.js`, `cjk-ruby.runtime.js`, and the nom-ruby fragments, which need a second TS
program because they share names with the popup fragments. First step: `local-form-helpers.js`, whose
server answers are now declared in `popupdict-runtime.d.ts`.

**P3: Z4.** 35 empty catches. First step: after item 8, replace the catches that hide real failures
with `zooReportOnce`; keep the ones that guard optional browser APIs, each with a comment.

## Completeness and security

**9. P2: pin the to-jyutping `@require`.**
- What and why: `scripts/userscript/cjk-ruby.runtime.js` loads
  `https://cdn.jsdelivr.net/npm/to-jyutping@3.1.1/dist/index.js` with no `#sha256=` integrity hash, so
  a changed CDN file runs with the userscript's grants. This has been open since round 8.
- Where: the `@require` line and `test/cjk-ruby-userscript.test.js`, which asserts the URL.
- First step: the package is not in `node_modules`, so fetch `dist/index.js` once on a machine with
  network access, compute its sha256, append `#sha256=<base64>` (Tampermonkey and Violentmonkey
  check it) and assert it in the test. [ASSUMPTION: every manager the owner uses honours the hash.]

**P2: `#zoopdog_search` nonce.** The marker a page uses to talk to the search helper carries no
per-session secret, so a page script can forge it. This has been open since round 8. It must not
change without a matching change in book-translator. First step: write the cross-repo contract in
`docs/local-mode.md` before any code.

**P3: phase-4 items.** `docs/plans/performance-and-maintainability-review-2026-11.md` still has P1
step 3 (`@resource` for the dictionary), P7 and M5 open, awaiting decisions. First step: owner review
of that section.

**P3: `og:image` over http.** The pages' `og:image` points to `http://tabidots.io`. First step: change it
to https in `meta.pug` if the host serves it, and regenerate the pages.
