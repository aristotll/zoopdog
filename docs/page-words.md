# Page readings, Borrowed words, Page notes: chữ ở lại trên trang

Ba lựa chọn trong **Appearance** của thẻ từ điển (cả hai userscript, chuột và cảm ứng). Lúc đầu cả ba đều tắt và trang
không đổi gì. Trình quản lý script nhớ lựa chọn cho mọi trang.

| Lựa chọn | Trang trông thế nào |
| --- | --- |
| **Page readings** | *Always*: như trước. *First time only*: âm đọc hoặc chữ Nôm chỉ hiện ở lần đầu một từ có trên trang. *First three times*: ba lần đầu. Tính từ đầu trang xuống; mỗi trang tính lại từ đầu. Muốn xem lại, tra từ đó. |
| **Borrowed words** | Từ gốc Hán màu đỏ, giữ chữ ở trên; từ thuần Việt không còn chữ. Khoảng 1 từ đỏ trong 160 là sai, khoảng 1 từ gốc Hán trong 25 bị bỏ sót (mẫu 300 từ). |
| **Page notes** | Bấm hoặc chạm một từ thì nghĩa ngắn của nó ở lại cho đến khi rời trang: *Under the word* (dưới từ) hoặc *Beside the word* (hai dòng nhỏ cạnh từ, kiểu 割注). Chạm vào ghi chú để bỏ nó; chọn *Off* để bỏ hết. Rê chuột không để lại ghi chú. |

Chữ trong ghi chú do CSS vẽ, không nằm trong văn bản của trang: sao chép và tìm kiếm vẫn chỉ thấy câu gốc. Liên kết,
nút và mã nguồn không có ghi chú.

## For maintainers

- `scripts/userscript/popup-page-words.js` and `.css`. One hidden marker on `<html>`
  (`#zoopdog-userscript-page-words`, only once a choice was made) carries the choices; every rule hangs on it.
- **Page readings** sets `data-zd-met="1|2|3"` on the rubies of nom-ruby and cjk-ruby, counted down the page and
  counted again 0.2 s after the page changes. The overlay mode (zhihu.com) and shadow roots are not covered.
- **Borrowed words** needs nom-ruby, which puts `data-zd-borrowed` on a ruby when it makes it
  (`zd-extension/js/zd-borrowed.js`). The rule and its data file belong to book-translator
  (`scripts/reader/reading_aids.py`): change the exceptions there and run
  `python -m scripts.reader.reading_aids --write --zoopdog ../zoopdog`. `test/page-words.test.js` holds the same words
  as its Python test. The measurement is in book-translator's `docs/research/borrowed-words/README.md`.
- **Page notes** puts an empty `<zd-note>` behind the word. Behind a ruby no text is touched; in plain text the text node
  is split. When the page writes its own text again the second half and the note go, so nothing stands there twice; when
  nom-ruby cuts the first half, the note stays.
- Both build variants have it. Nothing is asked of the reader server.
