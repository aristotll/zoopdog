# New style ideas (2026-12-30)

Owner: "brainstorm new styles". **All four were built the same day** ("always building all"): what they do now is in
[page-words.md](page-words.md). The text below is the ideas as they were written, before the code. All 14 ideas of the three repositories, ranked, with the sources, are in
book-translator's `docs/2026-12-30-new-style-ideas.md`. These four are this repository's. The pictures are drawn with made-up text in WebKit, not screenshots.

What exists here (Classic, Standard and Board counted): 26 Looks, 15 popup styles, 10 tile styles, 9 phone popup layouts, and the phone's **Page annotations** (All, Kana,
Jyutping, Hán–Nôm, Reveal on tap, Off). They dress the popup and the site. How the page itself is annotated has changed least, so all four ideas are there.

| # | Idea | What it changes | Size | The catch |
|---|---|---|---|---|
| 1 | **Fade as you learn** | A reading shows only the first time, or the first three times, a word is met on the page. A tap brings it back | S | Counting is not knowing |
| 2 | **Borrowed Words** | Vietnamese words from Chinese are red and carry their characters; native words stay bare | M | Telling them apart |
| 6 | **Kept Notes** | A word you looked up keeps its short meaning under it until you leave the page | M | Moves the host page's lines |
| 10 | **Side Notes** | Reading and meaning in two tiny lines beside the word, inside the line | M | Fewer words on a line |

## 1. Fade as you learn (the pick)

Picture: `1-fade-as-you-learn.png`. Two more choices in **Page annotations**: **First time only** and **First three times**.

- In a Vietnamese text of 2,157 words (`docs/looks.md`), 1,488 readings become 443 (30%) with "first time only". Measured with the reader's annotator:
  book-translator, `docs/research/first-time-readings/`.
- The key is the word and its reading together, so a word read in another way is annotated again.
- Both ruby scripts annotate in slices and again when the page changes, so the count goes by the word's place on the page, not by the order of the work. A word
  whose first place is removed gives its reading to the next one.
- Page annotations exist only in the phone popup today; the computer needs a place for the choice.

## 2. Borrowed Words

Picture: `7-borrowed-words.png`.

- The rule: a word is borrowed when each of its characters has the word's syllable as a Hán Việt reading. The reader builds such an index from `vnedict2.json`
  (`scripts/glossary/hanviet_zoopdog.py`). That file is not in git, so the rule was **not tried** here; the red words of the picture were marked by hand.
- Old loans that no longer look Chinese (`buồng` for 房) count as native. Say so in the setting's text.
- The colour needs a second sign for those who do not see it: the characters are that sign, because native words carry none.

## 6. Kept Notes

Picture: `3-side-notes-and-kept-notes.png`. Inline Gloss puts one card after the paragraph and Lookup Trail keeps a list in the popup; both leave the word itself
bare. Here the first sense, cut to about three words, stays under the word, on every place it stands. Kept in the page only, as Lookup Trail is, never stored.

## 10. Side Notes

The same picture. The form is 割注 / 双行夹注 of old books. CSS has nothing for it, so it is an inline block of two small lines after the word. The page's
line height stays as it was, where ruby pushes lines apart; the price is the width. The word and its note must stay on one line, and long pages have to be measured
as the ruby scripts were (`docs/2026-12-24-ruby-performance-plan.md`).

## Not looked at

Real pages, Stay on an iPhone, and the host pages' own layouts.
