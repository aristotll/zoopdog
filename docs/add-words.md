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

What each file is and who reads it: [dictionary-data.md](dictionary-data.md). On a page, the local popup's own window adds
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

Lists of thousands of words from elsewhere do not belong here: add those to the base dictionary with
`scripts/merge-vi-entries-into-vnedict2.js` ([dictionary-data.md](dictionary-data.md#vietnamese-words-of-today-wikipedia)). It
is not in git, so such words reach another computer only with the next release.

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
