# Chữ Nôm and CJK ruby: performance, fault tolerance and browser compatibility (2026-12-24)

Review of nom-ruby, cjk-ruby and the book-translator reader. **Implemented the same day; see [Result](#result).** The findings and the plan
below describe the code before that. Measured in Chromium 151 and the Mac's
own WebKit on about 25,000 characters of real chapter text. The scripts and their limits are in
`~/mine/book-translator/docs/research/ruby-performance/`.

## Result

Open: the check on the iPhone in Stay (step 3.2). The release that brings these changes to the phone is `userscripts-v2026.12.24`.

Longest freeze in ms, about 25,000 characters. "Before" is the review; "after" is the median of five runs of the finished builds, with the
slowest run in brackets. Measure on a quiet machine: with a load of 30 the same builds gave up to three times as much.

| Page | Chromium before | after | WebKit before | after |
| --- | --- | --- | --- | --- |
| cjk-ruby, Chinese | 82 | 9 (12) | 51 | 16 (18) |
| cjk-ruby, Japanese | 200 | 32 (36) | 129 | 20 (30) |
| cjk-ruby, one long paragraph | 93 (script only) | 88 (99) | 129 (script only) | 70 (76) |
| nom-ruby, release | 75-134 | 58 (71) | not recorded | 85 (97) |
| nom-ruby, local | 178-322 | 65 (72) | not recorded | 79 (93) |

- **F1-F5 are fixed.** `make check-ruby-browsers` runs them in both engines, `test/ruby-page-changes.test.js` in jsdom; run against
  the old code, the removed-text, moved-text, shadow-DOM and Reddit cases fail.
- **The local nom-ruby script went from 16 MB to 1.8 MB** and its heap from 23 to 8 MB, the same as the release build.
- **All freezes are under 100 ms in both engines.** WebKit needed two more changes than Chromium: it runs several zero-delay timers before it
  draws once, so a slice now waits 16 ms (`ZD_FRAME_MS`) and the first use of the Nôm font no longer lands in the same freeze as the start.
- **cjk-ruby's mutation records: 18,726 to 2,034 on the Chinese page, 1,810 or fewer on the Japanese one.** The Chinese page misses the target of
  2,000 by 34 and cannot reach it: it has 1,017 text nodes, and each needs one text change and one insertion. Jyutping and cached labels are
  now in the `<rt>` before it is inserted, so they cause no record and no second layout.
- **A slice also ends after 250 words** (`ZD_SLICE_WORDS`): the script's 12 ms were kept, but the browser then laid out 2,000 rubies at once.
  Spreading that work means a long page is finished later: 1.4 s instead of 0.4 for the Nôm page in Chromium, top of the page first.
- **P1 was solved differently.** Instead of embedding the rare characters, both builds use the installed font and otherwise take single pieces of
  HanaMin from jsDelivr (`nom-ruby-font.js`). The local build embeds the font only when it is not installed.
- **P5 is limited to browsers with scroll anchoring.** In WebKit the text jumped by up to 330 px on scrolling up, so Safari keeps the full
  layout. Chromium: 11-29 ms instead of about 240 for a font-size change; permalinks and find-in-page land correctly.

## What was wrong

| # | Finding | Evidence |
| --- | --- | --- |
| F1 | The release nom-ruby build never gets its Nôm font | GitHub's release download has no `Access-Control-Allow-Origin`; Chromium: "blocked by CORS policy". Rare characters depend on the device's own fonts |
| F2 | cjk-ruby annotates nothing inside shadow DOM | 0 rubies in both engines (nom-ruby: 3). `scanTextNodes` returns when `documentElement.contains(node)` is false, which is always so in a shadow tree. Its stylesheet is not added there either |
| F3 | When a page removes its own text node, the annotated words stay on screen | Both scripts, both engines, still there after 7 s. cjk ignores `removedNodes`; nom queues the node, then `refreshChangedNode` returns because its text is unchanged |
| F4 | nom-ruby fights forever with a page that restores its text | 367 rewrites in 6 s, still going at the end, with the text shown twice when sampled. cjk-ruby gave up after 6 |
| F5 | The Reddit fix does not work in WebKit | WebKit rejects `display: ruby` and `ruby-text`, so the reading is flattened. `display: revert !important` works in both engines. cjk-ruby has the same rule |
| P1 | The local nom-ruby script is 16 MB, of which 14.5 MB is the font | Paid in every page and frame. Chromium, four runs: longest freeze 178-322 ms (release build 75-134), heap about 23 MB (release 8) |
| P2 | cjk-ruby scans the whole page without a pause | Japanese page (10,893 rubies): 200 ms freeze in Chromium, 129 ms in WebKit |
| P3 | cjk-ruby slows down on one long text node | The same Chinese text in one paragraph: 93 ms instead of 18. `findMatch` searches the whole remaining text again for each word |
| P4 | cjk-ruby inserts word by word | About 18,700 mutation records for 3,121 rubies; nom-ruby made 560 for 3,615 by inserting one fragment per text node. Every other observer on the page pays for these |
| P5 | The reader lays out the whole chapter at once | 177 paragraphs, 12,570 elements: first layout 161 ms (Chromium), 122 ms (WebKit). With `content-visibility: auto`: 2 and 24 ms. Font-size change: 104 to 3, and 75 to 15 ms |

## Plan

### Step 1: show the right thing (small changes)

1. **F5** Use `display: revert !important` in both Reddit fixes.
2. **F3** Treat a disconnected source node as removed: drop what was inserted for it, unless the node was only moved. Same rule in both scripts.
3. **F2** Replace the `contains` test with `isConnected`, let a `ShadowRoot` through, and add the stylesheet to each root.
4. **F4** Give nom-ruby cjk-ruby's rewrite limit (`isFrozen`), including its exception for text that only grows, so streamed chat answers still work.
5. **F1** Serve the font as WOFF2 pieces with `unicode-range` from a host that sends CORS headers, with `local('Nom Na Tong')` first.
   All needed characters together are 4.6 MB, and a page loads only the pieces it uses. Check the font's licence before publishing pieces.

Done when: each case is a test that fails today, and passes in both engines.

### Step 2: remove the freezes

1. **P1** Embed only the rare characters in the local build. The 6,686 supplementary-plane characters are 1.5 MB as WOFF2, about 2 MB
   embedded instead of 14.5. Before switching, list the ordinary-plane characters that macOS and iOS lack and add them.
2. **P2** Give cjk-ruby nom-ruby's 12 ms scan slices, moved into one shared file, with on-screen text first.
3. **P3, P4** Find all words of a text node in one pass and insert them as one fragment, as nom-ruby's `wrapMatches` does.
4. **P5** Add `content-visibility: auto` with `contain-intrinsic-size: auto` to `.para`. The risk is scroll-to-playing: heights off screen are
   estimates. Test following, permalinks, chapter change and find-in-page before keeping it.

Done when: no freeze over 100 ms on these pages, local nom-ruby within 20% of the release build, cjk under 2,000 mutation records.

### Step 3: keep it that way

1. Add the WebKit runner to zoopdog as a make target, with the five fault cases, so Safari problems show up without a phone.
2. Then check on the iPhone in Stay: Reddit, a shadow-DOM page and rare Nôm characters.
3. From reading the code, not measured: drop detached labels from cjk-ruby's queue (they stay in memory while requests fail), write
   its status attribute only when it changes, and limit `Annotators._cache` in book-translator, which keeps old entries after every Nôm edit.

## Leave alone

- **The server.** A cached chapter takes 24-49 ms and a cold one 155-295 ms; annotating 93 cached Vietnamese lines takes 2 ms. Responses can already be gzipped.
- **The Nôm matcher.** Both engines finish the 25,000-character page in well under half a second, DOM work included.
- **The `:has()` line-height rules, and discarding cjk-ruby's own mutation records.** Removing either made no clear difference.
- **`requestIdleCallback`.** Safari lacks it, and nom-ruby already falls back to a timer.
