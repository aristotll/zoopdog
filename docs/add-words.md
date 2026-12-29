# Adding words

One command adds a word to any of the lists that are kept by hand, checks it, and writes it the way the list has it:

```sh
node scripts/add-word.js                                    # the lists, what each is for, how many words it has
node scripts/add-word.js vi "trạm sạc" "charging station"   # a word and what it means
node scripts/add-word.js nom "trạm sạc" 站𤑟 "charging station"
node scripts/add-word.js vi --from words.tsv --build        # many, and rebuild what shows them
```

(`npm run add-word -- vi …` is the same.) `--dry-run` only says what would change, `--remove` takes a word out again,
`--build` runs the `make` targets that the list needs; without it the command prints them.

| You want | List | Cells | File (committed) | Seen in |
| --- | --- | --- | --- | --- |
| a Vietnamese word the dictionary lacks, or a meaning of your own | `vi` | word, meaning, more meanings | `zd-extension/db_src/user_vi_words.csv` | popup, website; your meanings stand before the dictionary's |
| the Chữ Nôm of a word | `nom` | word, Nôm, meanings | `zd-extension/db_src/user_nom_entries/` | ruby on pages, popup, website, book-translator's reader and Rime |
| a spelling that is never right | `misspelling` | wrong, right, kind | `zd-extension/db_src/vi_misspellings.csv` | popup and ruby give the right word's entry |
| a syllable the homophone search leaves out | `sound` | syllable | `zd-extension/db_src/realwords-source.txt` | homophones on the website |

Write a word with either tone placement ("hoà" or "hòa"): the builds show it under both
([why and how](dictionary-data.md#two-places-for-the-tone-mark-hoà-hòa)). What each file is and who reads it: [dictionary-data.md](dictionary-data.md). On a page, the local popup's own window adds
Chữ Nôm too ([local-mode.md](local-mode.md)); both write the same shards.

## Many words

A file with one word a line, its cells behind tabs, or a `.csv`; a line that begins with `#` is a note.

```text
# electric cars
trạm sạc	charging station
xe điện	electric car	electric bicycle
```

Every row is checked before anything is written: one bad row (Han characters where a Vietnamese word belongs, a meaning that the
build would fold into another one) and the file stays as it is, with the row named.
Rows are headerless. Cells have fixed positions: an empty required cell must not shift the following
cell into it. Blank lines, comments (including indented comments), and empty trailing optional cells
are allowed. Use actual tabs in TSV and RFC 4180 quoting in CSV. A remove file contains **only**
one headword per row; removal removes the entire personal entry, not just a single sense.
Two rows of one word in `user_vi_words.csv` (written there by hand) become one with the meanings of both; rows that
differ in capitals ("Ba Lê", "ba lê") stay apart.
No source write is attempted until input validation passes; multiple affected shard files are
written separately, so an unexpected disk or permission error is not a multi-file transaction.
Check the source diff before retrying and retain unrelated owners' changes.

Lists of thousands of words from elsewhere do not belong here: add those to the base dictionary with
`scripts/merge-vi-entries-into-vnedict2.js` ([dictionary-data.md](dictionary-data.md#vietnamese-words-of-today-wikipedia)). It
is not in git, so such words reach another computer only with the next release.

## Prioritize a larger list without importing it

Before reviewing meanings, run the **read-only exact source coverage audit**:

```sh
node scripts/audit-word-coverage.js --from candidate-headwords.tsv > /tmp/zoopdog-coverage.json
# For a reproducible comparison against the published baseline:
make fetch-dictionary                 # only when absent, on a disposable clone
node scripts/audit-word-coverage.js --from candidate-headwords.tsv --require-pinned-base
```

The file is UTF-8, headerless, one proposed headword per row (optional positive integer
occurrence count after a tab; CSV is accepted too). Blank lines and `#` comments are ignored.
For example, with actual tabs:

```text
xe điện	12
trạm sạc	7
```

The JSON report has the input file SHA-256, input/unique/duplicate row counts, and
one result per normalized headword, sorted by total occurrence count descending and then
key. NFC, case and whitespace duplicates coalesce; Vietnamese tone differences do not.
Counts sum normalized duplicates, and an omitted count is one. Review high-frequency gaps
first, not raw row count. Each result lists evidence from the exact base headword,
personal Vietnamese definitions, personal Nôm entries, configured exact misspelling
alias and homophone sound list.

* `exact`: headword in at least one of the three inspected dictionary source layers.
  This means an entry exists, **not** all senses, Nôm forms or pronunciations are correct.
* `aliasReview`: no exact inspected headword, but a configured misspelling mapping.
  Inspect its target rather than importing the wrong form; the report does not claim
  that the target resolved in a built dictionary.
* `sourceGap`: no exact entry in the three inspected layers and no alias mapping.
  Optional builders' Nôm sources, the second tone placement the builds add ("hoà" for "hòa") and fuzzy matches
  are outside the inventory; check the actual popup before deciding what to add.
* `unknownBase`: no tracked personal match or alias mapping, and no base asset was
  inspected. Never interpret this as a missing dictionary term. A sound-only match
  is reported separately, not promoted to a definition.

The base report identifies the actual byte SHA-256 and expected release tag/digest:
`pinned` (exact bytes), `local-unpinned` (e.g. unpublished local updates), or
`missing`. `--require-pinned-base` fails on either non-pinned state, never fetches
or replaces anything. Missing tracked layers or a missing shard fail rather than
masquerading as a smaller vocabulary. Save a report alongside the input provenance
and the three checked Git refs (not in this public repository if private); compare
the same input and base digest before/after. The audit is not a semantic, real
engine, native keyboard or installed-phone test.

Use the resulting shortlist as a review queue for verified glosses/attested Nôm.
Record source revision, licence and attribution. For Vietnamese vocabulary meant
for all three repositories, use Book Translator's canonical `b add-word vi` batch
workflow, preflight first. A candidate list is **not** an import TSV of definitions.
The report never writes a source file, rebuilds, uses a provider or publishes a
release.

## Look at the result

```sh
make nom-popup TERM='trạm sạc'       # the popup's entry
make nom-annotate TEXT='trạm sạc ở đây'   # the ruby on a page
```

Both render from the sources, no build and no browser. The committed lists are enough for that, but the base dictionary has to
be there (`make fetch-dictionary`, once per clone). The watcher (`make rebuild-cycle-local-userscripts`) sees a change in the
first three lists and rebuilds the (Local) userscripts by itself; Stay on the phone and a published build get the word with the next
`make release-userscripts`.

## The same word in the other repositories

`b add-word vi "trạm sạc" "charging station" 充電站` in book-translator puts a Vietnamese word into its Rime keyboard, here, and into
online-dict's "My words" at once. It runs this command for the part that is here. See `docs/add-words.md` there.

### One word, three distinct jobs

| Need | Canonical owner | Verify |
| --- | --- | --- |
| Type an input code, candidate or name on Hamster/Squirrel | book-translator, `b add-word` / `rime/WORKFLOW.md` | Rime schema/typing tests; compiled schema and device are separate checks |
| Add a personal definition for lookup on online-dict | online-dict, its own `docs/add-words.md` | Local My words lookup, no provider traffic needed for a fixture |
| Read the same Vietnamese term, Nôm ruby, or popup gloss in Zoopdog | This repository's `add-word.js` and committed source lists | `make nom-popup` and `make nom-annotate`; website and userscript build |

A Chinese translation alone is **not** proof of a Vietnamese word's Nôm spelling.
Use `vi` for a translation (e.g. a supplied English gloss with Chinese gloss in parentheses)
and `nom` only for attested Chữ Nôm forms. Use `user_nom_order.jsonc` only for a preference
among legitimate renderings, not as a substitute for adding missing terms. Preserve NFC,
diacritics, source display spellings and true homonyms; keys collapse case and whitespace but
do not remove Vietnamese tones. The shard hash must follow
[SHARDING.md](../zd-extension/db_src/user_nom_entries/SHARDING.md), not the reader's richer key.

book-translator's reader writes the same shards. Both sides hold the directory `user_nom_entries/.write-lock` during a
write (`scripts/lib/nom-entries-lock.js`; there `nom_sources.shard_write_lock`), so neither drops a word the other just
saved. It waits 5 s at most, and takes over a lock older than a minute. Change the name or the times in both repositories.
Personal glosses can be added to existing keys; exact duplicates are folded, while different
senses must survive. Always inspect the real merger's result.

### Low-risk cloud verification

Use a fresh cloud checkout of the live owner branch, checking whether the latest Duet branch
is already an ancestor. Pull the other two repositories before a coordinated change. No
running Mac, phone, personal word collection, provider credentials, release, or paid CI is
necessary for these fixture checks:

```sh
node --version                         # Node 24, see .nvmrc
node scripts/add-word.js               # inventory, read-only
node --test test/add-word.test.js      # synthetic base + all 128 temporary shards
node --test test/user-nom-entries-shards.test.js test/user-nom-order.test.js
node --test test/dictionary-identity.test.js test/build-extension-dictionary.test.js
git status --short
```

The add-word fixture exercises the actual CLI entry function and the actual website and
popup builders using temporary source files; it does not edit the checked-out dictionary.
It tests idempotence, rejection of invalid batches, retention of definitions and precedence.
It does not test a real installed Rime keyboard. For a full source-integrated check in a
disposable checkout, use the pinned base and dependencies:

```sh
npm ci
make fetch-dictionary                 # do not FORCE=1: never overwrite unpublished data
node scripts/add-word.js vi "trạm sạc" "charging station" --dry-run
make nom-popup TERM='trạm sạc'         # reads this checkout's data, not an installed phone
make nom-annotate TEXT='trạm sạc ở đây'
make verify
```

If the base asset is not available, the fixture tests still run offline, but the add-word
command warns that it cannot compare against base definitions; a successful dry run alone
is not evidence that the complete source builds. Never add then remove a sample in a shared
checkout: it could remove a pre-existing personal entry. For a mutation test use disposable
fixtures only and report which checks passed or were blocked. A source commit is not a
release; rebuilding locally does not update the owner's phone. Avoid generating repeated
large payloads or copying the base dictionary to the Mac merely to run tests.

### Provenance before importing a batch

For each batch record in the change notes: original source URL or supplied text, fixed
revision/date, source licence, attribution requirements, normalization and excluded rows,
and counts of intended additions/unchanged/rejected items after preflight. Audit an initial
sample for wrong sense, mistaken Nôm, names, and duplicate spellings. Do not blindly copy
commercial offline dictionary content, private exports or personal terms into this public
repo or a release. For a public bulk delta use the documented base importer only when the
licence explicitly permits redistribution and its conditions (including attribution/share
alike, where applicable) are met. Otherwise keep it private and local. A frequency list
with no definitions is a typing/coverage proposal, not a dictionary.

## Open word lists

Checked 2026-12-26. Read a licence again before a list is published with the userscripts: they are given to everybody.

| List | What | Licence |
| --- | --- | --- |
| [duyet/vietnamese-wordlist](https://github.com/duyet/vietnamese-wordlist) | 11,000 to 74,000 words and phrases, no meanings (`Viet74K.txt`) | GPL-2.0 |
| [undertheseanlp/dictionary](https://github.com/undertheseanlp/dictionary) | Vietnamese dictionary data of the underthesea toolkit | GPL-3.0 |
| [Hunspell vi_VN](https://chromium.googlesource.com/chromium/deps/hunspell_dictionaries/+/refs/heads/main/README_vi_VN.txt) | syllables for spell checking (Hồ Ngọc Đức), for `sound` | GPL |
| [kaikki.org, Vietnamese](https://kaikki.org/dictionary/Vietnamese/) | the Vietnamese words of the English Wiktionary with meanings, JSON lines | Wiktionary's: CC BY-SA 4.0 and GFDL |
| Vietnamese Wikipedia | titles with their Chinese and English ones; already used (`gen_vn_meanings` in book-translator) | CC BY-SA 4.0 |

A list without meanings is of use here for `sound` only: an entry that explains nothing is left out.
