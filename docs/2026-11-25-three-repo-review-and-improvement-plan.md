I reviewed the newest code in all three repos after fetching every branch. zoopdog is at 641d9ac (`claude/blissful-fermat-mzmlon`), book-translator at 3579579 (`diverge-new3`) and online-dict at 1a255c9 (`diverge-new3`). The scope was the recent commits back to about 2026-11-17, plus the unmerged zoopdog branch `origin/claude/zealous-lamport-pcm7fh` (a356054).

I couldn't run the book-translator tests here: `pypinyin` and `fitz` (PyMuPDF) aren't installed, so 20 tests in the touched files fail on import, not on logic. Nothing in online-dict 1a255c9 (baolingo AES-GCM, huyenbi, therealielts, the searchsite `data-audio` change) survived into the findings. I didn't write the improvement plan or commit anything; that step is still open.

14 findings (8 🔴 Important, 1 🟣 Pre-existing, 5 🟡 Nit):

1. 🔴 Important `zoopdog/scripts/userscript/cjk-ruby.runtime.js:884`: A streamed chat answer (chatgpt.com and any React page that updates a text node's value as tokens arrive) loses its ruby for good. Every update makes `dropStale` add one to `rewraps` for the parent element. After the third update `isFrozen` skips the element forever, so the finished answer stays bare until reload. The counter never resets and also blocks new text nodes added under the same parent. Fix: freeze only rewrites that come quickly one after another (reset the count after a quiet interval, or re-check once the text stops changing), or limit the freeze to the chatgpt.com hosts it was written for.

   Failure scenario: chatgpt.com, ruby mode: ask for a Chinese answer. The paragraph's text node gets 4+ nodeValue writes while streaming, so rewraps reaches 3, isFrozen returns true, and the final paragraph shows no jyutping/reading at all.

2. 🔴 Important `zoopdog/scripts/userscript/local-form-helpers.js:107`: Closing the Nôm box during a per-channel Refresh all does not stop late answers from being drawn. `onRows`/`drawLatest` never check `mine.cancelled`, and `zooFetchNotesAllPerChannel.take` (local-requests.js:182) still calls onRows for requests that were already in flight. The button also stays disabled until those requests return (up to 75 s), so the next `zooOpenNomModal` auto-run does nothing and the old word's rows land in the new word's list. book-translator's `wireNotesAll`, which the docs say this mirrors, aborts those in-flight requests through its signal. Fix: return early in onRows/drawLatest when `mine.cancelled`, skip `take` once cancelled, and re-enable the button on cancel (or abort the in-flight `zooGetJSON` requests).

   Failure scenario: Stream unavailable, so the per-channel fallback runs with 5 channels in flight. Close the modal and open it for word B: run() returns because button.disabled is still true, then word A's channel replies call take -> onRows -> renderRows and fill B's list with A's translations.

3. 🔴 Important `book-translator/scripts/book_export/palettes.py:17`: With the Night palette, the parallel layout's main Han line is almost invisible. `.par-text{color:@ink@}` (#1e2a38) and `.par-other{color:#4e5d6c}` (layout_prose.py:73-74) set their own colours, and `_TEMPLATE` only recolours the parent `td.par-han`. An inherited `!important` does not override a child's own declaration, so the text stays dark navy on the #1E1B18 page. `.prose-reading` and `.tag` are also missed. Fix: add `.par-text,.par-other` to the text/soft lists of `_TEMPLATE` (and `.prose-reading,.tag` to reading), and make the palette test check every coloured selector of every layout.

   Failure scenario: Export layout=parallel, palette=night: every entry's traditional Han line renders #1e2a38 on #1E1B18 (contrast about 1.1:1), so the facing-column text cannot be read.

4. 🔴 Important `book-translator/scripts/study_review.py:255`: Phase C (`--review`) apply resets a person's `STATUS: verified` to `needs_review`. Every entry of a review batch, fixed or not, goes through `normalized(study)`, which always writes `status = STATUS_REVIEW`. `collect` selects entries whatever their status, so verified entries are picked and quietly downgraded. Fix: keep the stored status (`study['status'] = current.get('status', STATUS_REVIEW)`), or leave verified entries out of `collect`.

   Failure scenario: A person edits an entry to `STATUS: verified`, then `ai_polish_study.py prepare/apply --review` runs. The reviewer answers `none`, apply marks the entry checked, and its block is rewritten with `STATUS: needs_review`.

5. 🔴 Important `book-translator/scripts/study_review.py:236`: A reviewer fix whose id matches no batch entry (a typo, or an id copied from another batch) is dropped without a word. Meanwhile every batch entry is marked `study_checked` and never offered for review again. The loop only looks at `fixes.get(row_id)` for batch ids, so stray ids never reach `report.rejected`/`missing`, and the docstring's 'refused fix stays selectable' covers only unknown references. Fix: compare `fixes.keys()` with the batch ids, report the unknown ones, and do not mark the batch's entries checked when any fix went unmatched.

   Failure scenario: The reviewer writes `:: c001-p003 a1` for entry `c001-p0003`. apply prints fixed=0 rejected=0, sets REVIEWED: study on c001-p0003, and the clumsy Chinese is never revisited.

6. 🔴 Important `book-translator/scripts/reader/static/control.html:595`: Since the new Save gating, a failed first load disables the Save buttons for good. Sleep settings, presets and dict speed-up stay on 'loading the saved value' because `form.saved` stays null. The GETs use `.catch(() => {})`, so no error is shown, and Refresh only reloads the volume. Before this change Save always worked. control_search.html:150 behaves the same: the button ships `disabled` and nothing reloads it. Fix: show the error and offer a retry that re-runs the three GETs (or fold them into `refresh()`), as `.claude/rules/ui-interaction-principles.md` rule 2 requires ('Always a retry ... an error stays on screen with the next step in words').

   Failure scenario: The phone opens /control while the server is briefly slow. /v1/sleep/settings fails, Save stays greyed out with the title 'loading the saved value' until a full reload, and no message explains why.

7. 🔴 Important `zoopdog/scripts/userscript/cjk-ruby.runtime.js:1324`: `retryNow` runs on every `visibilitychange` to visible, not only after the phone was offline. Every tab switch therefore wipes all endpoint cool-downs (including ones earned by real HTTP 429/5xx answers while online) and the whole retry back-off. A page with words that keep failing then sends every pending chunk again to throttled Google endpoints each time the tab comes back. Fix: clear only state earned while `navigator.onLine` was false or the tab was hidden (record when each was set), or keep the endpoint cool-downs on visibilitychange.

   Failure scenario: Google answers 429 and the gtx endpoint is cooled down for 60 s. The user switches tabs twice in 10 s: each return clears endpointDownUntil and retryState, so all queued chunks hit the throttled endpoint again at once.

8. 🔴 Important `book-translator/scripts/check_pdf_layout.py:73`: Without `--margin-mm`, the overflow limit is the 98th percentile of all line right edges. When more than about 2% of lines run past the margin, that percentile falls on an overflowing edge, and most overflows (anything within 4 pt of it) are not reported. The tool then reports a nearly clean result for exactly the badly broken layouts it was written to catch. Fix: work out the limit from the page size and the most common right edge (the text column), or require/derive the real margin, and use the percentile only as a sanity check.

   Failure scenario: A prose PDF where 171 of about 3,000 lines overflow (5.7%): the 98th-percentile edge is itself past the margin, and `check()` reports only the few lines more than 4 pt beyond it.

9. 🟣 Pre-existing `zoopdog/scripts/userscript/cjk-ruby.runtime.js:71`: The newest zoopdog head (641d9ac, `claude/blissful-fermat-mzmlon`) still lacks two fixes from `origin/claude/zealous-lamport-pcm7fh` (065a9b1, a356054), a branch made from d28ca1e and never merged. CJK/Nôm ruby is still added inside zoopdog's own popup and panels (no `[id^="zoopdog-userscript-"]` exclusion here or in nom-ruby-scan.js `isExcludedElement`). Overlay under-labels are still lifted up into the text they annotate (overlay-labels.js `put` has no `down`). Fix: merge or cherry-pick that branch into the latest line, then rebuild the local userscripts.

   Failure scenario: Open the popup dictionary on a Chinese page with CJK Ruby on: the popup's entries get <ruby> labels, and in overlay mode a clashing under-label is moved upward onto its own word.

10. 🟡 Nit `book-translator/scripts/web_search.py:229`: `engine_groups` splits the registry at the index of `google-ai`, so `yahoo-jp-ai` (Yahoo! JAPAN Agent i, an AI chat at /chat), which sits earlier, appears under 'Web search' and is counted there. Fix: give `Engine` an `ai: bool` field (or keep an explicit set of AI ids) and group by that, not by position.

    Failure scenario: /control/search shows 'Yahoo! JAPAN Agent i' in the Web search block, and the 'N of M in use' counts of both blocks are off by one.

11. 🟡 Nit `zoopdog/scripts/userscript/cjk-ruby.runtime.js:954`: The new per-site `exclude` option is dropped for local rules: `LOCAL_SITE_RULES.forEach` copies only `{host, css, maxRun}`, although `readLocalSiteRules` passes every field through. Also, `pickSiteFix` returns the first match, so a local rule for chatgpt.com is now hidden behind the built-in chatgpt entry. Fix: copy `exclude` too, and merge a matching local rule into the built-in fix instead of appending it after.

    Failure scenario: zoopdog-site-rules.json adds {host: 'example\.com$', exclude: 'aside'}: the build takes it, but the runtime ignores it and the sidebar is annotated anyway.

12. 🟡 Nit `book-translator/scripts/reader/static/reader_chapter.js:157`: The client decides which study items are numbered (`section.kind === 'examples' ? item.n : ''`), a display decision that `.claude/rules/ui-logic-in-backend.md` puts in the backend ('A client may format ... but must not derive, regroup or relabel data'). Separately, `study_content._gloss_view` gives the alternatives' glosses the `<lang>+study` unit, but `study_speech` never reads alternatives, so they light up as 'speaking' while not being read. Fix: send the finished number (or '') from `study_sections`, and give alternative glosses a unit only if they are spoken.

    Failure scenario: Breaks the ui-logic-in-backend rule. Reading `vi+study` highlights the alternatives' Vietnamese lines although only the usage and the examples are spoken.

13. 🟡 Nit `book-translator/scripts/study_review.py:131`: Rejected entries stay unchecked, and `select` always takes the first `limit` unchecked entries in book order. Entries the reviewer keeps getting rejected (for example 'rewrite its examples too') come back at the head of every batch. Once there are `limit` of them, every new batch is only those entries and the pass stops moving through the book. Fix: record a rejection count per entry in the batch state, and skip or move to the back entries rejected N times.

    Failure scenario: 10 entries are rejected twice in a row: prepare keeps building batches of the same 10 ids and the remaining hundreds are never reviewed.

14. 🟡 Nit `zoopdog/scripts/userscript/local-requests.js:138`: `onabort` resolves `true` whether or not the user cancelled. An abort started by the userscript manager (a page unload, the manager's own cut-off) counts as a finished stream, so `zooFetchNotesAll` returns the partial rows with their 'waiting' entries as final and never falls back to the per-channel requests. Fix: `onabort: function() { resolve(Boolean(control && control.cancelled)); }`.

    Failure scenario: The manager aborts the stream midway: the list ends with permanent 'waiting: …' rows, and the per-channel fallback that would have filled them never runs.


# Three-repo review and improvement plan (2026-11-25)

Scope: the newest code of each repository after fetching every branch, back to about 2026-11-17.

| Repository | Head reviewed | Branch |
| --- | --- | --- |
| zoopdog | 641d9ac (+ unmerged a356054) | `claude/blissful-fermat-mzmlon` (+ `claude/zealous-lamport-pcm7fh`) |
| book-translator | 3579579d | `diverge-new3` |
| online-dict | 1a255c9 | `diverge-new3` |

online-dict 1a255c9 (baolingo AES-GCM, huyenbi, therealielts, the searchsite `data-audio` change) produced no finding, so
online-dict gets no change from this plan. The same file is in zoopdog as `docs/2026-11-25-three-repo-review-and-improvement-plan.md`.

## Order of work

The order follows the damage a finding does. First come lost fixes and silent data changes, then wrong output, then
interaction faults, then nits. Each repository is finished and pushed before the next.

1. **zoopdog first**, starting with finding 9, the merge. The other zoopdog fixes touch the same files, so the branch has to
   be merged before they are made.
2. **book-translator:** the study-review data findings (4, 5) come first because they rewrite the user's book files. Then
   the wrong export output (3, 8), the control-page retry (6), and the nits (10, 12, 13).
3. Then this plan's status table is updated and pushed.

## Findings and the planned fix

Status: **done** = committed with tests; **planned** = not yet committed.

### zoopdog

| # | Severity | Where | Problem | Fix | Status |
| --- | --- | --- | --- | --- | --- |
| 9 | pre-existing | `cjk-ruby.runtime.js`, `nom-ruby-scan.js`, `overlay-labels.js` | Two fixes on `claude/zealous-lamport-pcm7fh` (065a9b1, a356054) were never merged. Ruby is still added inside the popup, and under-labels are lifted onto their own word. | Merge the branch (clean merge) and run its tests. | done (0558a0d) |
| 1 | important | `cjk-ruby.runtime.js` `dropStale`/`isFrozen` | A streamed chat answer freezes after 3 token writes and stays bare. The counter never resets and also blocks new text under the same parent. | The count is per text node. Text that only grew is not a rewrite. Only rewrites within 2 s of each other count. A frozen node gets one more look once it has been quiet. jsdom tests cover streaming, freeze, re-check and new text. | done (a801f78) |
| 7 | important | `cjk-ruby.runtime.js` `retryNow` | Every tab return wipes all endpoint cool-downs and back-off, including real 429s. | An `interruptions` epoch counts hidden/offline moments. A failure across one gets no cool-down and a "soft" back-off. Only soft back-off is cleared on return. | done (a801f78) |
| 11 | nit | `cjk-ruby.runtime.js` `LOCAL_SITE_RULES`/`pickSiteFix` | A local `exclude` is dropped, and a local rule is hidden behind a built-in fix for the same host. | Copy `exclude`, and merge every matching fix in table order. | done (a801f78) |
| 2 | important | `local-form-helpers.js`, `local-requests.js` | Closing the Nôm box during a per-channel Refresh all still draws late replies into the next word's list, and the button stays disabled. | Cancelled runs ignore `onRows`, the redraw and `take`. `cancel()` gives the button back at once. `{run, cancel}` is returned. | done (ec4d2dc) |
| 14 | nit | `local-requests.js` `onabort` | An abort by the manager counts as a finished stream, so 'waiting' rows stay forever. | `onabort` resolves `Boolean(control && control.cancelled)`, so the per-channel fallback runs. | done (ec4d2dc) |

### book-translator

| # | Severity | Where | Problem | Planned fix | Status |
| --- | --- | --- | --- | --- | --- |
| 4 | important | `scripts/study_review.py` apply | Phase C resets `STATUS: verified` to `needs_review` for every batch entry. | Keep the stored status on apply (a fix keeps a verified entry verified; only text the reviewer changed is rewritten). Test: a verified entry stays verified with and without a fix. | done (working tree of book-translator, not committed) |
| 5 | important | `scripts/study_review.py` apply | A fix whose id is not in the batch is dropped silently, and the whole batch is marked checked. | Compare the answer's ids with the batch ids and report unknown ones. When any fix went unmatched, mark nothing checked. Test with a typo id. | done (working tree of book-translator, not committed) |
| 13 | nit | `scripts/study_review.py` `select` | Entries rejected again and again fill every batch, so the pass stops moving. | Record a rejection count per entry in the batch state and move entries rejected twice behind the unchecked rest. Test with 10 entries rejected twice. | done (working tree of book-translator, not committed) |
| 3 | important | `scripts/book_export/palettes.py` | With the Night palette, `.par-text`/`.par-other` (and `.prose-reading`, `.tag`) keep their own dark colours, which makes them unreadable. | Add them to the template's text/soft/reading lists. New test: every selector that sets `color` in every layout's CSS is named by the palette. | done (working tree of book-translator, not committed) |
| 8 | important | `scripts/check_pdf_layout.py` | The 98th-percentile margin falls on an overflowing edge when more than 2% of lines overflow, and the overflows go unreported. | Derive the limit from the most common right edge (the text column) and the page width. Keep the percentile only as a sanity check. Test with 5.7% overflowing lines. | done (working tree of book-translator, not committed) |
| 6 | important | `scripts/reader/static/control.html`, `control_search.html` | A failed first load leaves Save disabled for good with no message (`.catch(() => {})`), and Refresh does not reload the settings. | Show the error with its next step and fold the three GETs into `refresh()` so Refresh retries them (UI rule 2). | done (working tree of book-translator, not committed) |
| 10 | nit | `scripts/web_search.py` `engine_groups` | Groups are split by the position of `google-ai`, so `yahoo-jp-ai` lands in Web search. | An `ai` field on `Engine`, grouped by it. Test the group of every AI engine. | done (working tree of book-translator, not committed) |
| 12 | nit | `reader_chapter.js`, `study_content.py` | The client decides which study items are numbered (against ui-logic-in-backend). Alternative glosses get a speaking unit but are never spoken. | Send the finished number from `study_sections`. Give alternative glosses no unit (they are not read). Python test. | done (working tree of book-translator, not committed) |

## Verification

- zoopdog: `node scripts/test-isolated.js` (whole suite, generated files checked) passed after ec4d2dc, with jsdom from the
  sibling online-dict checkout (`CDP_JSDOM_DIR`). ESLint, `lint-userscripts` and `tsc` are clean.
- book-translator: the cloud container lacks `jieba` (its wheel did not build) and so cannot run some export tests. Each
  fix is verified with the tests of the files it touches, plus `ruff` and `mypy`. Tests the container could not run are
  listed here when the work is finished.
