# Validating Chu Nom results locally

## Rule: never troubleshoot with `grep` alone

The dictionary is layered (`vnedict2.json` -> `mdx_nom.json` -> hand-maintained
`user_nom_entries/` shards -> `user_nom_order.jsonc` display-order overrides) and a term's
final rendering depends on which of possibly several genuine, independently-curated entries the
matching/segmentation algorithm actually picks -- `grep` can show a row exists, never which row
wins or why. This has cost real debugging time twice now:

- The missing-word-character-class bug this file's intro describes (`ý` could never start a
  match) -- only found by grepping three separate sources by hand.
- A "mới có duyên" mis-rendering (`買固沿` instead of `買固緣`) that looked like a single
  ambiguous word picking the wrong candidate. `grep`-ing `user_nom_entries/*.csv` for the
  phrase found nothing, because the shards are nested (`user_nom_entries/05/00.csv`, not a flat
  glob) -- the real cause was **two separate, equally legitimate, hand-curated entries**
  (`mới có,買固,NEW` and `có duyên,固緣,predestined`) whose word ranges overlap, and only
  running the actual matcher (`node scripts/nom-inspect.js annotate "mới có duyên"`) surfaced
  both rows and which one the walk was choosing.

Always reach for `scripts/nom-inspect.js` (or `buildFullNomMap()`/`zdCreateNomMatcher`
programmatically, per "Programmatic use" below) instead of grepping dictionary sources -- it is
the same code the real userscript runs, so its answer can never drift from reality the way a
manual read of raw JSON/CSV can.

Before this tool existed, checking whether a word would get a Chu Nom ruby annotation, or
what the popup dictionary would show for it, meant `grep`-ing dictionary sources and guessing
at the matcher's behaviour by hand. That approach missed real bugs: a single precomposed
codepoint (`ý`) was silently missing from the nom-ruby userscript's word-character class for
an unknown length of time, which meant that specific word could never start a match -- the
sentence containing it looked fine on every other word, and only manual `grep` across three
different dictionary sources (`vnedict2.json`, `mdx_nom.json`, the hand-maintained shards)
eventually found the actual class definition to blame.

`scripts/nom-inspect.js` and its underlying engine module close that gap: they run the exact
same code path the generated userscripts run, against the exact same dictionary sources, so a
local answer can never drift from what installing a rebuilt userscript in a browser would show.

## What it reuses, not reimplements

- `zd-extension/js/zd-nom-match.js` -- the Chu Nom word-level matching engine. It is the single
  source of truth: `scripts/build-nom-userscript.js` inlines this file's source ahead of
  `scripts/userscript/nom-ruby.runtime.js` when it builds the userscript (the same pattern
  `zd-extension/js/zd-words.js` already uses for the popup userscript -- see
  [`docs/build.md`](build.md)), and `scripts/nom-inspect.js` (or a test) can `require()` the
  same file directly under Node. There is exactly one implementation of "does this text match
  this dictionary", never a second copy that could quietly diverge.
- `buildFullNomMap()` (exported from `scripts/build-nom-userscript.js`) -- the same
  base-dictionary + MDX + hand-maintained-entries + display-order merge pipeline `main()` runs
  before writing `zoopdog-nom-ruby.user.js`.
- `buildFullDictionary()` (exported from `scripts/build-popupdict-userscript.js`) -- the same
  merge pipeline behind `zoopdog-popupdict.user.js`.

## CLI

```sh
node scripts/nom-inspect.js annotate "những ý tưởng điên rồ"
node scripts/nom-inspect.js popup "ý"
```

Or through the Makefile:

```sh
make nom-annotate TEXT="những ý tưởng điên rồ"
make nom-popup TERM="ý"
```

`annotate` prints every span the nom-ruby userscript would wrap in a `<ruby>` element, left to
right, each with the candidate that would render (the first one) and the rest that would only
show up in the ruby's `title` tooltip -- this is also where to check *candidate order*
(`user_nom_order.jsonc` overrides, hand-maintained-entry preference, and so on all apply before
this prints, exactly as they do for a real build):

```
$ make nom-annotate TEXT="những ý tưởng điên rồ"
Text: những ý tưởng điên rồ
  [0..5) "những" -> 仍 (other candidates: 忍)
  [6..13) "ý tưởng" -> 意想
  [14..21) "điên rồ" -> 癲𤸭
```

`popup` prints what the popup dictionary would show for one headword: its normalized lookup
key, the stored headword spelling, and every definition in display order (Chu Nom renderings
are always grouped first -- see `isCjkDefinition` in `build-popupdict-userscript.js`):

```
$ make nom-popup TERM="ý"
Key: ý
Headword: ý
Definitions (in display order):
  1. 意|薏|🇮🇹
  2. opinion, mind, position, thought, idea
  3. Italy
```

An unmatched word or term prints a clear "no match" / "no entry" line instead of silence, so a
missing result is never confused with a slow terminal or a hung command.

## What counts as a word

The same rules hold for the ruby (`zd-nom-match.js`) and the popup, the website and the Workspace (`zd-words.js`):

- A dash belongs to a word only between two of its letters. "-bạn đi đâu", "bạn- đi" and "bạn - tôi" are read as bạn.
- An entry with a hyphen wins ("Mỹ-Việt"). Without one the parts are words of their own: "Hà Nội-Huế" has readings on Hà Nội and
  on Huế, and the popup shows the part under the pointer (`zdDashFallback`; the (Local) build asks the server again for the part).
  The ruby also reads "kinh-tế", as older books write it, with the entry of "kinh tế".
- Ð (U+00D0), which looks like Đ (U+0110) and stands for it on old pages, is read as Đ.
- Text in SVG and MathML gets no ruby: a browser draws no HTML there, so the word itself would vanish.

## Programmatic use

`scripts/nom-inspect.js` also exports `annotate(text, options)` and `popupLookup(term)` for use
from another script or a test:

```js
const {annotate, popupLookup} = require('./scripts/nom-inspect');

annotate('những ý tưởng điên rồ');
// => {text: '...', spans: [{index, length, text, nom, candidates}, ...]}

popupLookup('ý');
// => {key: 'ý', vn: 'ý', definitions: [{def, pos}, ...]} or null
```

`test/zd-nom-match.test.js` unit-tests the matching engine itself (term-index lookups, ASCII-term
policy, and a regression test for the missing-word-character-class bug above).
`test/nom-inspect.test.js` exercises the CLI and its formatting against the real repository
dictionaries, so both files change together whenever the merge pipelines they call change.
