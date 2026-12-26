---
name: add-words
description: Use when the user wants to add, correct or remove a word in zoopdog - a Vietnamese word or meaning the popup or website lacks, the Chữ Nôm of a word, a common misspelling, a syllable of the homophone search - one word or a whole file.
---

# Add words to zoopdog

Everything goes through one command; never edit the shards, CSVs or `vnedict2.json` by hand. Reference: `docs/add-words.md`.

1. **Which list?** `node scripts/add-word.js` prints them. A meaning → `vi`; characters → `nom`; a wrong spelling → `misspelling`; one
   syllable for homophones → `sound`. A word with both meaning and characters needs only `nom WORD NÔM MEANING`.
   A Vietnamese word that should be **typed** too goes in from book-translator (`b add-word vi …`, its skill `add-words`): it adds the word here as well.
2. **Look first:** `make nom-popup TERM='…'`. What is there already needs nothing. A new clone: `make fetch-dictionary` once.
3. **Add:** `node scripts/add-word.js vi "trạm sạc" "charging station"`. Many: `--from FILE` (a word a line, cells behind tabs, or `.csv`), first
   with `--dry-run`, and show the user the count and anything it refused.
   Do not invent characters or meanings: take the user's, or a source you name.
4. **Prove it:** `make nom-popup TERM='…'` shows the entry, for `nom` also `make nom-annotate TEXT='…'`. Then `--build` (or the printed `make`
   targets), and look for the word in `zd-extension/js/vnedict.json`.
5. **Check and commit:** `node --test test/add-word.test.js` and `make verify`. Commit the list, not the built userscripts (gitignored). Never
   `git checkout`/`git stash` anything under `zd-extension/db_src/user_nom_entries/`: the user adds entries while you work.
6. Say where the word is seen now and what still needs a step (the watcher or `make rebuild-userscripts` on the Mac, a release for the phone).

A test word goes out again with `--remove`; `git diff zd-extension/db_src` must then be empty.

**A new kind of list** is an entry of `LISTS` in `scripts/add-word.js` (use, cells, make targets, count, run) with a test in
`test/add-word.test.js`, a row in `docs/add-words.md`, and its file in `scripts/lib/paths.js` and `scripts/watch-local-userscripts.js`.
