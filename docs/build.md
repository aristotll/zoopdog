# Build and Verification

Use Node 24 (see `.nvmrc`) and run `npm ci`. The lockfile pins esbuild, Pug, Stylus, TypeScript, `@types/node`, ESLint and `globals`; all
are development dependencies, and the shipped website has no runtime npm dependency.

## Quickstart

```sh
npm ci
make verify
make rebuild-extension-vnedict-json
python3 -m http.server 8000
```

Open `http://localhost:8000/popupdict.html`. Installing dependencies requires npm registry
access; the build and verification need no credentials or network after installation. Optional
local-mode reader integration requires a separately running `book-translator` service; see
[local mode](local-mode.md). Publishing a release requires authenticated GitHub access.

## Verification

```sh
make verify
```

`make verify` copies current inputs to a temporary directory unique to the run, builds its
userscripts and dictionary there, runs every suite under `test/`, minifies the userscripts and
checks generated page/style drift in that same temporary directory. It also syntax-checks
first-party JavaScript under `scripts/`, `js/`, and `zd-extension/js/` (third-party `lib/`
files are excluded) and type-checks the modules listed in `tsconfig.json` from their JSDoc
(`make check-types`) and lints for bugs (`make lint`). It never retries a failed
test or writes generated artifacts to the checkout. The
direct command below is useful during development, but may use or refresh shared artifacts:

```sh
node --test test/*.test.js
```

`make quality-metrics` (`scripts/quality-metrics.js`, `VERBOSE=1` to list each item) prints the
code-quality counts Z1-Z6 of the quality-pass plan
([2026-12-12-quality-pass-plan.md](2026-12-12-quality-pass-plan.md)); pass it the root of an
exported older revision to measure that one. `make quality-metrics Z8=1` (`--z8`) adds Z8: it runs
`scripts/test-fast.js` (two test files at a time) in a `git archive HEAD` copy, so only committed
files count (plus the fetched dictionary `vnedict2.json`, copied by name because it is ignored on
purpose), with `node_modules` linked in and `BOOK_TRANSLATOR_DIR` unset, prints the failure
count, and exits 1 when that run failed. It takes about a minute. CI runs it in the `metrics` job of
`.github/workflows/verify.yml`, with an informational `scripts/bench-nom.js` step after it. Z7 (known
defects open) stays a hand count: the plan's defect lists are prose with no marker to count.

**Two checks of `make verify` stop drift.** `make format-check` runs the pinned Prettier (`npm run format` rewrites the
files). `make quality-ratchet-check` compares Z1-Z6 with the ceilings in `quality-ratchet.json`: a rise fails, and
`make quality-ratchet` records a fall. A ceiling is never raised to make a check pass; change the code instead.

## Fast tests and browser smoke

```sh
make test-fast      # about 15 s instead of ~40 s, in place
make browser-smoke  # real Chromium, needs Playwright (FIXTURES=1 for offline cases)
make check-ruby-browsers  # both ruby scripts against page changes, in WebKit and Chromium
```

`make check-ruby-browsers` (`scripts/check-ruby-browsers.js`) loads pages that do to annotated text what real pages do: remove, move,
empty, rewrite or stream it, put it in a shadow root, flatten `<ruby>` as Reddit's CSS does, and hold 6,000 words. The cases are in
`scripts/ruby-browser/cases.js`; `test/ruby-page-changes.test.js` runs the ones that need no layout in jsdom as part of `make verify`.
WebKit is the Mac's own, through a small Swift program compiled once into `~/Library/Caches/zoopdog` (needs `swiftc`, downloads nothing).
Chromium runs when Playwright is found, for example with `NODE_PATH=../book-translator/node_modules`. `ARGS='--root <checkout>'` checks
another checkout. It is a Mac web view, not Safari with a userscript manager; for Stay's content world there is `make stay-webkit`.

`make test-fast` (`scripts/test-fast.js`) runs, directly in the checkout, every `test/*.test.js` that
needs no built artifact: no temporary copy, no rebuild, nothing written to `zd-extension/db_src/`.
A file is left out when it uses the `ensure-built` / `real-build-copy` helpers or names a built
userscript or the built runtime dictionary from `scripts/lib/paths.js`; the skipped files are
listed when it finishes. It is a development shortcut and does not replace `make verify`, which
still builds from a clean snapshot and also minifies and checks the generated pages. It was
checked against a checkout with no build output at all (a copy of the tracked files). Like `make verify`, it
uses a temporary book-translator loanword fixture when `BOOK_TRANSLATOR_DIR` is unset, so it passes
without a sibling `../book-translator` checkout.

`make browser-smoke` (`scripts/browser-smoke.js`) serves the website on a local port and exercises
the built userscripts in real Chromium via Playwright. The full test builds the gitignored runtime
dictionary and checks page load, hover, and ruby annotation. `make browser-smoke REQUIRE=1 FIXTURES=1`
runs only the offline gate: the built Local popup receives synthetic lookup replies, and two tabs
share real IndexedDB while a synthetic dictionary is published or a metadata request fails. They
verify the winning revision and that lookup works without clicking Retry. No real reader server,
user dictionary data, or third-party web assets are needed by these fixtures. The GitHub Actions
`browser-smoke` job requires the offline checks; its full-site step is informational.
Playwright is supplied by the environment or CI; use `REQUIRE=1` to fail when it is absent.
An installed Chromium may be selected via `ZOOPDOG_CHROMIUM_PATH` for local testing.

`make browser-perf` (`scripts/browser-perf.js`) measures the built userscripts in the same real
Chromium: script evaluation time, the longest long task, total main-thread task time and JS heap
after a forced GC for the popup userscript on a plain page and on a page with five same-origin
iframes (at load, on a first hover, and on a first hover after the pointer idled so the idle
pre-warm could run), and, for nom-ruby, the longest long task, the longest main-thread gap and the
time until the annotation stops changing on a generated 3,000-paragraph Vietnamese page. The header
of the script says exactly how each number is taken. It prints a table (median and range over
`--runs`, default 3) or `--json`, resolves Playwright like `browser-smoke` ("skipped" without it),
builds a missing root userscript with the real builder, serves its pages from memory and writes
nothing into the repository. Pass other builds as arguments to compare two commits:

```sh
git worktree add --detach /tmp/before <commit>
ln -s "$PWD/node_modules" /tmp/before/node_modules
(cd /tmp/before && node scripts/build-popupdict-userscript.js && node scripts/build-nom-userscript.js)
make browser-perf ARGS='/tmp/before/zoopdog-popupdict.user.js /tmp/before/zoopdog-nom-ruby.user.js --json'
rm /tmp/before/node_modules && git worktree remove --force /tmp/before
```

Timings depend on the machine and Chromium build; compare numbers taken on one machine in one
session. It is not part of `make verify`. The results of the phase 1 and 2 changes are recorded in
[the performance plan](plans/performance-and-maintainability-review-2026-11.md) (section 9).

`node scripts/bench-nom.js --json` prints the benchmark numbers as one JSON object.

## Linting

```sh
make lint
```

ESLint (`eslint.config.js`) runs only bug-catching rules from `scripts/lib/lint-config.js`
(`no-undef`, `no-redeclare`, `no-dupe-keys`, `no-unreachable`, `no-fallthrough`, ... and
`no-unused-vars`, all errors); formatting is Prettier's (`make format-check`). It covers `scripts/`, `test/` and
the standalone browser files in `js/` and `zd-extension/js/`. Those classic scripts share one global
scope, so each file's cross-file globals (`zdPopupProtocol`, `getWordAndContext`, ...) are declared
explicitly in `eslint.config.js`; add a name there when a file starts using another file's global.

The userscript runtimes in `scripts/userscript/` are fragments of one IIFE, so they are not linted
one by one. `scripts/lint-userscripts.js` renders every built userscript (public and `-local`) in
memory with a tiny stub dictionary and lints each as a whole program with browser and
Greasemonkey globals, which checks the shared IIFE scope for undeclared names and duplicate
declarations. It writes nothing and needs no prior build.

## Compiling sources

Root pages are authored in `*.pug` and committed as matching `*.html`; root styles are
authored in `css/*.styl` and committed as matching `css/*.css`. `zd-extension/` pages and
styles (the sandboxed popup frame the website embeds) follow the same pattern.

Build all pages and styles using the repository-pinned compilers:

```sh
make build-pages build-styles
```

Check committed outputs without modifying them:

```sh
make check-generated
```

The frame page retains its pretty output; the other pages are compact. The templates use the `.pug`
extension (they were `.jade`, which Pug deprecated and warned about on every include); the generated
`.html` is byte-identical across that rename. Always edit sources before generated files.

For browser checks, `make browser-smoke REQUIRE=1 FIXTURES=1` uses synthetic loopback fixtures;
`make browser-smoke REQUIRE=1` also builds the website with the pinned dictionary and stubs requests off the
loopback origin. Both keep first-party errors and JavaScript exceptions visible. Run
`make browser-smoke REQUIRE=1 EXTERNAL=1` separately to diagnose external font/audio availability by URL.
The external check is informational in CI and does not gate first-party functionality.

## Rebuilding the userscripts

```sh
make rebuild-userscripts
```

See [dictionary-data.md](dictionary-data.md) for what each userscript embeds and when a
rebuild is required. The builders also stamp `@version`.

The github-hosted `zoopdog-*.user.js` are gitignored build output, not committed. Publishing:

```sh
npm ci                      # install pinned build dependencies
make release-userscripts    # rebuild, verify and upload a draft before publishing (DRY_RUN=1 to preview)
```

**Pending changes are committed for you.** A real publish first commits everything in the working tree (untracked files
included, ignored ones not) on the current branch with the message `newrelease` (`scripts/release-commit.js`), then pushes
it. A dry run commits nothing. A file that changes while the release is building still stops it.

**Optional coupled release.** The normal userscript release does not publish sibling datasets.
`make release-userscripts PUBLISH_LOCAL_REPOS=1` also runs `make data-publish` in the sibling
`../book-translator` checkout after the userscript release. Its gitignored learned/name CSVs,
listed in `bulk-data.toml`, go to its private bulk-data release. `ZOOPDOG_LOCAL_REPOS=<dir>[:<dir>]`
selects other sibling paths; missing checkouts are skipped. `DRY_RUN=1` previews both steps
when both were requested. If the sibling step fails after public promotion, fix that error
then run `make release-local-repos` to retry **only** bulk publication; don't rerun the public
release. See book-translator `docs/instructions/bulk-data.md`.

`make minify-userscripts` writes the esbuild-minified copies to `dist/` (metadata block kept
verbatim; the `-local` builds are not minified). `release-userscripts` needs the GitHub CLI
(`gh`) and uploads them as assets of a new release; `@updateURL`/`@downloadURL` point at
`releases/latest/download/<name>`, so a new release is what makes installed copies auto-update. A real publish first fetches `origin` and, when the
commit it tags is on no remote branch, pushes the current branch (GitHub answers `HTTP 422 Could not verify object` for a
local-only commit); a detached HEAD that is not on the remote is refused.
Development builds still use the previous local file for their stamp. Release preflight instead
reads userscript versions from one latest GitHub Release, stamps the minified release
assets with a version newer than all of them, and checks that the latest tag has not changed before
publishing. This requires an authenticated `gh` and access to the previous release even for a
dry run. `RELEASE_VERSION=2026.10.28.2 make release-userscripts` selects an explicit newer
numeric version; otherwise a date-based version is chosen automatically. A missing or
unreadable prior release is an error, not permission to guess. A dry run builds and stamps
gitignored output but does not publish it. Before the build, the release target captures input
hashes; preflight fails if inputs changed during the build. Its manifest records the commit,
Node/compiler versions, input and output hashes, release versions, and whether optional
chunom/font inputs were present. It is checked again before publishing and included as an asset.
Publishing requires a clean checkout and GitHub Contents write access. All publishers must use this
script and the same GitHub origin. Before reading the latest release or choosing a version, the
script claims the repo-wide `refs/tags/zoopdog-userscripts-publish-lock`. It holds that lock through
version reservation, draft upload, promotion, and verification of the new latest release. A second
publisher stops without reading or changing releases, even for a different version. Dry runs never
claim a lock. Protect release tags from outside edits, allow the publishing identity to create and
delete the lock ref, and do not publish from an older script or directly through GitHub while using
this workflow.

The script also claims a separate, canonical `userscripts-v<version>` tag on the manifest commit.
It never reuses, moves, or removes a version tag; it uploads verified staging copies, not files
another build can overwrite. Before creating the draft and before promoting it, the script verifies
that the version tag still points to the manifest commit and the previous latest release has not
changed.

### Recover an interrupted publish

An ambiguous lock-acquisition reply stops before publication; it can leave its lock behind.
An ordinary read-only preflight error releases the lock, but an interruption at any stage can
leave it behind. After a version claim is attempted, an error can leave a version tag, draft, or
published release. There is no automatic takeover or time-to-live. The lock points to an annotated marker with a unique ID, the
source commit, and the acquisition time. These are for inspection, not authorization to bypass the
lock. A failed deletion response is never retried, because another publisher may already own it.

1. Pause **all** publishers for this repository and confirm the original command and its `gh`
   subprocesses have exited. A disconnected request may still finish on GitHub; if it is
   unclear whether upload or promotion is still in flight, do not remove the lock.
2. Inspect the lock and record its **marker** SHA (not the source commit SHA). Inspect the marker
   and check recent drafts and the latest published release to see whether promotion happened.

   ```sh
   repo=OWNER/REPO
   gh api --hostname github.com "repos/$repo/git/ref/tags/zoopdog-userscripts-publish-lock"
   gh api --hostname github.com "repos/$repo/git/tags/MARKER_SHA"
   gh release list --repo "github.com/$repo"
   gh release view --repo "github.com/$repo" --json tagName,isDraft
   ```

3. Only when all publishers are quiescent, recheck the marker and, if it still matches the stale
   lock you inspected, remove **only** that lock ref. GitHub's delete endpoint is not conditional on
   the SHA, so do not allow another publisher to run between the check and deletion. If deletion's
   outcome is unclear, inspect again; never blindly repeat it. A missing lock needs no cleanup.

   ```sh
   expected=MARKER_SHA
   lock="repos/$repo/git/ref/tags/zoopdog-userscripts-publish-lock"
   actual=$(gh api --hostname github.com "$lock" --jq '.object.sha') &&
     [ "$actual" = "$expected" ] &&
     gh api --hostname github.com --method DELETE "repos/$repo/git/refs/tags/zoopdog-userscripts-publish-lock"
   ```

4. If the release already succeeded, do not rerun it. If a version is reserved but publication
   did not finish, preserve the tag and draft, inspect them separately, and choose a higher
   `RELEASE_VERSION` for a new publication instead of reusing the interrupted version.

Each publish leaves a release behind, and installed copies only read the latest, so older
`userscripts-*` releases are only storage (about 10 MB of dictionary each). After publishing,
`release-userscripts.js` prints the releases beyond the newest five that could go (both tag forms,
`userscripts-<timestamp>` and `userscripts-v<version>`, ordered by publication date); `make prune-releases [KEEP=N]` prints the same list at any time, and `APPLY=1` deletes
them with their tags (`gh release delete --cleanup-tag`). Without `APPLY=1` nothing is deleted.
The release GitHub marks latest, drafts, releases with other tags and the release that
`make fetch-dictionary` is pinned to (`DICTIONARY_SOURCE.tag`) are never chosen.

Each builder writes two gitignored files: the release `zoopdog-*.user.js` (updates from GitHub, as
above) and a `zoopdog-*-local.user.js` that updates from its own `file://` path on
this machine instead — for `zoopdog-popupdict-local.user.js` that also means it is the only
build carrying the local Chữ Nôm add/edit ability (see
[local-mode.md](local-mode.md)). See `.gitignore` for the `-local` filenames.

### Embedded data format and load cost

The builders embed `NOM_MAP`, `CASE_SENSITIVE_NOM_MAP` and `ZOO_DICTIONARY` as JSON text in string
variables (`NOM_MAP_JSON`, `CASE_SENSITIVE_NOM_MAP_JSON`, `ZOO_DICTIONARY_JSON`; `jsonStringLiteral`
in `scripts/lib/userscript.js`), and the runtime parses them on first use: the dictionary on the
first lookup, the Nom maps (and the matcher built from them) on the first text node that holds a
word character. V8 parses JSON text about twice as fast as the same data written as an object
literal (≈140 ms vs ≈275 ms for the popup dictionary), and a page that never needs the data never
pays for it. To keep that parse out of the user's first hover, the popup queues one idle parse
(`requestIdleCallback`, 2 s timeout; a 200 ms `setTimeout` without it) on the first pointer activity in
a started frame (`zooSchedulePrewarm`); a lookup that comes first parses as before and the pre-warm is
then a no-op, and frames that see no pointer, or are too small to start, still never parse. The runtime templates keep their `{"__ZOOPDOG_*__": true}` placeholders, so a test
can still render one with a JSON string literal. `scripts/lib/userscript.js`'s `extractAssignedJson`
reads the maps back (pass the name without `_JSON`) and understands both forms — never grep the
generated file for a raw `"term":"value"` pair, the quotes are escaped.

`node scripts/bench-nom.js` prints the load and scan timings for the built userscripts (map
evaluation, matcher build, scan speed). It is not part of `make verify` because timings depend on
the machine; run it before and after a performance change. `test/nom-match-equivalence.test.js`
keeps the matcher honest by running it against a frozen copy of the previous character-trie
engine (`test/support/reference-nom-match.js`) — leave that copy alone.

## Known site compatibility limitations

- **Trusted Types CSP.** Sites that enforce a Trusted Types Content Security Policy
  (YouTube among them) throw an uncaught `TypeError: ... requires 'TrustedHTML' assignment` on a
  plain `element.innerHTML = string` assignment. That exception used to abort
  `mainListener` in `popupdict.runtime.js` before `popup.show()` ran, so the popup looked
  "impossible to show" on those sites even though word/context detection worked fine. Fixed via
  the `zooSetHTML()` helper (feature-detects `window.trustedTypes` and wraps the string through a
  policy), applied everywhere both `popupdict.runtime.js` and `popupdict-local.runtime.js` used
  to assign `innerHTML` directly. When the site forbids creation of the
  `zoopdog-userscript` policy, the helper builds the escaped internal templates using DOM
  methods and a restricted tag and attribute set. A local browser smoke test covered both
  an allowed policy and `trusted-types 'none'`; userscript-manager behavior under these
  policies has not yet been verified.
- **Rare Chữ Nôm characters can be missing on some sites (reduced 2026-12-24).** The release build used to load its font from GitHub
  Releases, which sends no CORS header, so no site ever got it; the `-local` build embedded all of it (14.5 MB in every page and frame).
  Both now use `scripts/userscript/nom-ruby-font.js`: first Nom Na Tong when it is **installed** on the device (`local()`, which a page's
  `font-src` cannot block), then pieces of HanaMin from jsDelivr, each fetched only when the page shows one of its characters. Common
  characters come from the system's fonts. What is left: on a site whose CSP restricts `font-src` (YouTube), a device without the font
  installed still shows nothing, or a box, for the rare characters. To install it on a Mac, open
  `zd-extension/db_src/fonts/NomNaTong-Regular.otf` (gitignored, placed by hand). While that file exists but is not installed, the `-local`
  build embeds it as before (`nomFontSrcFor()` in `scripts/build-nom-userscript.js`).

- **A foreign overlay can block hover word-detection entirely (fixed).** A video-caption
  translation widget (Eudict/欧路翻译, Immersive Translate, Dualsub) injects its own overlay
  element over the player. When it has no text of its own and sits far enough from the real
  caption text in the DOM (a sibling subtree under a shared ancestor more than
  `ZD_TEXT_SEARCH_MAX_LEVELS` away, not a close wrapper), `elementFromPoint`/`caretRangeFromPoint`
  name the empty overlay and climbing its ancestors never reaches the real text, so
  `getWordAndContext` reported no word at all under the pointer. Fixed in `zd-words.js` by
  falling back to a `document.body`-wide search (a guaranteed shared ancestor) once the ancestor
  climb is exhausted; `zdTextNodeAtPoint`'s own bounding-box pruning keeps this bounded to what is
  actually painted at that pixel rather than walking the whole page.

The website stores the pinned popup position in `localStorage`, scoped to its origin; a legacy
host can inject a position-storage adapter. If storage is unavailable, pinning still works for
the current page without persistence.

## Rebuilding the browser runtime dictionary

```sh
make rebuild-extension-vnedict-json
```

This writes the legacy `zd-extension/js/vnedict.json`, the revision sidecar
`zd-extension/js/vnedict.meta.json`, and a `vnedict.<sha256>.json` immutable payload. All are
gitignored build output. The builder writes the immutable payload before switching the sidecar;
the website loads the payload named by the sidecar and compares its digest before installing it
when Web Crypto is available. Without Web Crypto, a revision-named payload is checked for
shape and count; a mutable legacy payload is not installed because its revision cannot be
verified. Existing usable data remains available as stale in that case.
Old metadata without a payload name and older website clients continue using `vnedict.json`,
whose update is not atomic with the metadata switch. A current client that detects a mismatch
with old metadata checks once for a newer pointer and retries if it changed; old clients do not
have that recovery. `make release-userscripts` includes all
three current files. Deploy the immutable payload alongside the sidecar and retain previously
deployed revision files: an in-flight reader may still hold the prior sidecar. Do not delete old
payloads while clients or caches may reference them. A release asset set alone contains the
current generation; a static hosting deployment must preserve older revision files itself.
The local build itself keeps two generations in `zd-extension/js/`: after switching the sidecar it
deletes every other `vnedict.<sha256>.json` except the new payload and the one the previous sidecar
named, and prints how many payloads it kept and their total size. `publish-runtime-dictionary.js`
does not prune.

For a static server whose document tree is locally writable, build the runtime dictionary,
then publish to its existing `zd-extension/js` directory with:

```sh
node scripts/publish-runtime-dictionary.js /path/to/site/zd-extension/js
```

The command validates both the new source generation and any existing target pointer,
writes the new immutable payload first and the metadata last, and retains older immutable
payloads. It updates the legacy mutable file as well; old clients may still observe a
temporary mismatch during that update. This is a local filesystem operation, not a remote
upload, and hosts that replace their entire deployment tree must preserve old payloads by
another mechanism.

## Rebuilding the legacy base dictionary

```sh
make rebuild-extension-dict
```

Regenerates `zd-extension/db_src/vnedict.json` from `zd-extension/db_src/vnedict.txt`. This is
a committed, diffable intermediate, not a runtime artifact -- see
[docs/dictionary-data.md](dictionary-data.md) for how it relates to the runtime dictionary above.

## Manual verification

Website changes:

- Open the affected root HTML file directly in a browser.
- Check hover popup behaviour on `popupdict.html`.
- Check pronunciation and homophone output on `pronunciation.html`, `homophones.html`, and
  `pronguide.html` when relevant.

Userscript changes:

- Install the rebuilt userscript and verify word detection and popup lookup on a normal page.

## CJK Ruby userscript (Jyutping + katakana)

`scripts/userscript/cjk-ruby.runtime.js` is the source, with the `cjk-ruby-*.js` fragments it inlines
(`docs/runtime-boundaries.md`); `make rebuild-cjk-ruby-userscript` writes
`zoopdog-cjk-ruby.user.js` (release, minified into `dist/`) and the gitignored
`zoopdog-cjk-ruby-local.user.js` (`… (Local)`, `file://` update URL). It replaces the separate Inject
Jyutping and Katakana Terminator scripts, which fought over the same text: one DOM pass, one `<ruby>`
per word. Han words get Jyutping (to-jyutping 3.1.1, pinned by SHA-256: `#sha256=` on the `@require`, and a copy
the script has to download itself is hashed with `crypto.subtle` before it runs; a mismatch, or a plain-http page
where `crypto.subtle` does not exist, means no Jyutping, with the reason in the console); on Japanese text (`lang="ja"` or a text node with kana)
a kanji word also gets a katakana reading above it (Google Translate's public key-less `rm`
transliteration, converted from romaji) with the Jyutping under it (nested ruby); katakana words get
their English original. Text inside any other `<ruby>`/`<rt>` (e.g. zoopdog-nom-ruby's Nom reading) is
never touched, and an `data-last-hover`/`data-last-error` beacon on the popup helps diagnose hover problems.

## Non-local Nôm review selection controls

The published popup userscript shows a review toolbar for short text selections (up to
60 characters / 8 words). The × button closes it and clears the native selection; Escape
also closes it. The − / ＋ control switches between a wrapped label and a compact label.
Controls have touch-sized targets and stay inside the visual viewport. Scrolling or resizing
hides the toolbar; selecting text again shows it. Clicking or tapping elsewhere dismisses
an existing toolbar without reading an unbounded page selection.

Selection checks bound both element and text-node traversal before materializing selected
text. Context capture is bounded too. A storage failure leaves the save button available to
retry instead of displaying a successful save. These controls do not change local-mode
reader endpoints or its separate entry/order forms.
# Isolated verification inputs

`make verify` supplies a small Japanese loanword fixture to its isolated test snapshot. Set `BOOK_TRANSLATOR_DIR` to a book-translator checkout to verify against its actual loanword data. Release builds continue to read that checkout's data.

`popup_local_dictionary.json` lies in an input folder but is written by the build, so it is not an input (`GENERATED_INPUTS` in `scripts/lib/release-manifest.js`): a copy left by an earlier build cannot stop a release. A refusal names the files that did change.

Release input manifests include the byte hash of that checkout's Japanese loanword CSV. A change to the CSV during a release build requires a fresh build.
