# Page readings, Borrowed words, Page notes: chữ ở lại trên trang

Sáu lựa chọn trong **Appearance** của thẻ từ điển (cả hai userscript, chuột và cảm ứng). Lúc đầu tất cả dùng cách hiển thị gốc và trang
không đổi gì. Trình quản lý script nhớ lựa chọn cho mọi trang.

| Lựa chọn | Trang trông thế nào |
| --- | --- |
| **Page readings** | *Always*: như trước. *First time only*: âm đọc hoặc chữ Nôm chỉ hiện ở lần đầu một từ có trên trang. *First three times*: ba lần đầu. Tính từ đầu trang xuống; mỗi trang tính lại từ đầu. *First in each paragraph*: mỗi đoạn (hoặc mục danh sách/ô bảng) tính lại từ đầu. *Only words seen once*: chỉ giữ âm đọc của từ + cách đọc xuất hiện đúng một lần; không có nghĩa là đã học thuộc từ. Muốn xem lại, tra từ đó hoặc dùng Reveal on tap trên điện thoại. |
| **Reading placement** | *Above the word (original)* giữ ruby trên/dưới như cũ. *Inline brackets* đặt âm đọc trong ngoặc cùng dòng (ví dụ: 日本 (にほん) (jat6 bun2)); kết hợp độc lập với Page readings, Borrowed words và tùy chọn ẩn âm đọc trên điện thoại. |
| **Borrowed words** | Từ gốc Hán màu đỏ, giữ chữ ở trên; từ thuần Việt không còn chữ. Khoảng 1 từ đỏ trong 160 là sai, khoảng 1 từ gốc Hán trong 25 bị bỏ sót (mẫu 300 từ). *In characters, spelling above*: từ gốc Hán viết bằng chữ ngay trên dòng, cách viết quốc ngữ nhỏ ở trên; từ thuần Việt giữ nguyên. |
| **Page notes** | Bấm hoặc chạm một từ thì nghĩa ngắn của nó ở lại cho đến khi rời trang: *Under the word* (dưới từ), *Beside the word* (hai dòng nhỏ cạnh từ, kiểu 割注), hoặc ba kiểu sổ đọc mới: *Page folio*, *Word register*, *Recall deck*. Sổ giữ mỗi vị trí đã tra, giới hạn 48, không lưu qua tải lại. Chọn *Off* để bỏ hết. Rê chuột không để lại ghi chú. |
| **Tone line** | *Under the word*: dưới mỗi từ có âm đọc là một nét vẽ độ cao của giọng (thanh điệu tiếng Việt theo giọng Hà Nội, tiếng Quảng theo Jyutping). |
| **Sentence strip** | Trỏ vào một từ thì cả câu hiện ở mép cửa sổ, từng từ với chữ và nghĩa ngắn. Dải đứng yên khi chuột đi dọc câu; ✕ hoặc Escape để đóng. |

Chữ trong ghi chú do CSS vẽ, không nằm trong văn bản của trang: sao chép và tìm kiếm vẫn chỉ thấy câu gốc. Liên kết,
nút và mã nguồn không có ghi chú.

## For maintainers

- `scripts/userscript/popup-page-words.js` and `.css`. One hidden marker on `<html>`
  (`#zoopdog-userscript-page-words`, only once a choice was made) carries the choices; every rule hangs on it.
- **Page readings** sets `data-zd-met="1|2|3"` on the rubies of nom-ruby and cjk-ruby, counted down the page and
  counted again 0.2 s after a child, text, title or explicit hidden-state change. Switching density re-counts immediately; paragraphs use the nearest semantic block, a div as fallback, or the document otherwise. Words in explicit `[hidden]` or `[aria-hidden="true"]` subtrees and the popup do not take occurrences. CSS-only visibility and viewport visibility are not measured. The overlay mode (zhihu.com) and shadow roots are not covered. Density marks are removed when Always is restored.
- **Reading placement** is CSS-only; real base text and ruby nodes are unchanged. Both nested CJK readings are treated together. Hiding controls still win over inline placement; explicit Reveal on tap bypasses the density filter (not other annotation filters). The original CJK host line-height safety rule remains, so inline placement does not promise a tighter line height on every site. Generated brackets are visual only, not stored readings or added source text.
- **Borrowed words** needs nom-ruby, which puts `data-zd-borrowed` on a ruby when it makes it
  (`zd-extension/js/zd-borrowed.js`). The rule and its data file belong to book-translator
  (`scripts/reader/reading_aids.py`): change the exceptions there and run
  `python -m scripts.reader.reading_aids --write --zoopdog ../zoopdog`. `test/page-words.test.js` holds the same words
  as its Python test. The measurement is in book-translator's `docs/research/borrowed-words/README.md`.
- **Page notes** puts an empty `<zd-note>` behind the word. Behind a ruby no text is touched; in plain text the text node
  is split. When the page writes its own text again the second half and the note go, so nothing stands there twice; when
  nom-ruby cuts the first half, the note stays.
- **In characters, spelling above** is CSS over the same rubies: the page's text stays the spelling, so copying and searching still give it.
- **Tone line** (`popup-page-tones.js`) puts `data-zd-tone-of` and one custom property on the rubies of our own two scripts; `clip-path` draws the
  shape, so no picture is loaded. The levels are the textbook ones, the same as in book-translator's `scripts/reader/tone_contours.py`:
  change both together. They are not measured from a voice, and neighbouring tones do not change each other.
- **Sentence strip** (`popup-page-sentence.js`) looks every word of the sentence up, longest first, with the dictionary the popup uses. No spread
  syntax in these files: it makes Stay run the script in the page's own world (`test/stay-compat.test.js`).
- **Page notebook** (`popup-page-notebook.js`): three opt-in Page notes modes keep bounded source anchors and existing short meanings in memory, with no host text mutation or new lookup. See [sources, usage and browser fixture](2027-01-01-page-notebook.md).
- Both build variants have all of it. Only the strip of the local build asks the reader server, for the same lookup as the popup.
- Tone line, Sentence strip and the mixed script are from 2027-01-01. Ideas, sources, what was left out: book-translator's
  `docs/2027-01-01-innovative-styles.md`. Not tried in Stay on a real iPhone.

## Duet follow-up (2026-12-31)

This extension follows the actual `claude/new-style-ideas-0tdn8t` commit
`c082eaf505f5bf6d79317eefbdb19e4548361068` (three commits ahead of owner
`0ea97e09d4bec765a35d1b5d80a0ddbd57980e95`), not earlier popup card
styles. It adds contextual density, singleton density and inline placement.
All are opt-in, independent of existing popup styles; the stored default
is unchanged. No dictionary data or server connection is added.

Validation: 12 page-word DOM tests with the actual fragments (synthetic,
jsdom 25.0.1 from the cloud environment; the branch's locked version is
26.1.0). The two existing borrowed-word/nom-builder tests were not run in
the sparse connector snapshot. The optional real-browser fixture tests the
actual stylesheet cascade and appearance controls at 390px (emulated coarse
pointer) and 1280px, including both stacked CJK tiers, density changes,
phone Off/Nôm/Reveal on tap precedence, generated brackets, text
preservation and no fixture overflow. Run in a checkout with Chromium:

```sh
node --test test/page-words.test.js
ZOOPDOG_TEST_CHROMIUM=/path/to/chromium node --test test/page-words-browser.test.js
```

The optional browser test does not make external requests. In an already
isolated disposable cloud container the explicit
`ZOOPDOG_TEST_CHROMIUM_NO_SANDBOX=1` flag permits the synthetic fixture only.
Do not use this flag for browsing host pages. Stay's checked-in world model classifies the changed JavaScript fragment as content-world safe (not a complete built-script test). Native iPhone/Stay and
full package build, host-page typography/overlay mode and all real
dictionary data remain unverified.
