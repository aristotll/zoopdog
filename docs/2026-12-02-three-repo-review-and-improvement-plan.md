# Kế hoạch cải tiến ba repo sau lượt rà soát ngày 02/12/2026

Bản này giống hệt nhau trong `book-translator/docs/`, `online-dict/docs/` và `zoopdog/docs/`.

**Phạm vi.** HEAD được rà soát: book-translator `df42088d`, online-dict `9b97169`, zoopdog `5417fac`. Đây là các commit
mới nhất trên remote, đã so theo thời gian commit của mọi nhánh. Đã đối chiếu các kế hoạch trước đó:
`2026-11-25-three-repo-review-and-improvement-plan.md` và ba bản `docs/superpowers/plans/2026-11-28-*-code-review.md`.
Các mục B1–B9, D1–D4 và Z1–Z4 đã được triển khai. Các mục 3, 6, 8, 10 và 13 của kế hoạch 25/11 cũng đã có trong mã.
Vì vậy, bản này chỉ ghi những phát hiện mới. Phần lớn đến từ mã thêm sau 29/11: HelloTalk, `native_live` và `live/jav`.
Chỉ riêng book-translator đã có 109 tệp thay đổi, thêm 9.411 dòng.

**Cách rà soát.** Tôi chạy mọi cổng kiểm tra của từng repo, đọc log GitHub Actions của các lượt gần nhất và tìm
theo mẫu rủi ro trên toàn bộ mã. Các tìm kiếm gồm `innerHTML`, `sqlite3.connect`, route POST/DELETE, CORS, khóa API,
đường dẫn tuyệt đối và import tùy chọn. Sau đó tôi đọc kỹ các đường mã bị đánh dấu. Mức độ: **P0** là lỗi bảo mật
hoặc mất dữ liệu, cần sửa ngay. **P1** là lỗi làm CI hoặc cổng kiểm tra đỏ. **P2** là rủi ro hoặc nợ bảo trì.
**P3** là việc dọn dẹp.

## 1. Tình trạng hiện tại

| Repo | Kiểm tra cục bộ | GitHub Actions |
| --- | --- | --- |
| book-translator | 8.337 đạt, 189 hỏng, 404 lỗi (pytest `-n 4`, venv sạch theo `requirements*.txt`). Lint ratchet, type ratchet, module size, package coupling và duplicate-body cùng **đỏ**. | `tests` hỏng ít nhất 5 lượt liên tiếp, 29/11–02/12. Ubuntu/Windows dừng ở bước "skill adapters and token budgets". `native-audio` thiếu `numpy`. |
| online-dict | `tsc` (ba cấu hình), ESLint, `docs:check`, `libid check` đều đạt. `test:fast` đạt 2.703/2.703. Full jest offline: 19.798 test đạt, 23 hỏng; 1.389 suite đạt, 22 hỏng, 185 bỏ qua. Cả 22 suite hỏng đều là `built.spec.ts`. | `Quality` hỏng ít nhất 5 lượt liên tiếp, 28/11–02/12, vì đúng 22 suite đó lỗi `ENOENT dist/<plugin>/index.js`. Log in mỗi dòng `FAIL` hai lần. |
| zoopdog | `make verify` đạt: 601 đạt, 3 bỏ qua, generated files khớp, tsc và ESLint sạch. | `Verify` chỉ chạy khi push lên `master`, lượt đạt cuối là 17/11. `master` chậm hơn HEAD 48 commit. `Dictionary meaning audit` hỏng từ 16/11 vì 138 cặp gloss mới chưa được duyệt. |

Bước nào đỏ cũng che bước sau nó. Khi sửa xong bước skill budget, bước pytest của book-translator sẽ gặp tiếp lỗi
`aiohttp` (mục P1-3). Vì vậy, thứ tự sửa ở mục 5 có ý nghĩa.

## 2. book-translator

### P0-1 · Server :8770 nhận mọi lệnh ghi từ mạng LAN và từ bất kỳ trang web nào (CSRF)

- **Bằng chứng.** `scripts/tts_server.py` chạy với `--host 0.0.0.0`. Có 141 route `POST/DELETE/PUT`. Chỉ năm module kiểm
  tra nguồn gọi: `hellotalk_chats._local`, `hellotalk_send_routes`, `hellotalk_relations`, `spell_routes` và
  `native_live/routes`. Bộ đọc body (`scripts/tts/server.py:_read_body`, `scripts/live/jav_routes.py:_body`) gọi
  `json.loads` mà không kiểm tra `Content-Type`. Vì vậy, `fetch('http://<mac>:8770/v1/jav/library/delete-files',
  {method:'POST', body:'{"pickcodes":[...]}'})` từ một trang lạ là "simple request" không cần preflight, và lệnh vẫn
  chạy dù trang đó không đọc được phản hồi. `/v1/jav/library/delete-files` xóa tệp thật qua tab 115. Các route
  `/v1/settings`, `/v1/eudic/delete`, `/shops/api/books-delete` và `DELETE /v1/bookmarks` cũng không có bảo vệ.
  `_guarded` trong `jav_routes.py:211` chỉ ánh xạ ngoại lệ sang mã HTTP. Ngoài ra, `scripts/live/routes.py:78,479`
  trả `Access-Control-Allow-Origin: *`, nên mọi trang web đọc được phản hồi của các route đó.
- **Sửa.** Đặt một chính sách chung ở tầng dispatch (`server.py:_dispatch_extra`), không đặt riêng ở từng route.
  1. Mọi phương thức ghi phải dùng `Content-Type: application/json`, hoặc `multipart`/`octet-stream` cho route nhận tệp.
     Kiểu `text/plain` bị từ chối. Như vậy trình duyệt buộc phải gửi preflight.
  2. Kiểm tra `Origin` và `Host` theo danh sách cho phép: chính server, `127.0.0.1`/`localhost` và các origin của trang
     reader. Danh sách này cũng chặn DNS rebinding.
  3. Các route nguy hiểm (xóa tệp, gửi tin, đổi cài đặt, `eudic/delete`) chỉ nhận lệnh từ loopback, hoặc từ máy
     trong LAN có token dùng chung. Token lấy từ `/control` và lưu ở `~/Library/Caches/book-translator`, quyền 0600.
     Điện thoại (Eudic) chỉ gọi các route đọc và `speak`, nên vẫn giữ được đường đó.
  4. Gộp `_local` của hellotalk vào chính sách chung. Xóa các bản sao.
- **Kiểm chứng.** Test tham số hóa trên bảng route: mỗi route ghi nhận `text/plain` hoặc `Origin: https://evil.example`
  phải trả 403/415. Thêm test hợp đồng ở zoopdog: userscript local mode gửi `Content-Type` JSON (Tampermonkey
  `GM_xmlhttpRequest` không bị CORS chặn, nhưng vẫn phải khớp chính sách). Sửa đồng thời `AGENTS-book-server.md` và
  `zoopdog/docs/local-mode.md`.

### P0-2 · Mã HelloTalk mới mở SQLite mà không đóng

- **Bằng chứng.** Có 31 chỗ dùng `with sqlite3.connect(...) as db:`. Mẫu này chỉ commit hoặc rollback, **không đóng**
  kết nối. Phần lớn nằm trong `scripts/hellotalk_*.py`, `scripts/reader/hellotalk_chats.py` (10 chỗ, chạy trong server
  dài hạn), `native_live/hellotalk_api.py` và `live/history.py`. Repo đã có `scripts/sqlite_lifetime.sqlite_connection`
  cho đúng việc này, nhưng mã mới không dùng. Chỉ ba nơi đặt `busy_timeout`/`journal_mode`. Các writer đồng thời
  (sync, moments, users và server) có thể gặp `database is locked`.
- **Sửa.** Thay toàn bộ bằng `sqlite_connection(...)`, hoặc `contextlib.closing` kèm transaction. Tạo một hàm mở kết nối
  duy nhất cho `hellotalk_chats.sqlite3`, bật `busy_timeout=15000` và `journal_mode=WAL`. Thêm vào
  `tests/test_repository_policy.py` một guard cấm `with sqlite3.connect(` trong `scripts/`.
- **Kiểm chứng.** Test đếm file descriptor của tiến trình trước và sau 100 lần gọi route `/hellotalk/chats`.

### P1-1 · Các cổng kiểm tra đang đỏ trên HEAD

Theo `.claude/rules/size-and-ratchet-gates.md`: giảm mã, không nới giới hạn, không xóa comment.

| Cổng | Hiện trạng | Nguồn chính | Cách sửa |
| --- | --- | --- | --- |
| `test_no_file_exceeds_850_loc` | `scripts/reader/hellotalk_chats.py` có 1.119 dòng | Gom route, truy vấn và render vào một tệp | Tách thành gói `scripts/hellotalk/` (mục P2-1): `store`, `queries`, `routes`. Đồng thời gộp các truy vấn read-only lặp lại thành một helper `_ro(path)`. |
| Package coupling | Chu trình mới `scripts.hellotalk_store` ↔ `scripts.hellotalk_users` | `_queue_registry` gọi ngược vào registry | Đảo chiều phụ thuộc: `hellotalk_store` chỉ ghi hàng đợi, `hellotalk_users` đọc hàng đợi qua `flush_registry`. |
| Duplicate body | `live/archive_routes.py:35 page` ≡ `native_live/routes.py:45 _page` | Sao chép | Đưa vào `scripts/reader/routes_base.py` rồi import. |
| Lint ratchet | 1.367 E501 và nhiều mã vượt ngưỡng (E402 +15, PLR0912 +18, PLR0913 +41, PLR0915 +12) | 111 E501 ở `reader/hellotalk_chats.py`, 75 ở `tests/test_hellotalk_chat_page.py`, 71 ở `hellotalk_moments.py`, cùng `live/jav_library*.py` và `native_live/service.py` | Chạy `ruff format` **chỉ** trên các tệp mới sau 29/11. Không có lịch sử `blame` nào cần giữ ở đó. Gom tham số thành dataclass để giảm PLR0913. |
| Type ratchet | +37 lỗi (arg-type 8, assignment 8, union-attr 7, index 6) | `reader/hellotalk_chats.py` (7), `native_live/api_source.py` (5), `hellotalk_moments.py` (4) | Thêm kiểu `TypedDict` cho payload HelloTalk. |
| `test_supported_scripts_index` | 19 script mới chưa có trong chỉ mục (`async_transport.py`, `codex_reset_card_reminder.py`, …) | | Thêm vào chỉ mục, hoặc chuyển vào gói. |
| CI skill budget | `.claude/skills/userscript-integration-test/SKILL.md` vượt ngân sách byte và token (ba bản `.claude`, `.agents`, `.codex`) | | **Đã xong** ở `90cc5be1`, được push trong lúc rà soát: phần chi tiết đã chuyển sang `references/live-subtitles.md`. |

**Nguyên nhân gốc.** Các commit "many fixes"/"more improvements" được push thẳng lên `diverge-new3` mà không chạy cổng
kiểm tra cục bộ. Đề xuất: một target `make precommit` chạy ruff, hai ratchet và năm test chính sách (khoảng 10 giây),
gắn vào hook `pre-push` tùy chọn. Ghi điều này vào `AGENTS.md` cạnh quy tắc push thẳng lên nhánh mặc định.

### P1-2 · Test không kín: hỏng khi thiếu dữ liệu hoặc gói tùy chọn, thay vì bỏ qua — **đã xong** (02/12)

Plugin pytest `tests/unavailable.py`, được `conftest.py` nạp, tự bật trong phiên cloud (`CLAUDE_CODE_REMOTE=true`). Có thể
ép bật hoặc tắt bằng `BOOK_TRANSLATOR_SKIP_UNAVAILABLE=1/0`. Quy tắc nằm ở `docs/refactor_testing.md`, phần "Tests that
cannot run here". Test của plugin là `tests/test_unavailable.py`.

- Marker `requires(...)` cho dữ liệu sinh ra (`korean-hanja`, `katakana-gloss`, `kanjidic-readings`,
  `jmnedict-names`), gói làm kết quả suy giảm mà không báo lỗi (`cmudict`, `pykakasi`, `pycantonese`, `Sastrawi`,
  `fugashi`, `aiohttp`), `nonroot`, `tokenizer:cl100k_base` và `piper`. Mỗi nhu cầu đã được kiểm chứng bằng cách cài
  hoặc gỡ gói rồi chạy lại.
- `ImportError` của gói tùy chọn, ở bước thu thập hoặc khi chạy, được suy ra và chuyển thành skip. Gói trong
  `requirements.txt`/`-dev` và module `scripts.*` vẫn fail.
- 13 test bỏ đường dẫn `/Users/cheng/mine/...` và dùng `sibling_repo()` (`$ONLINE_DICT_DIR`, `../online-dict`,
  `~/mine/online-dict`). Trong cloud, các test này giờ **chạy thật** với checkout anh em.
- Test CDP `new_page` trong profile giả lập `sys.platform` và chạy được ở mọi nơi.
- Kết quả trong cloud (venv sạch theo `requirements*.txt`): trước đó 8.336 đạt, 190 fail, 404 lỗi. Sau khi sửa:
  10.454 đạt, 241 bỏ qua (mỗi test đều nêu lý do), 16 fail. Cả 16 fail đều là lỗi thật: các cổng ở P1-1, cùng P1-7 và
  P1-8 bên dưới.

### P1-3 · `aiohttp` được import ở cấp module nhưng không được khai báo — **đã xong** (02/12)

`scripts/live/niconico.py` giờ import `aiohttp` trong `_run`. Gói này được khai báo trong `requirements-optional.txt`.
Test `test_the_reader_server_loads_without_aiohttp` (trong `tests/test_canonical_script_imports.py`) fail trên mã cũ và
đạt trên mã mới.

### P1-7 · `ebooklib` 0.21 ghi EPUB hỏng khi một chương có `<script>`

`requirements.txt` cho phép `ebooklib~=0.20`, nên CI và cloud cài bản 0.21. Bản 0.21 khai báo `nav.xhtml` trong OPF
nhưng **không ghi tệp này** khi một chương có `<script>`. Đã tái hiện với một chương tối giản: bỏ `<script>` thì tệp
được ghi. Hậu quả là `read_epub` lỗi `KeyError: 'EPUB/nav.xhtml'`, và
`test_extract_epub.py::test_extraction_preserves_word_boundaries_and_marked_initial` hỏng. EPUB xuất ra
(`book_export`) có thể bị ảnh hưởng theo cùng cách. Cần chọn một trong hai cách: ghim `ebooklib~=0.20.0`, hoặc loại
`<script>` trước khi ghi. Sau đó thêm test ghi rồi đọc lại EPUB có script.

### P1-8 · `test_immersive_client` phụ thuộc thứ tự luồng

`test_thinking_channel_translates_a_long_text_piece_by_piece_and_a_short_one_in_one_call` mong đợi `'p0 p1'` ở đầu, nhưng
nhận `'p6 p7 p9 p5 …'`. Lỗi lặp lại ở mọi lần chạy trong cloud. Các mẩu được dịch song song rồi nối theo thứ tự hoàn
thành, không theo chỉ số. Cần xác định lỗi nằm ở test hay ở `immersive_client`, rồi sắp xếp theo chỉ số trước khi nối.

### P3 · mypy với `pykakasi`

`pykakasi` kéo theo `deprecated`. Bản mới của `deprecated` dùng cú pháp `type` của Python 3.12, nên `mypy`
(`python_version = 3.11`) dừng ở `site-packages/deprecated/classic.py`. Việc này chỉ xảy ra khi đã cài
`requirements-optional.txt`. Cách sửa: thêm `follow_imports = skip` cho `deprecated.*` trong `mypy.ini`.

### P2-1 · 303 module phẳng trong `scripts/`

`scripts/` có 303 tệp `.py` ở cấp gốc, khoảng 195.000 dòng. Riêng HelloTalk có 12 tệp ở gốc
(`hellotalk_store/users/moments/history/relations/send/chat_sync/chat_media/chat_translate/chat_transcribe/profile_cache`).
Thêm `reader/hellotalk_*.py` và `native_live/hellotalk_api.py`. Đề xuất một gói `scripts/hellotalk/` với thin
re-export theo `.claude/ai-common/rules/python-modularization.md`. Gói này cũng giải quyết P1-1 (kích thước, chu trình)
và cho phép áp `mypy --strict` cho riêng gói mới.

### P2-2 · Giới hạn body và đọc theo `Content-Length`

`server.py:_read_body` đọc nguyên `int(Content-Length)` byte, **bỏ qua `limit`**. Chỉ route `speak` kiểm tra trước.
`hellotalk_send_routes.MAX_BODY` là 60 MB và tự kiểm tra, nhưng các route khác thì không. Cần áp `limit` trong
`_read_body` và trả 413 tại một chỗ duy nhất.

### P2-3 · Dữ liệu cá nhân của bên thứ ba

`hellotalk_store._history_tables` giữ mọi giá trị ngày sinh, tuổi và ảnh đại diện từng thấy của người khác. Tệp nằm
ngoài git (`.gitignore:101`), điều đó tốt. Cần thêm: một tài liệu ngắn về phạm vi lưu và thời hạn giữ, lệnh xóa dữ liệu
của một `user_id`, và quyền tệp 0600. `memory/hellotalk_send_state.json` (`last_chat` là id hội thoại) là trạng thái
lúc chạy nhưng đang được commit, nên cần đưa vào `.gitignore`. `remember_moment_history` quét và `json.loads` toàn bộ
lịch sử của một moment ở mỗi lần lưu, tức O(n²) theo số phiên bản. Cần lưu `digest` của chữ ký và tra theo khóa.

### P2-4 · Lược đồ SQLite không có phiên bản

`hellotalk_store.ensure_schema` chỉ có `CREATE TABLE IF NOT EXISTS`. `hellotalk_users` đã có bảng
`hellotalk_registry_migrations`, nhưng archive chat thì không có. Dùng chung một cơ chế `PRAGMA user_version` và danh
sách migration cho cả hai cơ sở dữ liệu.

### P3

- Khóa Chrome speech-api `AIzaSyBO…` công khai, nhưng được lặp ở `scripts/google360_client.py`,
  `scripts/tts/engines/translate.py` và `docs/research/ttsreader/google_speech_api_probe.py`. Chỉ nên định nghĩa một lần.
- `except Exception` xuất hiện 240 lần trong `scripts/`. Ưu tiên rà các chỗ trong `live/` và `native_live/` không ghi log.
- `scripts/launchd/*.plist` và `reader/nom_audit_replay.py` hard-code `/Users/cheng`. Nên sinh `.plist` từ template.

## 3. online-dict

### P1-4 · CI `Quality` đỏ vì `built.spec.ts` không bỏ qua khi chưa build

Có 191 tệp `test/dicts/*/built.spec.ts`. Mỗi tệp tự chép phần `fs.existsSync(built) ? describe : describe.skip`.
22 tệp không có phần đó (ví dụ `vovgiaothong`, `dieuphoigheptang`, `colorme`, `mydramalist`, `ronrolheiser`,
`biblecom`, `wikisource`, `github`, `vnjpclub`). Đó chính là 22 suite đỏ ở cả máy cục bộ lẫn CI.

- **Sửa.** Thêm helper `describeBuilt(plugin, name, fn)` vào `test/built.ts`. Helper bỏ qua khi thiếu
  `dist`/`dist-selected`, và **hỏng** khi `VERIFY_BUILT=1` mà vẫn thiếu bundle. Chuyển cả 191 tệp sang helper bằng
  script codemod. Thêm một rule spec: mọi `built.spec.ts` phải gọi `describeBuilt`.
- **Kiểm chứng.** Chạy `LIVE=0 npx jest --testPathPattern built.spec` khi không có `dist`: không có suite đỏ. Chạy
  `yarn test:built` sau `yarn build:only <plugin>`: các suite chạy thật.

### P2-5 · Phân tích HTML từ xa bằng `document` sống

Các helper chung `base/searchsite/wordpress.ts:76`, `base/searchsite/jsonapi.ts:119`, `base/zendesk.ts:64` và
`render.tsx:14`, cùng các plugin `benevity/community.ts:64`, `zespri/pagefetch.ts`, `hc/index.ts` và `naver/index.ts`,
gán `innerHTML` của nội dung từ site vào `document.createElement('div')`. Với một document sống, `<img src=x onerror=…>`
được tải và handler chạy ngay, dù phần tử chưa được gắn vào trang. Đây là XSS trong WebView của Eudic. Các nơi khác đã
làm đúng: `bing` (`DOMParser`), `jisho` và `speech/html.ts` (`document.implementation.createHTMLDocument`).

- **Sửa.** Thêm một hàm `inertBox()` trong `base/markup.ts` và dùng ở mọi nơi. Thêm rule spec: cấm
  `document.createElement(...)` kèm `.innerHTML =` trên chuỗi không phải literal trong `src/dicts`.
  `onecms.ts:17` đã xóa `script/style/iframe`. Nên tổng quát thành `sanitize()` dùng chung: xóa thuộc tính `on*` và URL
  `javascript:`. `test_med_relay` của book-translator đã có đúng logic này.

### P2-6 · Kiểu dữ liệu

`tsconfig.json` chỉ bật `noImplicitAny`. Có 1.218 lần dùng `any` trong 242 tệp. `tsconfig.strict-shared.json` chỉ bao
bốn tệp. Đề xuất mở rộng cấu hình strict theo từng thư mục, bắt đầu với `src/dicts/base/**`, vì mọi plugin đều dùng
phần này. Ghi số lỗi vào một ratchet giống book-translator.

### P3

- Có 653 plugin, trong đó nhiều `index.ts` dài 450–620 dòng (`chunom`, `sutian`, `xueyuenanyu`, `nom`). Phần render
  `playUnit()`/đơn vị đoạn lặp lại ở nhiều plugin (`benevity`, `vietnamworks`, `baokhanhhoa`, `ieltsdanang`, `tv5edu`
  đều chèn `head.innerHTML = playUnit()`). Nên chuyển sang một helper `unitHead()`.
- `youtube/pagefetch.ts` (khóa InnerTube) và `base/speech/audio.ts` (khóa Chrome) là khóa công khai của trang. Chỉ cần
  ghi chú nguồn gốc. Không cần xử lý thêm.
- ESLint chỉ chạy trên bốn tệp `tools/`. Mở rộng sang `src/dicts/base` với bộ luật chỉ bắt lỗi, giống zoopdog.

## 4. zoopdog

### P1-5 · CI không chạy trên nhánh đang được phát triển

`verify.yml` chỉ chạy khi push lên `main`/`master` hoặc khi có PR. Mọi việc từ 17/11 nằm trên các nhánh `claude/*`,
hiện ở `5417fac`. `master` (`dbf4390`) chậm 48 commit và là ancestor của HEAD, nên có thể fast-forward. Cách sửa: hoặc
fast-forward `master` lên HEAD và từ nay làm việc trên `master`, giống quy tắc `diverge-new3` của hai repo kia, hoặc
thêm `claude/**` vào `on.push.branches`. Nên chọn cách đầu: một nhánh mặc định cho cả ba repo, ghi trong `AGENTS.md`.

### P1-6 · `Dictionary meaning audit` đỏ từ 16/11

`test/dictionary-redundancy-review.test.js` báo 138 cặp gloss có thể trùng mà chưa có trong baseline đã duyệt. Cần duyệt
các cặp, rồi cập nhật baseline hoặc sửa dữ liệu `db_src`. Không được chỉ nới baseline. Workflow chạy theo lịch mỗi thứ
Hai nên sẽ tiếp tục báo lỗi.

### P2-7 · Kích thước userscript

`zoopdog-popupdict.user.js` dài 7,2 MB, còn 6,2 MB sau khi minify, vì nhúng toàn bộ từ điển. Mỗi lần mở trang, trình
quản lý userscript phải parse 6 MB. Đề xuất: ở local mode, tra cứu qua server :8770, vốn đã có dữ liệu. Ở chế độ độc
lập, tách từ điển thành `@resource` được nén và chỉ giải nén khi tra lần đầu. Đo thời gian parse trước và sau khi đổi.

### P3

- `popup-render.js:37` gán `innerHTML` qua một Trusted Types policy dạng pass-through (`createHTML: v => v`). Chỉ khi
  trang chặn mọi policy, mã mới rơi về `zooBuildSafeFragment`. Vì vậy, độ an toàn phụ thuộc hoàn toàn vào việc mọi
  template đã gọi `escapeHtml` cho từng trường. Điều này càng quan trọng ở local mode, khi gloss đến từ server :8770.
  Cần thêm test: một gloss chứa `<img src=x onerror=…>` từ server phải hiện ra dưới dạng chữ thường. Thêm rule ESLint
  `no-restricted-properties` để cấm gán `innerHTML` ở các chỗ khác.
- `docs/` có ba bản kế hoạch bảo trì cũ (`maintainability-review-and-improvement-plan*.md`). Gom vào
  `docs/plans/` và đánh dấu bản đã xong.

## 5. Liên repo và quy trình

1. **Một nhánh, CI luôn chạy.** book-translator và online-dict dùng `diverge-new3`. zoopdog cần cùng quy ước (P1-5).
   Các nhánh `claude/*` cũ (`multilingual-dict-setup-ldvch4`, `div-gov-search`, `sleep-improvement-review-oc2qwy`,
   `zen-allen-72gs15`, `peaceful-franklin-p671g8`, `eager-clarke-ajuxlj`, `zealous-lamport-pcm7fh`,
   `blissful-fermat-mzmlon`) cần được kiểm tra xem đã gộp chưa (checkout cloud là shallow, nên số commit chưa đáng tin),
   rồi xóa.
2. **Thông điệp commit.** 50 commit gần nhất của book-translator đều có dạng "many fixes" hoặc "more improvements".
   Cần ghi phạm vi (`hellotalk:`, `live/jav:`, …) để `git log -- <path>` và việc bisect CI còn dùng được.
3. **Chính sách bảo mật chung cho :8770** (P0-1) là hợp đồng giữa ba repo: Eudic plugin gọi `speak`/`relay`, và
   userscript local mode gọi `/v1/zoopdog/*`. Phải sửa cả ba trong cùng một lần, kèm test hợp đồng ở mỗi bên.
4. **Tài liệu hướng dẫn.** `online-dict/.claude/rules/dict-rules.md` có 75 KB và 56 quy tắc. Các quy tắc của
   book-translator có 42 KB, và còn mâu thuẫn với chỉ dẫn phiên cloud về nhánh. Nên tách mỗi quy tắc thành một tệp
   ngắn có kiểm tra tự động, giống `cdp-contract.spec.ts`.

## 6. Thứ tự làm

1. P0-1 (CSRF/LAN), làm ở cả ba repo, rồi P0-2 (SQLite).
2. Làm CI xanh theo thứ tự lỗi bị che. Bước skill budget đã được sửa ở `90cc5be1`. P1-3 và P1-2 đã xong. Tiếp theo là P1-7, P1-8, các cổng còn lại
   của P1-1. Song song với đó: P1-4 (online-dict), P1-5 và P1-6 (zoopdog).
3. P2 theo repo. P2-1 (gói HelloTalk) nên làm cùng phần tách `hellotalk_chats.py` của P1-1.
4. P3 khi chạm vào tệp liên quan.

Mỗi mục chỉ xong khi có test hỏng trên mã cũ và đạt trên mã mới, và CI của commit đó xanh.

## Phụ lục: lệnh đã chạy

- book-translator: `python -m ruff` 0.15.17 (bản pin), `scripts/check_lint_ratchet.py`,
  `scripts/check_type_ratchet.py`, `pytest -n 4` trên venv sạch (Python 3.13; `jieba`/`wordninja` không build được với
  setuptools hệ thống, nhưng build được trong venv), và log Actions của lượt `46789813868`.
- online-dict: `tsc --noEmit` (ba cấu hình), `yarn lint`, `yarn docs:check`, `node tools/libid_reservations.js check`,
  `yarn test:fast`, full `jest` offline, và log Actions của lượt `46789889295`.
- zoopdog: `npm ci && make verify`, log Actions của `Dictionary meaning audit`.

## Trạng thái triển khai (02/12, phiên sau)

- **Xong:** P0-2 (31 chỗ `with sqlite3.connect` đổi sang `sqlite_connection`, guard `tests/test_no_bare_sqlite_with.py`), P1-7 (ghim `ebooklib~=0.20.0`), P1-8 (test không còn phụ thuộc thứ tự luồng), P3 mypy `deprecated`, duplicate-body `page`/`_page`, P1-4 (`describeBuilt` + `test/dicts/built-rule.spec.ts`), P1-5 (`master` đã ở HEAD).
- **Xong một phần:** P0-1 — `cross_site_write_refused` (Origin/Host) ở `_dispatch_extra`; còn token chung cho route nguy hiểm và `limit` của `_read_body` (P2-2).
- **Chưa làm:** P1-6 (151 cặp gloss cần duyệt qua `POST /v1/nom/entries` của book-translator, không nới baseline), phần còn lại của P1-1 (tách gói HelloTalk, ratchet lint/type, chỉ mục script), P2-1…P2-7, P3 còn lại.

## Trạng thái cuối phiên (02/12)

- **Xong thêm:** tách `hellotalk_chats` và các route JAV thành context dataclass + `functools.partial`; hết vượt ngưỡng kích thước (850) và hotspot hàm; `PLR0912` hạ 25 → 24; online-dict có `setPlayUnit`, `tsconfig.strict-base.json` (`typecheck:strict`); zoopdog có test gloss độc hại, quy tắc lint `innerHTML` và `docs/plans/` cho các kế hoạch cũ.
- **Còn mở:** P1-6 (151 cặp gloss, cần duyệt qua `POST /v1/nom/entries` của book-translator), P2-7 (kích thước/thời gian parse userscript), `PLR0913` (+42), P2-1 (gộp gói), rà soát `except Exception`, dọn nhánh `claude/*`, ESLint cho `src/dicts/base`, ratchet đếm `any`, lỗi `E402/E501/F821` thuộc phiên khác.
- **Chưa kiểm chứng:** các lỗi jest `controls.4` của online-dict (không chạy jest theo yêu cầu của người dùng).
- **Bổ sung cuối:** ratchet `any` của online-dict (`yarn any:check`, 1333 trong 284 tệp); `E402`/`E501` của book-translator về giới hạn; `pantayun_sync` ghi log lỗi adopt thay vì nuốt. Rà soát `except Exception` (230 chỗ, 11 chỗ `pass` im lặng): các chỗ đã đọc là fallback best-effort có chú thích, giữ nguyên. Chưa xóa nhánh `claude/*` (một số đang là worktree của phiên khác). P2-7 cần quyết định kiến trúc (tra cứu qua :8770 hoặc `@resource` nén) và đo trên thiết bị, nên để cho phiên riêng. `PLR0913` (+42) đã có thẻ nhiệm vụ riêng.
