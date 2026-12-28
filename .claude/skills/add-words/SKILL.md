---
name: add-words
description: Use when the user wants to add, correct or remove a word in zoopdog - a Vietnamese word or meaning the popup or website lacks, the Chữ Nôm of a word, a common misspelling, a syllable of the homophone search - one word or a whole file.
---

# Add words to zoopdog

Everything goes through one command; never edit the shards, CSVs or `vnedict2.json` by hand. Reference: `docs/add-words.md`.

1. **Which list?** `node scripts/add-word.js` prints them. A meaning → `vi`; characters → `nom`; a wrong spelling → `misspelling`; one
   syllable for homophones → `sound`. A word with both meaning and characters needs only `nom WORD NÔM MEANING`.
   A Vietnamese word that should be **typed** too goes in from book-translator (`b add-word vi …`, its skill `add-words`): it adds the word here as well.
2. **Sync and look first:** check live owner and relevant Duet refs in all three repositories;
   work from a fresh isolated checkout. `make nom-popup TERM='…'`. Check existing senses and
   Nôm order, not just whether a headword exists. A new clone: `make fetch-dictionary` once;
   never force-replace an unpublished source asset.
   For a large candidate list, run `node scripts/audit-word-coverage.js --from FILE` before reviewing
   meanings. It folds exact normalized duplicate headwords and sorts by supplied occurrence counts;
   `--require-pinned-base` requires the exact release bytes. Review `sourceGap` candidates only
   after inspecting the actual popup; `unknownBase` cannot establish a gap, and an alias or sound
   syllable is not a definition. Save the input/base digests and three refs; no data is written.
3. **Add:** `node scripts/add-word.js vi "trạm sạc" "charging station"`. Many: `--from FILE` (a word a line, cells behind tabs, or `.csv`), first
   with `--dry-run`, and show the user the count and anything it refused.
   Verify the source spelling, sense, licence and provenance. Do not invent characters or
   meanings, copy private/commercial data into this public repo, or equate a Chinese translation
   with Chữ Nôm. Keep positional fields intact; for a remove file use only the headword.
4. **Prove it:** `make nom-popup TERM='…'` shows the entry, for `nom` also `make nom-annotate TEXT='…'`. Then `--build` (or the printed `make`
   targets), and look for the word in `zd-extension/js/vnedict.json`.
5. **Check and commit:** in a disposable cloud checkout, `node --test test/add-word.test.js` uses synthetic
   temporary lists and exercises the website and popup builders without the base asset. Also run
   `node --test test/user-nom-entries-shards.test.js test/user-nom-order.test.js test/audit-word-coverage.test.js`. With the pinned
   asset and dependencies available, run `make verify`. If checks are blocked, report exactly
   which ones and why. Commit the list, not the built userscripts (gitignored). Never
   `git checkout`/`git stash` anything under `zd-extension/db_src/user_nom_entries/`: the user adds entries while you work.
6. Say where the word is seen now and what still needs a step (the watcher or `make rebuild-userscripts` on the Mac, a release for the phone).

Never use the live repository for add/remove smoke tests: a sample could match an existing
personal entry and removal deletes the entire personal row. Use synthetic fixture paths or
a disposable clone. Inspect `git status --short`; preserve all unrelated changes. No publish,
install or native device claims as part of a cloud fixture test.

**A new kind of list** is an entry of `LISTS` in `scripts/add-word.js` (use, cells, make targets, count, run) with a test in
`test/add-word.test.js`, a row in `docs/add-words.md`, and its file in `scripts/lib/paths.js` and `scripts/watch-local-userscripts.js`.
