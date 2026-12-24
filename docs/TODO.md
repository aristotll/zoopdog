# TODO: what to do next (2026-12-14)

Round 12 (2026-12-14) did the items marked **Done**; the rest stay open with the reason noted.

**Newest review: [2026-12-24](2026-12-24-repository-review-and-improvement-plan.md).** No bug found in the changes since 12-23. Open from it:
bring `master`, 333 commits behind, up to date (P2, **owner**); look at the styles merged from `claude/quality-pass` in a real browser
before the next release (P2). Done the same day: that merge, the WebKit check on macOS only where it matters, the ruby plan's release.

**Review before it: [2026-12-23](2026-12-23-repository-review-and-improvement-plan.md).** Its steps 1-6 were done the same day
(the plan's Status column says how). This file is the only list of open work: dated plans are records, and the commit that
finishes an item marks it here.

Open, and only the owner can do or decide it:

| P | Item | Why it waits |
|---|---|---|
| P1 | Delete the old userscript releases: read the list of `node scripts/release-userscripts.js --prune --keep 5`, then add `--apply` | Deleting a release cannot be undone |
| P3 | Move `vnedict.json`, `vnedict.txt`, `evdict.txt` and `shareurlimg.psd` out of git (item 6) | 19 MB; a decision about where the archive lives |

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
- **Done (2026-12-14, round 12)**: `pruneRevisionPayloads` in `build-extension-vnedict-json.js` keeps the new and the previous
  revision after each local build (a static deploy, `publish-runtime-dictionary.js`, never prunes);
  tests in `test/publish-runtime-dictionary.test.js`.

**4. P1: bound the userscript releases.**
- What and why: `scripts/release-userscripts.js` creates a new release per publish, tagged
  `userscripts-YYYYMMDD-HHMMSS` (`releaseTag`), with the dictionary (about 9.7 MB) and the scripts as
  assets, and never deletes one. Installed copies update from `releases/latest/download`
  (`releaseBaseUrl` in `scripts/lib/paths.js`), so older releases are only storage on GitHub.
- Where: `scripts/release-userscripts.js` (`main`, after `gh release create`).
- First step: add a `--keep N` option (default 5) that lists `userscripts-*` releases with
  `gh release list` and deletes the oldest beyond N with `gh release delete --cleanup-tag`, behind a
  dry-run that prints what would go. Test the selection logic as a pure function.
- **Done (2026-12-14, round 12)**: `selectReleasesToPrune` / `pruneOldReleases` in `release-userscripts.js`, `--prune`,
  `--keep N` (default 5), dry run unless `--apply`, never the latest release; `make prune-releases`;
  tests with a mocked `gh` in `test/release-version.test.js`.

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
- Not done in round 12: it needs the owner's decision per file.
- Update 2026-12-23: `vnedict2.json` is no longer tracked (`make fetch-dictionary` downloads it); the other three still are.

**P3: show the on-disk cost of a build.** `make verify` prints nothing about the bytes it leaves in
`zd-extension/js/` and `dist/`. First step: have `build-extension-vnedict-json` print the total size of
the payloads it keeps, so growth is visible in the log.
 **Done (2026-12-14, round 12)**: the build prints `Revision payloads kept: N (X MB); removed M older`.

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
- **Done (`06031a7`, 2026-12-08; found on 2026-12-23)**: `scripts/userscript/local-entry-diff.js` keeps the confirmed preview's
  `revision` and sends it, and both forms handle 409 `stale_nom_revision`. This item was listed as open by mistake.

**7. P2: release only the request's own in-flight entry.**
- What and why: `zooOpenGoogleSearch` (`scripts/userscript/local-requests.js`) deletes
  `zooSearchInFlight[key]` on a fixed 15 s timer. If that request settled earlier and a newer one for
  the same key started, the timer deletes the newer entry, and a third click starts a duplicate.
- Where: `local-requests.js`, `release`.
- First step: delete only when `zooSearchInFlight[key] === run`; add a fake-timer test with two
  requests for one key.
- **Done (2026-12-14, round 12)**: `release` in `local-requests.js` deletes only its own entry; fake-timer test in
  `test/popup-local-runtime.test.js`.

**P2: the `-local` Nôm form's refresh paths.** The `nomRefresh` error path does not check `isCurrent`
and shares its guard with `refreshSuggestions`, so it can drop the notes fill. `zooOpenNomModal` does
not cancel a pending `refreshDebounced`. Where: `local-nom-form.js`. First step: a harness test that
opens the modal for word A, then for word B before A's refresh answers, and expects B's notes.
**Done (2026-12-14, round 12)**: separate form and notes guards, the `nomRefresh` error path checks `isCurrent`, and
`reset` cancels `refreshDebounced` (`local-nom-form.js`); two harness tests. Confirm's request is
unchanged.

**P3: Escape closes a modal with unsaved edits.** [ASSUMPTION: not reproduced; a datalist popup may
take the key first.] Where: `local-modal.js` (`zooBindModalDismiss`). First step: a test with a dirty
field and an Escape keydown.
**Done (2026-12-14, round 12)**: the test showed the edits were lost; Escape on a form with unsaved edits now asks
before closing (`local-modal.js`). The datalist assumption is still untested in a real browser.

**P3: check `action.path` from the server.** `-local` joins a server-supplied path to the base URL
without checking that it starts with `/`. The server is trusted, so this is defensive only. First
step: reject a path that does not start with `/` in the transport.
**Done (2026-12-14, round 12)**: the transport rejects it as `invalid request path`; test added.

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
- **Done (2026-12-14, round 12)**: `createZooLocalBreaker` in `local-transport.js` (3 failures, 30 s fail-fast, one
  probe, reset on success, `health()` ok/slow/down); tests with a fake send and fake timers.
  Request paths and payloads are unchanged.

**5. P2: tell a bad answer from a timeout.**
- What and why: in `local-transport.js` `onload`, a 2xx body that is not JSON resolves as `{}` (the
  caller sees an empty result, not an error). A non-2xx body of JSON `null` throws on
  `payload.error` inside `onload`; the promise then settles only by the watchdog, as "request timed
  out", which hides the server's real status.
- Where: `local-transport.js`, `onload`.
- First step: reject 2xx non-JSON as `bad response (status)`, and read `payload && payload.error`.
  Add two transport tests.
- **Done (2026-12-14, round 12)**: `zooReadLocalResponse` in `local-transport.js`; two transport tests.

**P2: a corrupt Nôm review queue blocks flagging and export.** If the stored queue fails to parse or
validate, `read()` in `scripts/userscript/nom-review-store.js` throws. Every flag then fails (the
button says so since round 11), and the export panel only logs to the console and does not show, with
no repair path. Where: `nom-review-store.js`, `popup-nom-review.js`. First step: on a parse failure, keep the raw value under a
backup key, start an empty queue and say so once.
**Done (2026-12-14, round 12)**: `createZooNomReviewStore` backs the raw value up under
`zoopdog_nom_review_queue_corrupt_<time>`, starts empty and reports once (`popup-nom-review.js`);
tests in `test/nom-review-store.test.js`.

**P3: CDN failure for to-jyutping.** If the `@require` fails to load, the cjk-ruby Jyutping layer has no
fallback message. [ASSUMPTION: the userscript manager's behaviour on a failed `@require` was not
tested.] First step: check `typeof ToJyutping` at start and show one console warning.
**Done (2026-12-14, round 12)**: `main()` in `cjk-ruby.runtime.js` warns once when the `@require` did not load; test
in `test/cjk-ruby-userscript.test.js`. The manager's own behaviour is still untested.

**P3: storage quota.** `zooExploredCacheWrite` (`local-explored-highlight.js`) drops a failed write
silently, and the cache of explored-site matches has no visible size bound. [ASSUMPTION: growth was not
measured.] First step: cap `matches` at a fixed number of keys (oldest out) and count failed writes.
**Done (2026-12-14, round 12)**: `ZOO_EXPLORED_CACHE_MAX_KEYS` (1000) with oldest-out in `local-explored-highlight.js`;
failed writes are counted by `zooReportOnce` (`window.__zoopdogLocalStats.errors`); tests added.

## Observability

**8. P2: log what is swallowed.**
- What and why: `zooHandleSelectionChange` (`local-selection-bar.js`) catches every error to protect
  third-party pages, and logs nothing. `zooExploredCacheWrite` ignores quota errors. A broken
  selection bar or cache is therefore silent.
- Where: those two functions; the 35 empty catches counted by Z4.
- First step: a shared `zooReportOnce(tag, error)` that logs the first error per tag to the console
  with a `[Zoopdog]` prefix. Use it in these two places and count it in Z4.
- **Done (2026-12-14, round 12)**: `zooReportOnce` in the new fragment `scripts/userscript/popup-report.js`, used in both
  places and in the other catches that hid real failures. Z4 counts only empty catches, so a
  `zooReportOnce` catch leaves Z4 because it is no longer empty, not because Z4 counts it.

**P2: a health indicator for `-local`.** The reader cannot see whether the server is reachable. First
step: once item 3 exists, show its state (ok, slow, down) in the existing toast or the selection bar.
**Done (2026-12-14, round 12)**: the selection bar shows "server slow" / "server down" and a toast announces down and
recovery (`local-selection-bar.js`); harness test.

**P3: server request timings.** No `-local` request records how long it took. First step: keep the
last 20 durations and failures in memory, readable from the console (`window.__zoopdogLocalStats` or
the manager's menu) for bug reports.
**Done (2026-12-14, round 12)**: the transport keeps the last 20 requests; `window.__zoopdogLocalStats` (a getter set in
`local-server.js`) returns them with the health and error counts. [ASSUMPTION: in a manager that
sandboxes `window`, the page console may not see it.]

## Metrics and CI

**10. P2: automate Z7, Z8 and the benchmark.**
- What and why: `make quality-metrics` prints Z1-Z6 only; Z7 (open defects) and Z8 (`test-fast`
  without the sibling) are counted by hand each round. `scripts/bench-nom.js` is not run in CI
  (`.github/workflows/` has no bench step).
- Where: `scripts/quality-metrics.js`, `.github/workflows/verify.yml`.
- First step: add a CI job that runs `node scripts/test-fast.js` in a `git archive` copy with no
  `BOOK_TRANSLATOR_DIR` (Z8 as a gate), and print its failure count from `quality-metrics`.
- **Done (2026-12-14, round 12)**: `quality-metrics --z8` (`make quality-metrics Z8=1`) and a `metrics` job in
  `verify.yml` (Z8 as a gate, `bench-nom.js` informational); test in `test/quality-metrics.test.js`.
  Z7 stays manual: the plan's defect lists have no machine-readable marker.

**P2: browser smoke is informational.** `browser-smoke` in `verify.yml` is `continue-on-error: true`.
First step: record its pass rate over the next 20 runs; make it blocking once it has had no flaky
failure.
Not done in round 12: needs 20 CI runs of history.

**P2: type the rest.** Still outside `tsconfig.json`: `js/popupdict.js` (112 errors when probed),
`local-modal.js`, `local-form-helpers.js`, `local-nom-form.js`, `local-nom-order-form.js`,
`local-selection-bar.js`, `local-explored-highlight.js`, `popup-nom-review.js`,
`popupdict.runtime.js`, `cjk-ruby.runtime.js`, and the nom-ruby fragments, which need a second TS
program because they share names with the popup fragments. First step: `local-form-helpers.js`, whose
server answers are now declared in `popupdict-runtime.d.ts`.
**Done (2026-12-14, round 12)** for `local-form-helpers.js` (in `tsconfig.json`, JSDoc added, no behaviour change). The
other files listed are still open.

**P3: Z4.** 35 empty catches. First step: after item 8, replace the catches that hide real failures
with `zooReportOnce`; keep the ones that guard optional browser APIs, each with a comment.
**Done (2026-12-14, round 12)**: Z4 35 -> 30. The empty catches left guard optional APIs (storage, frames being torn
down, beacons, partial stream lines, best-effort runtime code), each with a comment.

## Completeness and security

**9. P2: pin the to-jyutping `@require`.**
- What and why: `scripts/userscript/cjk-ruby.runtime.js` loads
  `https://cdn.jsdelivr.net/npm/to-jyutping@3.1.1/dist/index.js` with no `#sha256=` integrity hash, so
  a changed CDN file runs with the userscript's grants. This has been open since round 8.
- Where: the `@require` line and `test/cjk-ruby-userscript.test.js`, which asserts the URL.
- First step: the package is not in `node_modules`, so fetch `dist/index.js` once on a machine with
  network access, compute its sha256, append `#sha256=<base64>` (Tampermonkey and Violentmonkey
  check it) and assert it in the test. [ASSUMPTION: every manager the owner uses honours the hash.]
- Not done in round 12: computing the hash needs network access.
- **Done (2026-12-23)**: the `@require` carries `#sha256=`, and the run-time fallback downloads the file, compares its SHA-256
  and only then runs it (`cjk-ruby-jyutping.js`). The three CDNs' files and the npm package have the same hash. Violentmonkey
  ignores the `@require` fragment, so there the run-time check protects only the fallback.

**P2: `#zoopdog_search` nonce.** The marker a page uses to talk to the search helper carries no
per-session secret, so a page script can forge it. This has been open since round 8. It must not
change without a matching change in book-translator. First step: write the cross-repo contract in
`docs/local-mode.md` before any code.
**Done (2026-12-23)** in both repositories: `docs/local-mode.md` (`zoopdog_nonce`, `POST /v1/web-search/claim`).

**P3: phase-4 items.** `docs/plans/performance-and-maintainability-review-2026-11.md` still has P1
step 3 (`@resource` for the dictionary), P7 and M5 open, awaiting decisions. First step: owner review
of that section.
Not done in round 12: awaiting owner review.

**P3: `og:image` over http.** The pages' `og:image` points to `http://tabidots.io`. First step: change it
to https in `meta.pug` if the host serves it, and regenerate the pages.
Not done in round 12: nothing in the repository shows `tabidots.io` serving https (every
reference is `http://`, and there is no CNAME), and this machine cannot check the host, so the URL is
unchanged.

**Done (2026-12-23)**: the image is served from this repository over https, and Fira Sans from `css/fonts/`.

## Visual (light mode only)

**Owner decision (2026-12-14): light mode only.** zoopdog has no dark mode; no dark mode is planned
(owner, 2026-12-14). Dark-page findings in `docs/2026-12-14-visual-review.md` are marked **By design:
light mode only (owner, 2026-12-14)**. No dark-mode work was made in zoopdog, so nothing was undone.
Full list, sources and commits: `docs/2026-12-14-visual-review.md` (P1 rows and "Light-mode
improvements, round 2").

**P1: every P1 of the visual review.**
**Done (2026-12-14, round 12)**: brand colour pairs reach WCAG AA with darker tokens of the same hues
(`css/colors.styl`, the frame, `zd-pron.styl`, `popupdict.css`; `7a22a74`, `065fc85`); fluid phone
layouts and a zoomable viewport (`css/style.styl`, `pronunciation.styl`, `meta.pug`; `6b2f88d`); the
home page offers the userscript and the demo instead of the dead Chrome badge (`index.pug`; `7d9d41d`);
the website frame puts English first and Hán/Nôm on one line (`zd-extension/js/zd-frame-senses.js`;
`b0e213b`); a tap looks a word up on `/popupdict.html` (`js/popupdict.js`; `996c764`); homophones show
20 with "Show all N" in the input's capitals (`zd-extension/js/zd-pron-format.js`; `0c5825c`, `73fcc6f`);
the popup's review button is styled and host rules are reset (`popupdict.css`; `065fc85`); `[hidden]`
really hides in the `-local` modals (`popupdict-local.css`; `82367f6`).

**P2: fonts, lang, buttons, focus (X4-X8).**
**Done (2026-12-14, round 12)**: no Google Fonts request from the userscripts, one Hán/Nôm font stack
(`d025c38`); `lang` attributes and real dialect toggle buttons with `aria-pressed` (`0dfdef2`);
dialog roles and names for symbol-only `-local` buttons, announced toast (`920d86f`); `:focus-visible`
rings, `prefers-reduced-motion`, touch-size `-local` buttons (`d771709`).

**P3: round-2 polish.**
**Done (2026-12-14, round 12)**: status pill, empty hints, a real "too many" text, headwords clear of
the pin (`3e8c466`); a beige halo under the tone line (`22520c5`); AA plum ruby readings of at least
10 px (`dd93a2d`); ASCII review-bar toggle and a scrolling export list (`7a1c6eb`).

**Open (light mode).** First step for each is in the review doc's round-2 tables:
- Review bar and export panel: move the dark inline styles to light classes in `popupdict.css` (M).
- `/pronguide.html` audio chips as keyboard buttons; `/popupdict.html` mascot padding, download size,
  inline Safari notice; frame duplicate senses; homophones count position and `<mark>` of differing
  syllables; popup `role`/`aria-live` and `lang` on the headword; `-local` "server down" time in the
  text; modals on phones and `aria-modal`; explored text badges; nom-ruby skips site chrome;
  pronunciation negative margin, canvas redraw on resize and the one-layer letters.
- Shared: one visual language and the spacing/type steps (S7, S8).

**Needs owner OK (UI styles round, 2026-12-16).** The owner's rule for that round: the layout may change,
the UI elements may not. These ideas from `docs/2026-12-16-ui-styles.md` add, remove or hide an element
or change behaviour, so they were not built:
- A style picker offering the four preview styles (`paper`, `crisp`, `compact`, `soft`): a new control;
  zoopdog had none then. Previews and contact sheets are outside the repository. (Since 2026-12-17 the
  website has a Look picker, `docs/look.md`; these would be more options in it, if the owner wants them.)
- `-local` modals: move the Notes row's ✕ and !? into a "…" menu (adds a menu, hides two buttons).
- `-local` modals: a dimming backdrop and `aria-modal` (the page stays usable behind the modal on purpose).
- `/homophones.html`: `<mark>` the syllables that differ from the input (new marked-up content).

**Display styles round (2026-12-17).** The picker is no longer waiting: asked "Should zoopdog get a Look
picker so its 4 display styles can be used?", the owner (cheng) answered "Add a picker" (2026-12-17). Built:
one Look menu on the website with Classic, Conversation, Ledger, Split and Deck; the demo page's popup frame
follows it (`docs/look.md`). Follow-up, needs owner OK:
- The userscript views (popup on other sites, `-local` selection bar, toast and Chữ Nôm forms, Nôm review
  bar) keep Classic. The popup userscript has no settings surface, and the website's choice lives in the
  website origin's `localStorage`, which a userscript on another site cannot read. Options: a userscript
  menu entry "Look: …" (needs a new `@grant GM_registerMenuCommand` in the popup userscript, stored with
  its existing `GM_setValue`), or mirroring the site's choice when the userscript runs on the zoopdog site
  (trusts that page's `localStorage`). Their previews exist outside the repository
  (`/mnt/project-files/visual-review/display-2026-12-17/zoopdog/`).

**Visual effects round (2026-12-17, evening).** Built behind the Look picker: Glass, Paper, Lacquer and
Press (`docs/2026-12-17-visual-effects.md`, `docs/look.md`). Needs owner OK:
- The effects looks for the userscript views (a frosted popup over busy host pages, paper Chữ Nôm forms,
  a lacquer review bar): same blocker as above, the userscripts have no Look setting.
- A "Motion: on / off" switch next to the Look menu (a new control); today motion follows the system's
  reduced-motion setting only.
- A View Transition when the look changes (wraps the picker's change handler in
  `document.startViewTransition`, a JS behaviour change).

**Responsive and polish round (2026-12-18).** Built: `docs/2026-12-18-responsive-polish.md`. Needs the
owner (a device or a decision):
- Check on the iPhone: the 喃 tab at the right edge (tap and double-tap still work; it no longer covers
  card text), the Look and dialect menus (no zoom on tap, chevron drawn), and an iPad or a phone in
  landscape (the nav above the page, not over it). The renders here cannot show sticky positioning or iOS
  select drawing.
- The pink 文A and the blue chat-bubble buttons in the 2026-12-18 screenshots are not from zoopdog (nor
  drawn by anything in this repository): most likely Safari translation extensions; only the owner can
  move or turn them off.
- The 喃 toggle could also hide while scrolling, be dragged, or be switched off per site: each is a new
  behaviour, not built.
- The phone nav stays on screen (sticky, decided in the 2026-12-14 round) and takes three rows at 390 px
  (about 110 px; four at 320 px). Letting it scroll away with the page would free that room: a layout
  decision for the owner.

**Aesthetic pass (2026-12-18).** Built: `docs/2026-12-18-aesthetic-pass.md`. Needs the owner:
- Look at Classic on the iPhone and the Mac (hover, press and focus states, shadows and the nav gradient are
  not visible in the renders here) and say what to tune.
- The site still loads Fira Sans from Google Fonts (`css/style.styl`, `zd-extension/css/zoopdog.styl`); the
  stacks now fall back to the system UI face. Dropping the import (no network font at all, as the userscripts
  already do) changes the brand face for readers without Fira Sans installed: an owner decision.
- The demo page's mascot sits flush with the right edge of the new instructions card; the 2026-12-16 round's
  test pins its position to `right`. Insetting it by 12 px is a one-line change once the owner agrees.

**Workspace, Phase 1 (2026-12-19).** Built: `docs/2026-12-19-free-layout-shell-plan.md` (user guide at its
end). Needs the owner (a device or a decision):
- Use it on the iPhone and the Mac: the bottom bar and its popovers, the dialect chips (native pickers), the
  tile glide and focus rings, Safari in general (untested here); the renders cannot show grid, fixed bars,
  hover, focus or motion.
- Keep the last typed text across visits (`localStorage`, with a Clear item)? Not answered, so not kept.
- Phase 2: built on 2026-12-19 (owner: "always make decisions for me"); see the next block.
- Later, make the Workspace the default with `index.html?classic` as the way back (Phase 4): yes / later /
  never?
- **Done (2026-12-20, tone staff)**: the tone contours read their colours from CSS variables
  (`zd-pron-drawtones.js`, `docs/2026-12-20-style-ideas-research.md`); the Workspace draws a deep plum on white.

**Workspace, Phase 2 (2026-12-19).** Built: Dictionary tile, pointer lookup, IPA, Guide, Reading preset
(`docs/2026-12-19-free-layout-shell-plan.md`, "Decided during build (Phase 2)"). Needs a device or the owner:
- Point at and tap words on the Mac and the iPhone: the docked card, the floating card when the Dictionary
  tile is collapsed or scrolled away, Shift to pin, the highlight after a tile scrolls; Safari untested here.
- **Done (2026-12-19, Phase 3)**: the popup frame's headword broke one letter per line (reproduced with the
  renderer; `frame.js` left the body at 0 px). Fixed in `frame.js` (`ec44090`, `test/frame-width.test.js`); a
  look at Classic's popup on the Mac and the iPhone is still worth it (the popup's width now follows the
  content as measured, the headword wraps within it).
- **Done (2026-12-19, Phase 3)**: keyboard lookup (Ctrl+Enter / ⌘+Enter in a Text tile, its Look up button,
  Find → "Look up the word at the caret").
- **Done (2026-12-19, Phase 3)**: tabs in a tile, pointer drag, the Find palette, named layouts, Text A / Text B
  (`docs/2026-12-19-free-layout-shell-plan.md`, "Decided during build (Phase 3)").

**Workspace, Phase 3 (2026-12-19).** Needs a device or the owner:
- Drag a tile by its grip with a mouse on the Mac and a finger on the iPhone (Arrange mode): the follow, the
  others' glide, the scroll near the edges, Escape; `make browser-smoke` was not run here (not allowed in this
  round), and jsdom has no layout, so drag is tested with a stand-in grid only.
- Ctrl+K / ⌘K: a browser or an extension may keep the key (Firefox's search bar, some password managers); the
  Find button always works. Check on the Mac's Safari and Chrome.
- The tabs in a narrow tile on the iPhone (they scroll sideways in their track), the five-button bottom bar, the
  name form in the Layout menu with the iPhone keyboard up.
- Keep the two texts across visits (`localStorage`)? Still not kept, as for Phase 1's one text.
- Phase 4 (Workspace as the default with `index.html?classic`, shared dictionary glue, tone colours from CSS):
  yes / later / never?

**Tone staff and Tone atlas (2026-12-20).** Built: `docs/2026-12-20-style-ideas-research.md` (section 4 and
"Changed during build"). Needs a device or the owner:
- Look at the staff on the iPhone and the Mac, on the Pronunciation page, the notation guide, the popup frame and
  the Workspace: the renders replay the drawing into SVG, so a real canvas at the screen's pixel ratio (0.5 px
  hairlines) is unchecked. If the staff reads as too busy or too faint, the switch is `$tone-staff` in
  `css/design.styl` (`none` turns it off) and its colour `$tone-staff-color`.
- The looks inherit Classic's staff and its beige halo (as they inherited the contour before); on the white
  surfaces of some looks the halo shows as a faint beige band. A per-look halo is a one-line token per look, if
  wanted.
- Whether Charis SIL joins the tone letters into one contour glyph in Safari and Chrome (the Tones tile shows
  them under each contour; the render did join them). If it does, idea D3 (joined tone letters on the IPA line)
  is unblocked.

**Style ideas, batch 1 (2026-12-20).** Built: Specimen (with tone hues), Exhibit, Đông Hồ, fluid type, phoneme cues,
interlinear ruby (`docs/2026-12-20-style-ideas-research.md`, status table and "Changed during build (batch 1)").
Needs a device or the owner:
- Specimen on the iPhone and the Mac: does the browser apply Charis SIL's `cv75` (a tone mark beside the circumflex
  in ấ ầ ẩ ẫ ậ, ế ề ể ễ ệ, ố ồ ổ ỗ ộ)? The font has the feature; the renderer cannot show browser shaping.
- The tone bars (Specimen) sit between the contour's lowest staff lines; on a real canvas they may read as
  crowded. If so, the bar can move further down (`bottom` in `css/look-specimen.styl`).
- The phoneme cue lines at the screen's pixel ratio (a 4 px double border is 1 px / 2 px / 1 px at 1x): visible
  enough, or too much? `$phoneme-cues = none` in `css/design.styl` turns them off.
- Interlinear ruby on real host pages (a dark page, a picture behind text): the white halo is meant to vanish on
  white and help elsewhere; `ruby-align: space-around` needs Chrome 128+ / Safari 18.2+ (older ones centre, as
  before).
- Fluid type on a mid-size tablet (768-1024 px): the headings now sit between the phone and desktop sizes.

**Style ideas, batch 2 (2026-12-20).** Built: North to south, Calm reading, Chunky, the look morph, dialect columns
that switch as one, guide progress; the joined tone letters were already true and are now tested
(`docs/2026-12-20-style-ideas-research.md`, status table and "Changed during build (batch 2)"). Needs a device or
the owner:
- The look morph in Chrome / Edge 111+ and Safari 18+: a short cross-fade when a look is picked, none with
  Reduce Motion on. Too slow or distracting? Removing the `zdMorphLook` call in the picker's change handler
  (`zd-extension/js/zd-look.js`) puts back the instant switch.
- Guide progress needs scroll timelines (Chrome 115+, Safari 26+; Firefox only behind a flag): check the line on
  the notation guide's nav fills as the page scrolls, on desktop (fixed nav) and a phone (sticky nav).
- Dialect columns that switch as one: on an iPad in portrait (768-834 px) the three dialects now stack instead of
  two plus one. If two columns were preferred there, `$dialect-switcher = none` in `css/design.styl` puts back the
  2 + 1 wrap.
- Joined tone letters in a real browser: the font joins them (checked in its tables, and the WeasyPrint render
  joined them); does Safari on the iPhone show ˧˩˦ on the homophones IPA line as one contour?
- Calm reading on Windows and the Mac uses Verdana (the render had DejaVu Sans): is the yellow focus clear on
  the blue chosen switches, and are the 66-character lines comfortable at 18 px?
- Chunky's press on a touch screen: the 4 px drop shows only while the finger is down (`:active`); is it felt,
  and does `ui-rounded` (Apple) or Fira Sans read well?

**More styles (2026-12-23).** Built: four looks (Bento, Air mail, Gạch bông, Highlighter), four popup styles
(Hanging, Chips, Sense line, Receipt) and the Workspace's Tile style menu (Window, Sticky wall, Cork board,
Folder) (`docs/2026-12-20-style-ideas-research.md`, "2026-12-23 round"). Needs a device or the owner:
- None of the twelve was seen in a real browser (no browser here; `make browser-smoke` and `make stay-webkit` were
  not run). Look at each on the Mac and the iPhone (Safari): Bento's tile rows on a 768-1024 px window, Air mail's
  stripes and Gạch bông's pattern at small sizes (both are gradients, so they may shimmer on some screens), the
  Highlighter's slanted band on wrapped headings, and the Workspace styles with Arrange mode and a pointer drag.
- The popup styles in the userscripts on the iPhone (Stay): they are plain CSS inlined by the existing builds, so
  nothing about Stay changed, but a fresh `make rebuild-userscripts` and a release are needed before an installed
  userscript shows them (`make release-userscripts` is the owner's; cjk-ruby was not touched).
- Chunky's per-dialect tints (2026-12-20) are painted over by `css/look-site.css`'s shared heading colour in a real
  browser (same specificity, later sheet); the four new looks avoid it with a stronger scope. Lift Chunky's (and
  the other 2026-12-20 looks') scope the same way? A small change, left for the owner to confirm since it changes
  how those looks render today.
- Keep all twelve, or trim the menus? Each is one registry line (`zd-extension/js/zd-looks.js`, or
  `ZD_WS_TILE_STYLES` in `js/workspace/ws-skin.js`); a stored id that is no longer listed falls back to the default.
