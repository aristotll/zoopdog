# Kế hoạch bảo vệ hàng đợi Nôm và kiểm tra bản dựng zoopdog

> Cập nhật 29/11: Đã triển khai Z1–Z4 và đồng bộ quy tắc shard với book-translator. Các test hồi quy hàng đợi, manifest, môi trường cách ly và shard đều đạt; `make verify` đã đạt trên Node 24 với checkout độc lập và với dữ liệu book-translator. Các ô bên dưới là danh sách nghiệm thu ban đầu.

**Mục tiêu.** Giữ được các từ đã đánh dấu đến khi reader xác nhận nhập, tái lập được kết quả kiểm tra trong checkout sạch và xác minh được đầu vào thật sự của bản phát hành.

**Phạm vi.** Checkout `746c326` cùng thay đổi cục bộ. Đã kiểm tra store, giao diện đánh dấu và export, handler nhập trong book-translator, bảng định tuyến local, thuật toán shard, builder CJK, runtime từ điển, watcher, snapshot phát hành và môi trường chạy test cách ly. Luồng export được chạy bằng jsdom với GM storage và fetch giả. Kiểm tra build dùng Node 24.22.3 và dữ liệu cục bộ.

**Cách triển khai.** JavaScript, Node test runner, jsdom, Make và pytest ở repo reader. Ưu tiên Z1 và Z2 vì đây là dữ liệu do người dùng tạo. Z3 gỡ chặn kiểm tra bản dựng, sau đó Z4 tăng độ tin cậy của bản phát hành.

### Z1 · P1 · Một lỗi đọc GM storage có thể xóa cả hàng đợi

`scripts/userscript/nom-review-store.js:10` trả mảng rỗng khi đọc hoặc phân tích JSON thất bại. `add` lập tức dùng kết quả ấy để ghi cả hàng đợi. Với storage chứa từ “cũ”, tôi cho lệnh đọc ném lỗi rồi để lệnh ghi thành công. `add` trả true và storage chỉ còn từ “mới”. Bài test hiện hành cũng cho phép ghi đè JSON lỗi.

- [ ] Sửa `test/nom-review-store.test.js`. Bắt đầu với hàng đợi có dữ liệu, làm hỏng một lần đọc, gọi add, xác nhận số lần ghi bằng 0 và byte cũ còn nguyên. Lặp lại với JSON lỗi và giá trị đúng JSON nhưng sai cấu trúc.
- [ ] Cho `createZooNomReviewStore` phân biệt khóa chưa từng tồn tại, lỗi đọc, lỗi định dạng và lỗi ghi. Trong `scripts/userscript/popup-nom-review.js`, giữ nút cho phép thử lại và hiện lỗi khi chưa lưu được. Chỉ hiển thị “Đã đánh dấu” khi GM storage xác nhận ghi.
- [ ] Chạy `node --test test/nom-review-store.test.js test/nom-review-selection.test.js`. Thử hết lỗi đọc rồi thêm lại, xác nhận cả hai từ còn nguyên và không có bản ghi trùng.

### Z2 · P1 · Export xóa từ trước khi kiểm chứng reader đã nhập

`scripts/userscript/popup-nom-review.js:203` biến lỗi đọc JSON thành một object rỗng. Bước sau loại tất cả từ đã gửi khỏi GM storage. Trong jsdom, phản hồi HTTP 200 có body không đọc được làm hàng đợi một phần tử trở thành `[]`. Reader thực tế trả ba số `added`, `already_present`, `total`. Ngoài ra client gửi toàn bộ hàng đợi trong một POST, còn reader giới hạn body ở 1.048.576 byte. Một fixture hợp lệ gồm 900 từ, context 500 chữ “ệ”, tạo 1.379.591 byte. Gửi lại nguyên lô vẫn vượt giới hạn.

- [ ] Thêm test gọi nút Export với JSON lỗi, body rỗng, số đếm thiếu, số đếm hợp lệ có từ trùng và một từ mới thêm khi đang gửi. Giữ dữ liệu với mọi phản hồi không xác nhận đủ số phần tử. So khớp mục trong snapshot bằng danh tính của lần đánh dấu để giữ được lần đánh dấu mới.
- [ ] Chia lô theo số **byte UTF-8 của JSON cuối cùng**, kể cả dấu ngoặc, dấu phẩy và ký tự được escape. Chỉ xóa từng lô sau khi các số đếm nguyên, không âm và `added + already_present` bằng kích thước lô. Nếu lô hai lỗi, hiển thị phần còn lại để lần sau tiếp tục. Đối với một mục đơn vượt trần, giữ mục và báo lỗi có thể xử lý.
- [ ] Đối chiếu với `book-translator/scripts/reader/routes_entries.py`, `scripts/reader/nom_review_queue.py` và `tests/test_reader_routes.py`. Bổ sung fixture hai phía cho giới hạn byte, phản hồi thành công, cấu trúc sai và gửi lại sau mất phản hồi. Ghi hợp đồng của userscript public ở `docs/local-mode.md` và `book-translator/docs/instructions/server-nom.md`.
- [ ] Chạy các test export ở zoopdog và `.venv/bin/python -m pytest -n0 tests/test_reader_routes.py -k importing_a_nom_review_queue` ở book-translator. Lô nhiều hơn 1 MiB phải nhập hết qua nhiều POST, kể cả khi một phản hồi bị mất giữa chừng.

### Z3 · P1 · Lệnh verify mặc định không dựng được từ checkout có repo anh em

`scripts/test-isolated.js:30` chạy builder trong thư mục tạm. Builder CJK tìm `../book-translator/memory/japanese_loanword_learned.csv` tương đối với thư mục đó. Trên Node 24, `make verify` dừng trước khi chạy các test, dù hai repo nằm cạnh nhau ở checkout thật. Cùng checkout và phiên bản Node, truyền `BOOK_TRANSLATOR_DIR` tuyệt đối thì verify chạy hết. Workflow Verify chỉ checkout zoopdog. Một phụ thuộc khác là jsdom cho test hành vi ruby, hiện được tìm qua đường dẫn online-dict hoặc thư mục cá nhân và test bị skip khi không tìm thấy.

- [ ] Trong `test/isolated-verification.test.js`, chạy với checkout độc lập và HOME tạm. Chuẩn bị một fixture CSV tối thiểu có từ vay mượn tiếng Nhật, truyền đường dẫn tuyệt đối vào **mọi** subprocess build và test của lần verify. Kiểm tra cả nội dung được nhúng. Khi người chạy chủ động chỉ định checkout thật, giữ cách chạy tích hợp đó.
- [ ] Khai báo phiên bản jsdom dùng cho test trong `package.json` và lockfile, dùng phân giải module thông thường từ `test/cjk-ruby-userscript.test.js`. Cho CI lỗi nếu phụ thuộc test đã khai báo bị thiếu. Duy trì việc builder phát hành yêu cầu đúng dữ liệu sản xuất.
- [ ] Chạy `npm ci` và `make verify` trên Node 24 với duy nhất checkout zoopdog, rồi chạy lần nữa với checkout book-translator thật qua biến môi trường. Xác nhận các test hành vi CJK đã thực thi trong cả hai trường hợp. Ghi cách dùng fixture và dữ liệu thật vào `docs/build.md`.

### Z4 · P2 · Manifest phát hành bỏ sót CSV được nhúng vào userscript

`scripts/build-cjk-ruby-userscript.js:81` nhúng dữ liệu từ book-translator vào cả bản public. Danh sách đầu vào ở `scripts/lib/release-manifest.js:94` chỉ gồm các đường dẫn nội bộ. Trong thư mục tạm, tôi đổi một gloss trong CSV, dựng lại public script và so sánh SHA-256. Asset thay đổi, nhưng `assertReleaseInputsUnchanged` vẫn chấp nhận hai snapshot đầu vào là giống nhau. Hash asset nhận ra nội dung đầu ra, còn nguồn CSV đã dùng để dựng thì chưa được ghi nhận.

- [ ] Trong `test/release-manifest.test.js`, chạy lại hai snapshot với cùng commit và hai bản CSV như trên. Yêu cầu preflight báo đúng đầu vào đã đổi. Thêm ca mất CSV sau snapshot đầu.
- [ ] Để builder và manifest dùng chung hàm định vị CSV. Ghi tên logic, số byte và SHA-256 của dữ liệu ngoài repo, kiểm tra lại trước khi công bố. Nếu ghi revision repo anh em, vẫn lưu hash của byte thực tế vì CSV có thể có thay đổi chưa commit.
- [ ] Chạy `node --test test/release-manifest.test.js test/release-make-order.test.js`. Thử dựng hai lần từ cùng snapshot và xác nhận bước kiểm tra phát hiện thay đổi mà không cần tạo release.

### Phối hợp quy tắc shard với book-translator

Mục B6 trong kế hoạch book-translator ngày 28/11 ghi nhận cùng từ `Straße` được hai bộ ghi xếp vào hai shard khác nhau. Cả 6.907 dòng hiện có đều khớp phép kiểm kê của Python. Ghép test Node, test Python và bảng ví dụ chung vào cùng một thay đổi trước khi chỉnh thuật toán. Chạy lại `node --test test/user-nom-entries-shards.test.js` sau khi cập nhật fixture.

### Kết quả kiểm tra ngày 28/11

Trên Node 24.22.3, hai lần chạy `make verify` mặc định đều dừng ở builder CJK do thiếu đường dẫn CSV trong thư mục tạm. Cả hai lần chạy với `BOOK_TRANSLATOR_DIR` trỏ đến checkout thật đều hoàn tất: **593 ca đạt, 2 ca bỏ qua, 0 ca lỗi**. Tệp sinh khớp nguồn, TypeScript và ESLint đạt. Phép thử export, lỗi đọc storage và thay đổi CSV giữa hai snapshot sử dụng dữ liệu tạm. Không phát hành asset trong lần rà soát.
