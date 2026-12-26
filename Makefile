NODE ?= node
ARCHIVE ?=
FILE ?=
DRY_RUN ?=
KEEP ?=
APPLY ?=
TEXT ?=
TERM ?=

.DEFAULT_GOAL := help

.PHONY: help \
	rebuild-nom-userscript rebuild-popupdict-userscript rebuild-cjk-ruby-userscript rebuild-userscripts release-userscripts release-local-repos fetch-dictionary prune-releases minify-userscripts \
	rebuild-local-userscripts rebuild-cycle-local-userscripts \
	rebuild-extension-dict rebuild-extension-vnedict-json import-chunom-standard rebuild-realwords-lexicon nom-annotate nom-popup \
	check-openspec build-pages build-styles check-generated verify verify-scripts verify-browser check-types lint test-fast quality-metrics browser-smoke browser-perf stay-webkit check-ruby-browsers quality-ratchet quality-ratchet-check format-check

help:
	@echo "make rebuild-nom-userscript"
	@echo "make rebuild-popupdict-userscript"
	@echo "make rebuild-cjk-ruby-userscript"
	@echo "make rebuild-userscripts"
	@echo "make minify-userscripts  # minified release builds into dist/ (esbuild)"
	@echo "make fetch-dictionary  # download the gitignored vnedict2.json from the pinned release (FORCE=1 replaces a local copy)"
	@echo "make release-userscripts  # publish dist/*.user.js as a GitHub Release (DRY_RUN=1 to preview; PUBLISH_LOCAL_REPOS=1 opts into sibling publication)"
	@echo "make release-local-repos  # explicitly publish sibling bulk data without making a userscript release"
	@echo "make prune-releases       # list userscripts-* releases beyond the newest KEEP (default 5); APPLY=1 deletes them"
	@echo "make rebuild-local-userscripts  # rebuild only the (Local) userscript variants"
	@echo "make rebuild-cycle-local-userscripts  # watch user entries, rebuild (Local) on change; runs until stopped"
	@echo "make rebuild-extension-dict           # regenerate db_src/vnedict.json from db_src/vnedict.txt"
	@echo "make rebuild-extension-vnedict-json"
	@echo "make import-chunom-standard  # chunom.org standard characters -> db_src/chunom_standard.json (FILE=list.txt for a saved copy, else fetches)"
	@echo "make rebuild-realwords-lexicon  # regenerate zd-extension/js/realwords.js from its db_src source"
	@echo "node scripts/add-word.js  # add a word to the lists kept by hand (docs/add-words.md)"
	@echo "make nom-annotate TEXT='...'  # what the nom-ruby userscript would annotate in TEXT"
	@echo "make nom-popup TERM='...'     # what the popup dictionary would show for TERM"
	@echo "make check-openspec    # report OpenSpec lifecycle state; writes nothing"
	@echo "make build-pages build-styles  # compile tracked website assets"
	@echo "make check-generated  # check compiled pages and styles without writing"
	@echo "make check-openspec ARCHIVE=1 [DRY_RUN=1]  # archive eligible changes, promote deltas"
	@echo "make lint              # ESLint bug rules on sources and on the built userscripts (in memory)"
	@echo "make verify            # tests + syntax-check + type check + lint + formatting + quality ratchet"
	@echo "make test-fast         # tests that need no build, straight in the checkout (~15 s; not a substitute for verify)"
	@echo "make check-ruby-browsers  # both ruby scripts against page changes, in WebKit and Chromium"
	@echo "make quality-metrics   # code-quality counts Z1-Z6 of docs/2026-12-12-quality-pass-plan.md"
	@echo "make quality-ratchet   # record the counts that fell in quality-ratchet.json (verify fails on one that rose)"
	@echo "make browser-smoke    # website and built userscripts in real Chromium via Playwright (FIXTURES=1 for offline cases)"
	@echo "make browser-perf     # load time, long tasks and heap of the built userscripts in real Chromium (not part of verify; ARGS='--runs 5 --json')"
	@echo "make stay-webkit      # the userscripts as Stay (Safari) runs them, in WebKit on an emulated iPhone (not part of verify; REQUIRE=1 fails when WebKit is missing)"

rebuild-nom-userscript:
	$(NODE) scripts/build-nom-userscript.js

rebuild-popupdict-userscript:
	$(NODE) scripts/build-popupdict-userscript.js

rebuild-cjk-ruby-userscript:
	$(NODE) scripts/build-cjk-ruby-userscript.js

rebuild-userscripts: rebuild-nom-userscript rebuild-popupdict-userscript rebuild-cjk-ruby-userscript

# Minifies the readable root builds into dist/ (needs `npm install` once, for esbuild).
minify-userscripts:
	$(NODE) scripts/minify-userscripts.js

# Publishes the minified builds in dist/; needs `gh`. See docs/build.md.
release-userscripts:
ifeq ($(DRY_RUN),)
	$(NODE) scripts/release-commit.js
endif
	$(NODE) scripts/release-inputs.js
	$(MAKE) rebuild-userscripts rebuild-extension-vnedict-json
	$(NODE) scripts/minify-userscripts.js
	$(NODE) scripts/release-userscripts.js $(if $(DRY_RUN),--dry-run)
ifeq ($(PUBLISH_LOCAL_REPOS),1)
ifneq ($(SKIP_LOCAL_REPOS),1)
	$(MAKE) release-local-repos
endif
endif

# Separate, explicit bulk-only retry after a public release or by itself.
release-local-repos:
	$(NODE) scripts/release-local-repos.js $(if $(DRY_RUN),--dry-run)

# Read-only unless APPLY=1: lists the userscripts-* releases beyond the newest KEEP (default 5), and with
# APPLY=1 deletes them and their tags (gh release delete --cleanup-tag). Needs `gh`.
prune-releases:
	$(NODE) scripts/release-userscripts.js --prune $(if $(KEEP),--keep $(KEEP)) $(if $(APPLY),--apply)

# The (Local) variants are never committed (see .gitignore) and update from their own file on
# this machine, so rebuilding just them skips writing the github-hosted variants needlessly.
rebuild-local-userscripts:
	$(NODE) scripts/build-nom-userscript.js --local-only
	$(NODE) scripts/build-popupdict-userscript.js --local-only
	$(NODE) scripts/build-cjk-ruby-userscript.js --local-only

# Long-running: polls every 60s for a change under user_nom_entries/ or user_nom_order.jsonc
# and rebuilds only the (Local) variants when one is found. Runs until interrupted (Ctrl+C).
rebuild-cycle-local-userscripts:
	$(NODE) scripts/watch-local-userscripts.js

# vnedict2.json is gitignored and published with each release: a fresh clone needs this first (FORCE=1 replaces a local copy).
fetch-dictionary:
ifeq ($(FORCE),1)
	$(NODE) scripts/fetch-dictionary.js --force
else
	$(NODE) scripts/fetch-dictionary.js
endif

rebuild-extension-dict:
	$(NODE) scripts/build-extension-dictionary.js

rebuild-extension-vnedict-json:
	$(NODE) scripts/build-extension-vnedict-json.js

# Writes only the gitignored db_src/chunom_standard.json (docs/chunom-standard.md); FILE=list.txt reads a saved copy instead of fetching.
import-chunom-standard:
	$(NODE) scripts/import-chunom-standard.js $(if $(FILE),--file $(FILE),--fetch)

rebuild-realwords-lexicon:
	$(NODE) scripts/build-realwords-lexicon.js

# Reads the same dictionary sources the userscript builders do (see scripts/nom-inspect.js),
# so the answer here never drifts from what a rebuilt userscript would actually show -- no
# rebuild or browser install needed to check one word or sentence.
# The value is the user's text: it reaches the recipe as an environment variable, raw
# ($(value ...), so make does not expand a `$` in it), and the shell only ever quotes it.
# TERM must come from the command line: the environment always has one (the terminal type).
nom-annotate: export ZD_INSPECT_ARG = $(value TEXT)
nom-annotate:
	@test -n "$$ZD_INSPECT_ARG" || { echo "TEXT is required: make nom-annotate TEXT='...'" >&2; exit 1; }
	$(NODE) scripts/nom-inspect.js annotate "$$ZD_INSPECT_ARG"

nom-popup: export ZD_INSPECT_ARG = $(value TERM)
nom-popup:
	@test "$(origin TERM)" = "command line" && test -n "$$ZD_INSPECT_ARG" || { echo "TERM is required: make nom-popup TERM='...'" >&2; exit 1; }
	$(NODE) scripts/nom-inspect.js popup "$$ZD_INSPECT_ARG"

# Reporting is the default because a bare run of a check must never leave a dirty worktree.
# Archiving moves change directories and writes canonical specs, so it is opt-in, and
# DRY_RUN=1 rehearses it.
check-openspec:
	$(NODE) scripts/check-openspec-lifecycle.js $(if $(ARCHIVE),--archive) $(if $(DRY_RUN),--dry-run)

build-pages:
	$(NODE) scripts/build-site.js --pages

build-styles:
	$(NODE) scripts/build-site.js --styles

check-generated:
	$(NODE) scripts/build-site.js --check

# Enumerated rather than listed file-by-file so a new script joins verification without a
# Makefile edit. The extracted userscript runtime is checked as code too, which a template
# literal never was.
verify: verify-scripts verify-browser check-types lint format-check quality-ratchet-check

# JSDoc type check of the modules listed in tsconfig.json (pure modules; DOM-heavy runtimes are not covered yet).
check-types:
	./node_modules/.bin/tsc -p tsconfig.json

# Only bug-catching ESLint rules (eslint.config.js). The userscripts are linted as the whole
# programs they are, rendered in memory with a stub dictionary; nothing is written.
lint:
	./node_modules/.bin/eslint .
	$(NODE) scripts/lint-userscripts.js

# Development shortcut: the test files that need no built artifact, run in place with no temporary
# copy and no rebuild (scripts/test-fast.js). `make verify` remains the authoritative check.
test-fast:
	$(NODE) scripts/test-fast.js

# Code-quality counts tracked by docs/2026-12-12-quality-pass-plan.md; VERBOSE=1 lists each item.
quality-metrics:
	$(NODE) scripts/quality-metrics.js $(if $(VERBOSE),--verbose) $(if $(Z8),--z8)

# A count that rose above its ceiling in quality-ratchet.json fails; writes nothing.
quality-ratchet-check:
	$(NODE) scripts/quality-metrics.js --check

# Records the counts that fell. A ceiling is never raised.
quality-ratchet:
	$(NODE) scripts/quality-metrics.js --update

# Prettier, pinned in package.json; `npm run format` rewrites.
format-check:
	npm run --silent format:check

# Needs Playwright with Chromium (resolved from the environment, not a dependency of this repo);
# prints "skipped" without it, REQUIRE=1 makes that a failure. Builds the gitignored runtime
# dictionary the website loads. Deliberately not part of `make verify`.
browser-smoke:
	$(NODE) scripts/browser-smoke.js $(if $(REQUIRE),--require) $(if $(FIXTURES),--fixtures) $(if $(EXTERNAL),--external)

# Needs Playwright with Chromium, like browser-smoke. Measures the built userscripts at the repository
# root (built first when missing); pass other builds through ARGS, e.g.
# make browser-perf ARGS='/path/popup.user.js /path/nom-ruby.user.js --runs 5'. Not part of `make verify`.
browser-perf:
	$(NODE) scripts/browser-perf.js $(ARGS)

# Needs Playwright with its WebKit build (npx playwright install webkit). The release userscripts, minified, in
# Stay's content world as scripts/lib/stay-model.js models it, on an emulated iPhone. docs/stay-safari.md.
stay-webkit:
	$(NODE) scripts/stay-webkit.js $(if $(REQUIRE),--require)

# What a page does to annotated text (removes, moves, rewrites it, Reddit's CSS, shadow DOM, a long page), for both ruby
# scripts: in the Mac's own WebKit (needs Xcode's swiftc, no download) and in Chromium when Playwright is found.
# ARGS='--root /path/to/checkout' checks another checkout. Not part of `make verify`: its jsdom half is.
check-ruby-browsers:
	$(NODE) scripts/check-ruby-browsers.js $(ARGS)

# Report the first failure directly; rebuilding and retrying can hide a regression or flake.
verify-scripts:
	@$(NODE) scripts/test-isolated.js
	@find scripts -name '*.js' -print0 | xargs -0 -n1 $(NODE) --check

verify-browser:
	@find js zd-extension/js -name '*.js' ! -path '*/lib/*' -print0 | xargs -0 -n1 $(NODE) --check
