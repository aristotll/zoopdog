# Dictionary Data

Dictionary source data lives under `zd-extension/db_src/`.

## What is in `zd-extension/db_src/`

Every entry, with whether it is hand-maintained source, generated, or read by no script. This
was established by searching `scripts/`, `test/`, the `Makefile` and `.github/` for each file
(paths are resolved in `scripts/lib/paths.js`); a file marked "unused" has no reader there.

| Path | Status | Written by | Read by |
| --- | --- | --- | --- |
| `vnedict2.json` | **Source of truth** for the base dictionary (**gitignored since 2026-12-05**: ~16 MB, published as an asset of every GitHub Release; `make fetch-dictionary` restores it). Edited in place by tools, not rebuilt from anything. | `scripts/merge-mdx-nom-into-vnedict2.js` (in-place merge of `mdx_nom.json`), `scripts/merge-vi-entries-into-vnedict2.js` (appends headwords with no entry, [Supplemental Eudic data](#supplemental-eudic-vietnamese-data)); otherwise edited directly | The popup and nom-ruby userscript builders, `scripts/build-extension-vnedict-json.js`, `merge-mdx-nom-into-vnedict2.js`, several tests; `scripts/nom-inspect.js` through the builders |
| `user_nom_entries/` | **Hand-maintained** source: 128 CSV shards under `00/`-`07/` plus `SHARDING.md` (the shard-assignment fixture shared with `book-translator`). | The local-mode popup and the reader server's modals (through `scripts/lib/nom-entries-store.js`), `scripts/migrate-user-nom-entries-to-shards.js` (one-off migration), by hand | Both userscript builders (through `scripts/user-nom-entries.js`), `build-extension-vnedict-json.js`, `watch-local-userscripts.js` (change detection); `nom-inspect.js` through the builders |
| `user_vi_words.csv` | **Hand-maintained** source: our own Vietnamese words and meanings (`vi,meaning`, several meanings joined with `\|`), committed, unlike the base dictionary. | `scripts/add-word.js vi` ([add-words.md](add-words.md)), by hand | `scripts/lib/user-vi-words.js` for the popup userscript builder and `build-extension-vnedict-json.js`, which put them before the base dictionary's rows; `watch-local-userscripts.js` (change detection) |
| `user_nom_order.jsonc` | **Hand-maintained** source: display-order overrides applied last. | By hand, or the local-mode "Set order" modal | `scripts/user-nom-order.js`, used by both userscript builders, `build-extension-vnedict-json.js` and `chunom-standard-layer.js`; `watch-local-userscripts.js` (change detection) |
| `realwords-source.txt` | **Hand-maintained** source of the real-word lexicon used for homophone filtering. | By hand | `scripts/build-realwords-lexicon.js` (`make rebuild-realwords-lexicon`) -> generated `zd-extension/js/realwords.js` |
| `mdx_nom.json` | **Generated, committed** extraction of an external MDX dictionary (not reproducible from this repository alone: it needs the MDX file and `js-mdict`, see [Supplemental MDX data](#supplemental-mdx-data)). | `scripts/extract-mdx-nom-data.js` | `scripts/merge-mdx-nom-into-vnedict2.js` and `scripts/build-nom-userscript.js` (folded into the nom map in memory) |
| `vnedict.txt` | **Legacy source** of the base vocabulary (committed, no longer the source of the shipped dictionary). | By hand historically; not written by any script | `scripts/build-extension-dictionary.js` only |
| `vnedict.json` | **Generated, committed** from `vnedict.txt` by `make rebuild-extension-dict`. A diffable intermediate: no builder or runtime reads it. | `scripts/build-extension-dictionary.js` | Only `test/build-extension-dictionary.test.js`, which checks it still matches a regeneration of `vnedict.txt` (headwords and order) |
| `evdict.txt` | **Unused.** A StarDict-format file with a different schema from `vnedict.txt`; no script, test, Makefile target or workflow reads it (noted as orphaned in the archived `harden-dictionary-data-pipeline` change). | Unknown | Nothing |
| `chunom_standard.json` | **Generated, gitignored** (absent in a fresh clone) from chunom.org; see [chunom-standard.md](chunom-standard.md). | `scripts/import-chunom-standard.js` (`make import-chunom-standard`) | Both userscript builders and `build-extension-vnedict-json.js` (through `scripts/chunom-standard-layer.js`), `watch-local-userscripts.js`, `release-userscripts.js`; folded in memory, never written into `vnedict2.json` |
| `fonts/` | **Local-only input**, gitignored: `NomNaTong-Regular.otf`, embedded by the `-local` nom-ruby build only when the font is not installed on the machine. | Placed by hand | `scripts/build-nom-userscript.js` (not needed when absent: `scripts/userscript/nom-ruby-font.js`) |

No script deletes or moves any of these. `vnedict2.json` and `mdx_nom.json` are not rebuilt from
other inputs in this repository, so do not regenerate them casually. What to do with
`vnedict.json`, `vnedict.txt` and `evdict.txt` is an open decision, tracked under "Giai đoạn 4" in
[the performance and maintainability review](plans/performance-and-maintainability-review-2026-11.md).

## Where `vnedict2.json` lives (not in git)

The file is gitignored and each release (`make release-userscripts`) uploads the current copy as the asset `vnedict2.json`.
A fresh clone and CI run `make fetch-dictionary` (plain HTTPS with `curl`; `gh` only when that fails) before building or testing; an existing local file is
never replaced unless `FORCE=1`, which discards unpublished edits. Fetch pins the upstream GitHub release tag and SHA-256 in
`scripts/fetch-dictionary.js`; it rejects missing or changed asset bytes before writing. To adopt a new release as the baseline,
update both pin fields in that script intentionally. The offline browser fixtures do not need the source file. **Before a machine is wiped, publish a release or the edits
since the last one are lost.** Untracking does not shrink the history already pushed (the last committed copy stays in it); it
stops every further edit from adding ~16 MB. The file holds data derived from third-party dictionaries (see
[Supplemental Eudic data](#supplemental-eudic-vietnamese-data)), and this repository and its releases are public.

### Updating the source dictionary safely

The Vietnamese and MDX importers, and forced fetch, share an exclusive lock on the canonical source path. An import
that reports the dictionary is busy has not written anything; retry after the other writer exits. Imports that make
no changes do not rewrite the source; `--dry-run` only reads it. If a writer was killed and left the
`vnedict2.json.write-lock/` directory, inspect its `owner` PID, confirm there is no active writer, and only then remove
the stale directory manually. CLI exit code 2 with “Dictionary data was saved” means the write committed but lock
cleanup failed; do not repeat the write. Inspect and resolve cleanup separately. A killed writer can leave an empty directory or partial marker; treat these as unknown
until you independently confirm no writer is running. Do not remove a lock while its writer is active. Edits from external tools are not
serialized by this lock. Keep a backup of unpublished edits; a last-moment edit by an external tool can still race the
pre-write check.

Vietnamese supplemental import requires a JSON array of rows with a nonempty string `vn` and an `en` array. It identifies
malformed rows by 1-based index before taking the write lock. Neither normal nor dry-run imports write a partial result
for a malformed file.

## Website runtime dictionary

The website rebuilds its generated grouped dictionary in a dedicated IndexedDB cache. On the first successful online load
this may require downloading the dictionary again. The older `entries` database is left intact; the browser does not need a
manual cache reset to update.

`zd-extension/db_src/vnedict.json` is a regenerated, bug-fixed copy of the legacy
`zd-extension/db_src/vnedict.txt` base vocabulary. It is not read by the
website at runtime (see below) -- it exists as a diffable, testable intermediate. Regenerate it
with:

```sh
make rebuild-extension-dict
```

The website reads the actively maintained `zd-extension/db_src/vnedict2.json` through generated
runtime files. Rebuild after changing the base dictionary, Chu Nom shards, display order or
optional chunom layer, just as you would rerun `make rebuild-userscripts`:

```sh
make rebuild-extension-vnedict-json
```

The target folds in the hand-maintained `zd-extension/db_src/user_nom_entries/` shard store the
same way both userscript builders do -- its renderings lead lower-priority candidates while its
explanations follow the existing glosses -- and then applies `user_nom_order.jsonc` as the
final override. Without that fold an entry added to the shard store reaches the two userscripts
and stays invisible on the website, which reads only this generated file.

Hoisting from `user_nom_order.jsonc` preserves whole source rows. When a preferred rendering
exists only inside a grouped cell (`巴|芭|𠀧|爸`), the build emits a separate exact row ahead of
that untouched group. This guarantees that every surface shows the local preference first.

The target writes compact `zd-extension/js/vnedict.json`, the immutable
`zd-extension/js/vnedict.<sha256>.json`, `zd-extension/js/vnedict.meta.json`, and
`zd-extension/js/vnedict.collisions.json`. The sidecar records the exact JSON byte hash, schema
version, entry count and immutable payload name used to refresh browser IndexedDB. All are
gitignored build output. Releases include the legacy dictionary, sidecar and current immutable
payload, but not the diagnostic collisions report. Retain previously deployed immutable payloads
as described in [build.md](build.md#rebuilding-the-browser-runtime-dictionary).

### Entry identity and normalized-key collisions

`zd-extension/js/vnedict.json` stores one grouped row per normalized lookup key, not one row per
source headword. Grouping is centralized in `scripts/lib/dictionary-identity.js` (its sense-folding
rules in `scripts/lib/sense-redundancy.js`) and shared
between this builder and `scripts/build-popupdict-userscript.js`, so both consumers resolve a
collision like `Ba Lê` (Paris) / `ba lê` (ballet) exactly the same way. A row looks like:

```json
{
  "key": "ba lê",
  "headwords": ["Ba Lê", "ba lê"],
  "en": [
    {"def": "Paris", "pos": ""},
    {"def": "ballet", "pos": "", "headword": "ba lê"}
  ]
}
```

- `key` is the normalized identity (NFC, `vi-VN` lowercase, collapsed whitespace) used for
  lookup; it is never displayed.
- `headwords` is every distinct display form that normalized to `key`, in first-source-occurrence
  order. `headwords[0]` is the primary display form.
- `en` is the ordered set of retained senses. Exact duplicates and supported spelling or
  inflection variants may fold together, while distinct meaning tokens, nonempty parts of
  speech and their display-headword associations must remain represented. A sense carries a
  `headword` field only when it originated from a display form other than `headwords[0]` -- a
  single-headword group (the common case) carries no `headword` field on any sense at all.

`zd-extension/js/vnedict.collisions.json` is a compact, versioned report of every normalized key
with more than one headword (`{schemaVersion, totalKeys, collisionCount, collisions: [{key,
headwordCount, senseCount}]}`) -- counts only, never the definitions themselves, so it is safe to
read by default. The same counts print to the console as `key=headwordCount/senseCount` lines
when `make rebuild-extension-vnedict-json` finds any collisions.

Browsers persist rows via `zd-dictionary-runtime.js`'s coordinator; its metadata schema version
(`ZD_DICTIONARY_METADATA_SCHEMA_VERSION`, currently 2) must match this builder's
`METADATA_SCHEMA_VERSION`. A mismatch (e.g. a browser that still has schema-1, one-row-per-headword
data from before this change) makes the coordinator treat the installed rows as unusable, so it
always performs a full `entries.clear()` + `bulkAdd()` replace rather than mixing old and new row
shapes in the same IndexedDB table.

## Userscripts

```sh
node scripts/build-popupdict-userscript.js
node scripts/build-nom-userscript.js
```

`zoopdog-popupdict.user.js` embeds dictionary data from `zd-extension/db_src/vnedict2.json`,
the `user_nom_entries/` CSV shards, the optional chunom layer and display order, plus shared
word primitives from `zd-extension/js/zd-words.js`. It does not embed pronunciation code.

`zoopdog-nom-ruby.user.js` embeds a compact lookup table built from `vnedict2.json`, the
optional `mdx_nom.json` and chunom layer, and the `user_nom_entries/` shards and order.

Edit the generator or the source data, never the embedded map by hand. The browser
runtime lives in `scripts/userscript/` as real source files — edit it there, not inside
`scripts/build-*.js`, then rebuild.

### Two places for the tone mark ("hoà", "hòa")

Words ending in oa, oe and uy are written with the tone mark on the last vowel ("hoà", "khoẻ", "thuỷ") or on the first
("hòa", "khỏe", "thủy"). They are the same words, but every source has a word under one of the two, and they are two lookup
keys. The last step of all three builds (popup, nom-ruby, website JSON; `scripts/lib/tone-twins.js`) gives each spelling what
the other one has and it lacks, also inside longer terms ("hoà bình"), and adds the spelling no source wrote:

- What a spelling has keeps its order and wording. The other one's Nôm forms come behind its Nôm forms, the meanings behind its
  meanings; a character or a meaning it has already is left out.
- Your own rows lead under both spellings, whichever you wrote them for: display order, then `user_nom_entries/`, and the meanings of
  `user_vi_words.csv`. When both spellings have a row of yours, each shows its own first.
- A `caseSensitive` order row still speaks for its exact spelling only.
- Never after q: "quý" and "quả" have one spelling.

So add a word once, in either spelling. Measured 2026-12-28: 4,990 keys more; `zoopdog-popupdict.user.js` 18.48 to 19.06 MB (gzip 4.17 to
4.30), `zoopdog-nom-ruby.user.js` 1.75 to 1.77 MB, the website's `vnedict.json` 23.64 to 24.36 MB (gzip 4.26 to 4.39).

### Version stamps and auto-update

The public headers carry `@updateURL` and `@downloadURL` pointing at the latest GitHub Release
assets. Userscript managers update only when the published `@version` is greater. Local builds
use a development stamp, while release preflight obtains both previously published versions
from one release and stamps a version newer than either:

- The development stamp uses the build date, `YYYY.MM.DD`; another content change on the same
  date appends a counter (`2026.09.05.1`). The release stamp must exceed published versions.
- A development stamp moves only when the rest of its local file changes. Generated userscripts
  are gitignored; a clean checkout's local stamp is not the authority for release versions.
- Do not edit `@version` by hand in `scripts/userscript/*.runtime.js`; the header holds the
  `__ZOOPDOG_VERSION__` placeholder and the builder fills it in.

A rebuilt public userscript reaches installed copies after it is published as a GitHub Release
asset. To pull it immediately instead of waiting for Tampermonkey's update interval, use its dashboard:
**Utilities → Check for userscript updates**.

## Japanese and old-print character shapes in the popup

Some sources (mostly the MDX data) write a character in its Japanese or old-print shape (戸, 緑, 眞). When a popup entry
also has the standard one (戶 or 户), `build-popupdict-userscript.js` folds the variant into it, so it does not read as a
repeat. Traditional and simplified forms both stay, and a word known only in the variant shape keeps it. The pairs are
`GLYPH_VARIANTS` in `scripts/lib/cjk.js`; `test/popup-glyph-variants.test.js` covers the rule.

## Supplemental MDX data

To regenerate `zd-extension/db_src/mdx_nom.json` from an external MDX dictionary, install
`js-mdict` outside the repository and expose it through `NODE_PATH`:

```sh
tmp=$(mktemp -d /tmp/mdx-extract.XXXXXX)
cd "$tmp" && npm init -y >/dev/null && npm install js-mdict@6.0.6 >/dev/null
NODE_PATH="$tmp/node_modules" node /path/to/zoopdog/scripts/extract-mdx-nom-data.js "/path/to/dict.mdx"
```

The extractor keeps only real Unicode CJK/Nom code points and skips private-use glyphs from
MDX font encodings.

After regenerating, merge before rebuilding:

```sh
node scripts/merge-mdx-nom-into-vnedict2.js
make rebuild-extension-vnedict-json
make rebuild-userscripts
```

## Supplemental Eudic Vietnamese data

The user's phone holds offline MDict dictionaries in the Eudic app (Lạc Việt, the 4-in-1 Anh-Việt/Việt-Anh, mtMdict,
the Vietnamese-English dictionary of 尿片, Prodic business). `book-translator` reads them from the phone's WiFi-transfer
console (no internet needed) and writes the Vietnamese headwords that `vnedict2.json` has no entry for:

```sh
# in ~/mine/book-translator (see docs/research/eudic-offline-mdx/README.md for fetching the .mdx files)
.venv/bin/python scripts/glossary/build_eudic_mdx_words.py vi-en --existing ~/mine/zoopdog/zd-extension/db_src/vnedict2.json --out /tmp/vi_new.json
# here
node scripts/merge-vi-entries-into-vnedict2.js --input /tmp/vi_new.json [--dry-run]
make rebuild-extension-vnedict-json && make rebuild-userscripts
```

Rules: an entry that already exists (same normalized key as `dictionary-identity.js`) is never touched and never gets the
new glosses; new rows go last, so a rerun adds nothing. Only English glosses of headwords with an accented Vietnamese letter
are kept (the dictionaries are two-way: an unaccented headword was English in every sample). A gloss that the grouping
would fold in a way `verifyLossless` refuses is left out (it failed the build once: `bay sà`), so the merge checks each
candidate with the real grouping code first. 2026-12-05: 111,037 rows added to 76,178 (`vnedict2.json` grew from 6.3 MB to 16.1 MB; the
popup userscript built in the test run was 18.3 MB, 16.4 MB minified).

## Vietnamese words of today (Wikipedia)

`mạng xã hội`, `biến đổi khí hậu` and `Tô Lâm` had no entry (2026-12-26). The Vietnamese keyboard of `book-translator` (Rime) takes such words from
Vietnamese Wikipedia; those that have a meaning (the title of the article in the Chinese and English Wikipedia, CC BY-SA 4.0, or a line of
`rime/vietnamese_own_words.txt` there) come here too, so both know the same words:

```sh
# in ~/mine/book-translator (rime/WORKFLOW.md, "Names and words of today, in every language")
.venv/bin/python -m scripts.rime.gen_vn_meanings --out /tmp/vi_today.json
# here
node scripts/merge-vi-entries-into-vnedict2.js --input /tmp/vi_today.json [--dry-run]
make rebuild-extension-vnedict-json && make rebuild-userscripts
```

2026-12-26: 11,502 rows added to 187,215 (`vnedict.json` 23.7 to 25.2 MB, `zoopdog-popupdict.user.js` 18.5 to 19.7 MB). Titles that mislead are left out
(a village sent to its district, a film, a list). A line of Han characters alone is read as the word's
Chữ Nôm (popup, annotator), so a Chinese title stays one only when its characters read as the word's syllables (Tô Lâm 蘇林); a translation
(mạng xã hội 社交網路) follows the English meaning in brackets (`hannom_apart` in the generator; 8,455 of the rows repaired in place, 2026-12-26). The pinned copy of `make fetch-dictionary` has them only after the next release
(`DICTIONARY_SOURCE` in `scripts/fetch-dictionary.js`).

## Hand-maintained Chu Nom entries

`node scripts/add-word.js nom WORD NÔM` adds one, and has the other lists that are kept by hand too: [add-words.md](add-words.md).

Add or correct entries through the `zd-extension/db_src/user_nom_entries/` shard store (see
`SHARDING.md` in that directory) and `user_nom_order.jsonc` — either the popup userscript's
local mode (see [`docs/local-mode.md`](local-mode.md)) or the reader's own modals in the
`book-translator` repo. After a change there, rebuild the userscripts and the website's
runtime dictionary (`make rebuild-userscripts`, `make rebuild-extension-vnedict-json`).

## Common misspellings (`zd-extension/db_src/vi_misspellings.csv`)

`misspelling,correct,confusion` rows ("trung thủy" → "chung thủy"; tr/ch, s/x, d/gi/r, hỏi/ngã, final consonant). The popup and
nom-ruby builds (`scripts/lib/vi-misspellings.js`) and the book-translator reader server (`reader.nom_terms`) give the
misspelling the correct phrase's entry; the popup shows the right headword and says it is a misspelling. Add a row only
when the wrong form is **never** correct running text and has two words or more: "cũng cố" is not one ("cũng cố gắng"), nor
is "chung thành" ("gộp chung thành một"). Letters are never swapped automatically.
