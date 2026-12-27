# AGENTS.md

## Communication

- Always reply to the user in Vietnamese (`vi`) by default.
- Use another language only when the user explicitly asks for it.
- Keep implementation notes, final summaries, and status updates in Vietnamese unless
  instructed otherwise.

## Project Overview

Zoopdog is a static website for a Vietnamese-English popup dictionary and Vietnamese
pronunciation tools, along with two standalone userscripts generated from the same data. There
is no browser extension: `zd-extension/` is a legacy directory name that now just holds the
shared dictionary source data (`db_src/`) and the shared browser runtime (`js/`) the website
and userscripts are built from.

The repository intentionally tracks generated assets: `*.pug` compiles to a committed
`*.html` and `css/*.styl` compiles to a committed `css/*.css`. The github-hosted userscripts
(`zoopdog-*.user.js`) are built from `zd-extension/db_src/` and `scripts/userscript/` but are
**not committed**: they are gitignored, minified into `dist/` by esbuild, and published as
GitHub Release assets (`make release-userscripts`; `PUBLISH_LOCAL_REPOS=1` explicitly opts into
book-translator's separate `make data-publish`; see `docs/build.md`). Edit the source, then rebuild.

`package.json` pins build-time dependencies esbuild, Pug, Stylus, TypeScript and ESLint (run `npm ci` once);
there are no runtime dependencies, and the shipped browser code is still plain JavaScript.
Verify with:

```sh
make fetch-dictionary  # restores the pinned base dictionary when absent
make verify
```

## Where Things Live

| Path | What it holds |
| --- | --- |
| `*.pug`, `*.html` | Website pages; `includes.pug` and `meta.pug` are shared markup |
| `css/` | Website styles, `*.styl` compiled to `*.css` |
| `js/` | Website behaviour |
| `zd-extension/` | Legacy name; shared dictionary data (`db_src/`) and shared browser runtime/styles used by the website and userscripts |
| `zd-extension/js/zd-words.js` | Shared Vietnamese word primitives — one definition, used by the website and the popup userscript |
| `zd-extension/js/zd-nom-match.js` | Shared Chu Nom matching engine — one definition, inlined into the nom-ruby userscript and required by `scripts/nom-inspect.js`/tests |
| `zd-extension/db_src/` | Dictionary sources, including the hand-maintained `user_nom_entries/` CSV shards and chunom.org's generated, gitignored `chunom_standard.json` (`docs/chunom-standard.md`) |
| `scripts/lib/` | Shared primitives for scripts; defined once, imported never redefined |
| `scripts/userscript/` | The browser runtime and CSS embedded in the generated userscripts |
| `scripts/check-openspec-lifecycle.js` | OpenSpec lifecycle check; `make check-openspec` |
| `openspec/changes/` | Active change proposals; `openspec/changes/archive/` holds finished ones |
| `openspec/specs/` | Canonical capability specs, written by promoting a change's spec deltas |
| `test/` | `node:test` suites, including structural contracts |
| `Makefile` | Every maintenance entry point |
| `docs/` | Build, dictionary-data, and historical notes |

## Editing Rules

- Edit source before generated output: `.pug` before `.html`, `.styl` before `.css`, and
  `scripts/userscript/` before the generated `*.user.js`.
- If a generated file is affected, update and commit it too.
- Preserve the existing lightweight style: plain JavaScript, no bundler, no transpilation, no
  framework.
- Keep third-party minified libraries in `js/lib/` and `zd-extension/js/lib/` intact unless
  explicitly upgrading them.
- Avoid broad rewrites. This is old, browser-facing code with checked-in generated outputs, so
  small targeted changes are safer.
- Preserve Vietnamese text and diacritics exactly when touching dictionary, pronunciation, or
  UI copy.
- Do not delete binary/image/font assets unless the task explicitly asks for asset cleanup.

## Detailed Procedures

Each of these owns its subject; this file does not repeat them.

- Build commands, compilation, and manual verification: [`docs/build.md`](docs/build.md)
- Adding a word (meaning, Chữ Nôm, misspelling, homophone syllable): `node scripts/add-word.js`, [`docs/add-words.md`](docs/add-words.md), skill `add-words`
- Dictionary regeneration, MDX extraction, userscript rebuilds:
  [`docs/dictionary-data.md`](docs/dictionary-data.md)
- **Local mode is a two-repo feature**: when a change touches anything the local userscript calls
  or configures (endpoints, payloads, hotkeys, `/control/userscripts`), edit this repo *and*
  `~/mine/book-translator` (routes, tests, `AGENTS-book-server.md`) together, and update both docs.
- **Every new built-in web or AI search engine also needs result-link colouring, refresh, and blacklist support** in the local popup userscript, with tests and documentation in both repositories. Follow [`docs/local-mode.md`](docs/local-mode.md) and the reader runbook; record access or layout blockers rather than claiming unverified coverage.
- **The owner runs the release userscripts in Stay on iPhone Safari**: keep every build in Stay's content
  world (no `window.<name>` off Stay's list, no three-dot spread/rest, even in comments; no request that
  waits only on the manager's callback). Rules, model and tests: [`docs/stay-safari.md`](docs/stay-safari.md),
  `test/stay-compat.test.js`, `make stay-webkit`.
- Diagnosing the popup / CJK ruby userscripts on translated pages (detached popup, rubies fighting each
  other, CDP techniques): [`docs/userscript-troubleshooting.md`](docs/userscript-troubleshooting.md)
- The popup userscript's local mode (talking to the `book-translator` reader server to add
  Chữ Nôm entries / set rendering order from any page): [`docs/local-mode.md`](docs/local-mode.md)
- chunom.org's standard characters (a generated, gitignored `chunom_standard.json` the builders fold in memory: words behind the dictionary's own forms,
  the standard character of each reading first, never over the user's entries or order), and how to refresh them: [`docs/chunom-standard.md`](docs/chunom-standard.md)
- Checking what the nom-ruby userscript would annotate, or what the popup dictionary would
  show for a term, locally and without a browser: [`docs/nom-validation.md`](docs/nom-validation.md)

## Git Hygiene

- Check `git status --short` before editing and before the final response.
- Do not revert unrelated user changes.
- **Never run `git checkout --`, `git stash`, or any other discard on
  `zd-extension/db_src/user_nom_entries/**` (or its generated downstream: `zoopdog-*.user.js`,
  `zd-extension/js/vnedict.json`) because it looked unexpectedly modified during a test run.**
  This repository's working directory is routinely shared with other concurrent Claude sessions
  (interactive or background) editing the hand-maintained Chu Nom shard store live. An
  unexpected diff there during your own work is very likely someone else's in-progress edit,
  not pollution from your own process — discarding it destroys their work. If a test fails
  because of dictionary-derived content, rebuild the generated artifact
  (`make rebuild-userscripts`, `make rebuild-extension-vnedict-json`) to catch up to current
  data instead of reverting anything, or just leave it and rerun later. This has caused real
  data loss before — treat it as a hard rule, not a judgment call.
- Keep commits scoped: source edits plus their generated artifacts belong together.
- Mention any build or verification commands that could not be run because local tooling is
  missing.
