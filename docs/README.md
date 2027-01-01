# Documentation index

What each document is, so a reader knows whether to trust it as the way things work now. Three
statuses are used:

- **Current reference** - describes how the repository works today; kept in step with the code.
- **Plan in progress** - a plan or proposal with open items; the checkboxes are the state.
- **Historical record** - kept as evidence of what was decided or found at the time; it is not
  updated and may describe code that no longer exists.

Start with [`../AGENTS.md`](../AGENTS.md) (the repository rules; `CLAUDE.md` only points to it)
and [build.md](build.md).

## `docs/`

| Document | Status | What it covers |
| --- | --- | --- |
| [build.md](build.md) | Current reference | Build, verification (`make verify`, `test-fast`, `browser-smoke`, `lint`, `check-types`), releases, known site-compatibility limits |
| [dictionary-data.md](dictionary-data.md) | Current reference | Dictionary data pipeline, what every file in `zd-extension/db_src/` is (source, generated or unused), userscript version stamps, MDX data |
| [add-words.md](add-words.md) | Current reference | Adding a word: one command for Vietnamese words and meanings, Chữ Nôm, misspellings and homophone syllables, one or a file of them; open word lists with their licences |
| [chunom-standard.md](chunom-standard.md) | Current reference | The generated, gitignored chunom.org standard-character layer and how to refresh it |
| [local-mode.md](local-mode.md) | Current reference | The popup userscript's local mode and its contract with the `book-translator` reader server |
| [nom-validation.md](nom-validation.md) | Current reference | Checking what the nom-ruby userscript or popup would show for a term, locally, with `scripts/nom-inspect.js` (`make nom-annotate`, `make nom-popup`) |
| [pronunciation-engine.md](pronunciation-engine.md) | Current reference | Module ownership of the pronunciation, number and homophone logic |
| [runtime-boundaries.md](runtime-boundaries.md) | Current reference | Data contracts between the website, the userscripts and the tooling; what `make check-types` covers |
| [userscript-troubleshooting.md](userscript-troubleshooting.md) | Current reference | Diagnosing the popup and CJK ruby userscripts on translated pages: symptoms, causes, CDP techniques and the two ruby renderers (each section states whether its bug is fixed) |
| [looks.md](looks.md) | Current reference | Giao diện (Vietnamese): the owner's looks, Large Type, the page Views, the Popup style menu (with Hanging, Chips, Sense line, Receipt from 2026-12-23) and the Workspace's Tile style menu (Board, Window, Sticky wall, Cork board, Folder) |
| [mobile-popup-layouts.md](mobile-popup-layouts.md) | Current reference | Bố cục popup, chế độ chú âm và kiểm thử userscript trên điện thoại |
| [page-words.md](page-words.md) | Current reference | Page readings, Borrowed words (also in mixed script), Page notes, Tone line, Sentence strip: chữ và nghĩa ở lại trên trang |
| [2027-01-01-page-notebook.md](2027-01-01-page-notebook.md) | Current reference | Page folio, Word register, Recall deck; sources and browser fixture |
| [live-browser-test-plan.md](live-browser-test-plan.md) | Plan in progress | The checklist an AI agent follows to test the website and the userscripts live in the user's own browser (safety rules, DOM evidence, test matrix, results template); results go in `live-test-results-<date>.md` |
| [performance-and-maintainability-review-2026-11.md](plans/performance-and-maintainability-review-2026-11.md) | Plan in progress | The 2026-11-17 performance and maintainability review; phases 0-3 are partly done, phase 4 awaits decisions |
| [2026-12-02-three-repo-review-and-improvement-plan.md](2026-12-02-three-repo-review-and-improvement-plan.md) | Plan in progress | The 2026-12-02 review of zoopdog, book-translator and online-dict (same file in each repo, in Vietnamese): CI on the working branch, the meaning audit, the :8770 security contract, userscript size |
| [2026-12-12-quality-pass-plan.md](2026-12-12-quality-pass-plan.md) | Plan in progress | The 2026-12-12 quality pass: baseline metrics Z1-Z8, work items in three rounds, progress log |
| [2026-12-14-visual-review.md](2026-12-14-visual-review.md) | Plan in progress | The 2026-12-14 visual review: screenshots of every site page and every injected userscript surface from mock data, contrast/phone/a11y findings per URL, proposed tokens and fix order (PNGs are kept outside the repo) |
| [2026-12-16-ui-styles.md](2026-12-16-ui-styles.md) | Brainstorm | The 2026-12-16 UI styles brainstorm: four light preview styles and per-page layout ideas (no element added or removed) |
| [2026-12-23-repository-review-and-improvement-plan.md](2026-12-23-repository-review-and-improvement-plan.md) | Plan in progress | The 2026-12-23 review (plan only): red CI from a file missing in the Z8 copy, release pruning that misses the new tags, metrics without a ceiling, and the order to fix them |
| [2026-12-24-repository-review-and-improvement-plan.md](2026-12-24-repository-review-and-improvement-plan.md) | Plan in progress | The 2026-12-24 review of the changes since 12-23 (plan and what was done): no bug found; open: `master` 333 commits behind |
| [2026-12-24-ruby-performance-plan.md](2026-12-24-ruby-performance-plan.md) | Implemented; iPhone check open | The 2026-12-24 review of Chữ Nôm and CJK ruby: speed, fault tolerance and Chrome/WebKit differences, measured in both engines, with a three-step plan |
| [2026-12-16-recent-code-review.md](2026-12-16-recent-code-review.md) | Done | The 2026-12-16 review of the recent code (owner's 2026-12-02 commits, round 12, the visual and UI styles rounds): findings by priority, each fixed with its commit or not done with the reason |
| [2026-12-17-display-styles.md](2026-12-17-display-styles.md) | Plan in progress | The 2026-12-17 display styles brainstorm: every page mapped into four whole-page styles (Conversation, Ledger, Split, Deck); the website and frame ideas are implemented behind the Look picker, the userscript views are previews only |
| [2026-12-17-visual-effects.md](2026-12-17-visual-effects.md) | Plan in progress | The 2026-12-17 visual effects brainstorm: per page 3+ effect ideas (materials, textures, typography, motion) with readability and cost notes; Glass, Paper, Lacquer and Press are implemented behind the Look picker, the rest proposed or needing the owner's OK |
| [2026-12-18-responsive-polish.md](2026-12-18-responsive-polish.md) | Done | The 2026-12-18 responsive, consistency and polish round: every page at 320–1440 px in Classic and the looks, findings R1–R14 (nav over the page on tablets, mixed control heights and radii, iOS zoom on small selects and fields, the 喃 toggle over host content) and what was fixed; the size scale in `css/metrics.styl` |
| [2026-12-18-aesthetic-pass.md](2026-12-18-aesthetic-pass.md) | Done | The 2026-12-18 aesthetic pass: a design system for Classic (palette with contrast numbers, 1.2 type scale, spacing, radius, shadows, motion in `css/design.styl`), scoped to Classic so the looks are untouched, and what changed per page and in the userscripts' own UI |
| [2026-12-19-free-layout-shell-plan.md](2026-12-19-free-layout-shell-plan.md) | Plan in progress | The Workspace (`workspace.html`), a second interface beside Classic: a board of widget tiles in any order and size, presets, saved and exported layouts, one tap back to Classic. Phases 1-3 are built (Text, Reading, IPA, Homophones, Dictionary with pointer and keyboard lookup, Guide, Tones (2026-12-20), About; tabs in a tile, pointer drag, the Find palette, named layouts, Text A / B; the user guides and the decisions made during the build are at the end); Phase 4 (making it the default) is the owner's call |
| [2026-12-20-style-ideas-research.md](2026-12-20-style-ideas-research.md) | Done | The 2026-12-20 style research: 15 ideas from 45 read sources (typography, colour, layout, motion, data-viz, accessibility), top 3 and the pick, Tone staff (contours on the five Chao levels, style from CSS variables) and the Workspace's Tones tile, both built; the other 13 built in two batches (Specimen with tone hues, Exhibit, Đông Hồ, fluid type, phoneme cues, interlinear ruby; North to south, Calm reading, Chunky, dialect columns that switch as one, guide progress, look morph, and the joined tone letters, found already true and kept by tests), the status per idea at the top, what changed during each build at the end; and the 2026-12-23 round: 16 candidates, 12 built (four looks, four popup styles, the Workspace's Tile style menu with four styles) with commits and Safari notes |
| [2026-12-30-new-style-ideas.md](2026-12-30-new-style-ideas.md) | Ideas | Four new ways to annotate a page: readings that fade as a word is learned, words from Chinese in a second ink, looked-up words that keep their meaning, notes beside the word. Nothing built |
| [look.md](look.md) | Current reference | The website's Look menu: Classic, the owner's looks, four arrangements, four effects looks, Specimen, Exhibit, Đông Hồ, North to south, Calm reading, Chunky (2026-12-20) and Bento, Air mail, Gạch bông, Highlighter (2026-12-23), Classic's 2026-12-20 additions (fluid type, phoneme cues, interlinear ruby, dialect columns that switch as one, guide progress), the look morph, where to switch, storage, motion and cost, how it is built and how to add a look |
| [TODO.md](TODO.md) | Plan in progress | The forward-looking list after quality-pass round 11: correctness, fault tolerance (reader server down or slow, storage, CDN), observability, metrics and disk use, with priorities and a first step each |
| [maintainability-review-and-improvement-plan.md](plans/maintainability-review-and-improvement-plan.md) | Historical record | The 2026-10-27 review (F01-F17), in Vietnamese, as written before the fixes; most findings were later fixed, see the English edition's status update |
| [maintainability-review-and-improvement-plan.en.md](plans/maintainability-review-and-improvement-plan.en.md) | Historical record | English edition of the same review, with an implementation update of 2026-10-28 to 2026-10-30; the open items it lists were carried into the 2026-11 review |

## `docs/superpowers/`

Implementation plans and a design written with an agent workflow. All were executed and the
behaviour they describe has shipped, so they are historical: their checkboxes were not kept up to
date, and parts refer to the removed browser extension or to the single-file
`user_nom_entries.jsonc` that the CSV shards replaced.

| Document | Status | What it covers |
| --- | --- | --- |
| [plans/2026-08-12-harden-popup-dictionary-runtime.md](superpowers/plans/2026-08-12-harden-popup-dictionary-runtime.md) | Historical record | Revision-aware dictionary loading and the validated popup-frame protocol (now in `zd-dictionary-runtime.js` and `zd-popup-protocol.js`) |
| [plans/2026-09-10-local-nom-precedence-and-async-mobile.md](superpowers/plans/2026-09-10-local-nom-precedence-and-async-mobile.md) | Historical record | Hand-maintained Nom data leading every generated surface; first-line annotation on mobile |
| [plans/2026-09-12-harden-local-popup-requests.md](superpowers/plans/2026-09-12-harden-local-popup-requests.md) | Historical record | Settle-once request wrapper and watchdog for the local popup |
| [specs/2026-09-23-offline-nom-review-queue-design.md](superpowers/specs/2026-09-23-offline-nom-review-queue-design.md) | Historical record | Design of the offline Chữ Nôm review queue, which shipped (`nom-review-store.js`); the behaviour is summarised in build.md |

## `openspec/`

| Path | Status | What it covers |
| --- | --- | --- |
| `openspec/specs/` | Current reference | Canonical capability specs, written by promoting a change's spec deltas |
| `openspec/changes/chunom-layer-hardening/`, `openspec/changes/harden-runtime-and-dictionary-processing/` | Plan in progress (all tasks ticked) | Active changes; `make check-openspec` reports both as archive-eligible, so they are finished work waiting for `make check-openspec ARCHIVE=1` |
| `openspec/changes/archive/` | Historical record | Finished changes (proposal, design, tasks, spec deltas) |

The lifecycle rules are checked by `make check-openspec`; see `scripts/check-openspec-lifecycle.js`.

## Other

| Document | Status | What it covers |
| --- | --- | --- |
| [`../runner.md`](../runner.md) | Current reference | Three-line pointer to the build commands for a CI runner or a new machine |
| [`../zd-extension/db_src/user_nom_entries/SHARDING.md`](../zd-extension/db_src/user_nom_entries/SHARDING.md) | Current reference | The shard-assignment algorithm and fixture shared with `book-translator` |
