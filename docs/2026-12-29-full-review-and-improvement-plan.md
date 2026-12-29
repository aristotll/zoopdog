# Full review and improvement plan (2026-12-29)

Base: `b79d1ba` (`claude/blissful-fermat-mzmlon`, the owner's newest branch; `master` is of 2 December). Sister plans with the same name in
`book-translator` and `online-dict`. The site, the Workspace, the userscripts and the build scripts were read; findings were run with Node 24 and
jsdom. "Traced" means followed in the code and not run. **P2** gives a wrong result in ordinary use, **P3** is small. No P1 was found.
"Done" in the last column means built with a test on the branch `claude/full-review-improvements-4rvtk2`.

| # | Pri | Where | What is wrong, and how it shows | Fix | Status |
|---|---|---|---|---|---|
| Z1 | P2 | the three dictionary builders, `scripts/lib/text.js:46` | hoà and hòa, thuỷ and thủy, khoẻ and khỏe are separate entries: "hoà bình" has no "peace", 343 words lose their English in the new spelling, 116 of the owner's own Nôm entries miss the other one | Last build step: each spelling gets what its twin has; the owner's rows lead; never shift after q | Done |
| Z2 | P2 | `scripts/userscript/nom-ruby-lifecycle.js:23`, `nom-ruby-scan.js:169` | After Google Translate, turning Nôm off writes the word "null" into the page | Unwrap every child that is not a reading; drop a ruby whose text was replaced | Done |
| Z3 | P2 | `scripts/userscript/nom-ruby.runtime.js:107,227` | Pages built from web components: every removed part is kept in memory and scanned again | Drop roots that left the page | Done |
| Z4 | P2 | `scripts/userscript/popup-nom-review.js:457,653` | Escape removes the caret in every editor on every site | Act only while the bar shows | Done |
| Z5 | P2 | `popup-nom-review.js:562` | The marked term can hold the readings: "kinh tế經濟 tốt" (iPhone likely; not run in Safari) | Leave the readings out | Done |
| Z6 | P2 | `popup-nom-review.js:510` | The saved context is the start of the paragraph, not the text around the word | Cut around the selection | Done |
| Z7 | P2 | `zd-extension/js/zd-pron-core.js:92` | Wrong sound for yết, yếm, uyên, giếng, giêng, gìn | yê is iê; uyên has a glide; no glide in giêng and gin | Done |
| Z8 | P2 | `nom-ruby-scan.js:213`, `cjk-ruby.runtime.js:76` | Readings are put inside SVG text (chart labels), where a browser draws nothing | Leave SVG and MathML alone | Done |
| Z9 | P2 | `zd-extension/js/zd-words.js:17`, `zd-nom-match.js:14` | A dash at the edge belongs to the word: "-bạn đi đâu" finds nothing, "Hà Nội-Huế" has no readings after the dash | A dash counts only between letters; then try the parts | Done |
| Z10 | P3 | `zd-pron-core.js:208` | 1005 is read "một nghìn không trăm năm" | "không trăm linh năm" | Done |
| Z11 | P3 | `scripts/add-word.js:83` | Two rows for one word: the next added word deletes the first one's meanings | Join them on reading | Done |
| Z12 | P3 | `scripts/lib/nom-entries-store.js:173` | No lock between `add-word` and the reader server on the Nôm lists (traced) | One lock both sides keep | Done in both repositories (`.write-lock` in the list folder) |
| Z13 | P3 | `popup-nom-review.js:571` | The same words selected again do not show the bar | Forget the dismissal when the selection ends | Done |
| Z14 | P3 | `zd-nom-match.js:14` | Ðà Nẵng with the look-alike capital gets a reading for "à" | Read Ð as Đ | Done |
| Z15 | P3 | `scripts/userscript/local-selection.js:60` | The local build copies the whole selection at each step of a drag (traced) | Only when it holds readings | Done |
| Z16 | P3 | `scripts/userscript/popup-targets.js:34` | The popup acts inside some editors (traced) | `isContentEditable` | Done |
| Z17 | P3 | checks | The checks on the untouched code | See "Checks" | Done |

## The second look, and what is left

The whole difference was read again after building. One fault was found and corrected: two programs that waited for an abandoned lock of the Nôm lists could
take each other's new lock away. The builds grew by 3.1% (popup), 1.3% (Nôm readings) and 3.0% (site), which is the second spelling of Z1.

Left: three questions still use the browser's own dialog (`local-modal.js`, `local-selection-bar.js`, the fallback in `popup-nom-review.js`); some
misspellings in the word list of real words.

## Checked and found right

Escaping of dictionary and page text, the transport to the Mac server, release order and locks, atomic writes, the chunom.org layer, Workspace import
and reset.

## What was not read

The browser test scripts (`browser-*.js`, `stay-webkit.js`), `quality-metrics.js`, most stylesheets, `pronguide.pug`. Nothing was tried in Safari, Stay or
Chrome.
