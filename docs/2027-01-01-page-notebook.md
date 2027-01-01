# Sổ đọc trên trang: ba kiểu ghi chú từ vựng

Thay đổi này nối tiếp Duet claude/web-inspired-styles-aax5bb
(2a4a080e0b2198a4934180fe521418b9f3aeff49), hai commit trước nhánh
chủ claude/blissful-fermat-mzmlon (82087ef8c68cd3cf668e5177929e12d92397f546).
Duet đã triển khai Tone line, Sentence strip và kiểu chữ trộn; không làm lại chúng.
Các bố cục popup Study Card, Lookup Trail và Page notes dưới/bên cạnh từ cũng giữ nguyên.

## Dùng thử

Mở thẻ tra từ của Public hoặc Local userscript, chọn **Appearance → Page notes**.

| Kiểu mới | Cách đọc khác nhau |
| --- | --- |
| **Page folio · endnotes** | Đọc văn bản trước, sau đó mở một sổ ghi chú có số thứ tự theo vị trí trên trang; mỗi mục ghi từ vừa tra, nghĩa ngắn có trong kết quả và nút quay lại đúng vị trí. |
| **Word register · A–Z** | Tra lại nhanh theo cách viết tiếng Việt; nhóm cùng cách viết nhưng vẫn giữ từng lần gặp và từng nghĩa. Tìm kiếm không bỏ dấu (NFC và không phân biệt chữ hoa); không suy diễn quan hệ ngữ nghĩa. |
| **Recall deck · self-check** | Ôn lại các lần tra trong thứ tự đã chọn, che nghĩa trong sổ, tự nhớ rồi Reveal/Hide, Previous/Next. Không chấm điểm, không gắn nhãn đã học. |

Chỉ lần tra do bấm/chạm mới được giữ. Một vị trí đã lưu không tăng số đếm
khi bấm lại; hai vị trí cùng từ thì khác nhau. Nút nhỏ ở dưới trang chỉ xuất hiện
sau lần lưu đầu. Đóng sổ không mất dữ liệu; đổi giữa ba kiểu giữ các ghi chú,
quay về Off hoặc kiểu ghi chú dưới/bên cạnh từ thì xoá sổ. Giá trị kiểu hiển
thị được lưu bằng trình quản lý userscript; nội dung sổ không được lưu qua tải lại trang.

Mở lại sổ hoặc bấm **Return to source** sẽ kiểm tra gốc còn đúng hay không.
Nếu trang đổi node hoặc nội dung gốc, mục đó hiện **Source changed** và không
nhảy đến một từ trùng cách viết ở nơi khác. Phần tra từ gốc vẫn không thay
đổi, nguồn không được chèn chữ hay ngắt node, và không đổi lựa chọn văn bản
của người dùng. Trình duyệt có CSS Custom Highlight thì hiện một dấu chỉ vị
trí ngắn sau khi nhảy; trình duyệt cũ chỉ cuộn đến nguồn. Giới hạn 48 lần tra,
không xoá mục cũ một cách âm thầm; bỏ một mục nếu muốn lưu thêm.

## Nguồn và quyết định thiết kế

Nguồn tham khảo mở ngày 2027-01-01, dùng nguyên lý thiết kế chứ không sao chép mã:

- [TEI Lite — Notes](https://www.tei-c.org/Vault/P4/Lite/U5-notes.html): ghi chú
  in truyền thống có thể nằm ở cuối và trỏ về đoạn gốc. Page folio tách ghi
  chú khỏi dòng đọc, vẫn cho phép quay về chính xác nơi tra. Không chèn
  dấu số vào văn bản vì trang web là tài liệu của host.
- [KOReader / GitLab — release notes](https://gitlab.com/koreader/koreader/-/tags):
  trình đọc phân biệt chú thích, vị trí gốc và lịch sử từ vựng. Register là
  một mục lục phiên đọc, không phải lịch sử toàn thiết bị hoặc bản sao từ điển.
- [Anki — Getting Started](https://docs.ankiweb.net/manual/getting-started):
  thẻ có mặt câu hỏi và câu trả lời. Recall deck dùng nguyên lý nhớ trước
  khi lật đáp án, không sao chép thuật toán khoảng cách ôn tập hoặc dữ liệu.
- [W3C Ruby styling](https://www.w3.org/International/articles/ruby/styling.en.html):
  bảo toàn cấu trúc ruby tương ứng với chữ gốc. Các kiểu mới chỉ dùng các span
  chính xác mà lookup gốc tìm được, không tráo ruby hay đọc lẫn rt vào từ vựng.
- [Kiten (KDE)](https://apps.kde.org/kiten/): công cụ tra cứu có các cách truy cập
  khác nhau bên cùng dữ liệu. Không thêm bộ từ điển hoặc âm đọc tự sinh; register
  là đường truy cập bổ sung vào kết quả đã có.

Không thêm tìm kiếm toàn văn tự động hoặc thu thập tất cả từ trên trang; chúng
sẽ lặp Sentence strip hoặc tạo nhiều yêu cầu hơn. Không thêm thư viện runtime,
không sửa dữ liệu từ điển, không gọi nhà cung cấp từ giao diện sổ và không lưu
nội dung sổ lên Mac. Bố cục sáng, kích thước nút tối thiểu 44px, cuộn nội bộ.
Nút Close/Escape thu lại sổ để trả chỗ cho văn bản. Các chế độ hiện tại vẫn
là mặc định.

## Ảnh kiểm thử thật

![Ba kiểu sổ đọc 390px, ảnh trình duyệt thật](screenshots/page-notebook/mobile.png)

[Xem folio desktop 1280×844](screenshots/page-notebook/desktop.png) · [Word register 390×500, giả lập phần hiển thị còn lại khi bàn phím mở](screenshots/page-notebook/keyboard-space.png).

## Kiểm thử

```sh
node --test test/page-words.test.js test/stay-compat.test.js
make check-types lint quality-ratchet-check
PLAYWRIGHT_MODULE=/path/to/playwright-core \
CHROMIUM_EXECUTABLE=/path/to/chromium \
ZOOPDOG_NOTEBOOK_SCREENSHOTS=/tmp/zoopdog-notebook \
node test/browser-page-notebook.js
```

Fixture trình duyệt dùng chính Public/Local userscript được ghép từ builder,
dữ liệu giả, chặn mọi kết nối ngoài, 320px/390px cảm ứng và 1280px chuột; 500px chiều cao lúc tìm kiếm được focus (giả lập không gian bàn phím, không phải bàn phím native). Không phải
ảnh mockup vẽ lại. Kiểm tra markup nguồn không bị đổi, nhóm đúng dấu tiếng Việt,
đổi tùy chọn thật, giấu đáp án khi chuyển thẻ, trả về nguồn không đổi selection,
bố cục không tràn ngang và kích thước điều khiển. Native Stay/iPhone, trang thật
và hiệu suất mạng của server thật chưa được xác minh. Notebook không hỗ trợ
shadow-root, form, link, nội dung ẩn rõ ràng hoặc vùng code; khi trang động
thay đổi văn bản, sổ chỉ giữ nghĩa cũ và không còn trỏ nhầm đến nguồn.

Kết quả cloud (Chromium 159.0.8154.112, npm ci đúng lockfile, base dictionary
đúng bản ghim): make verify **1188 đạt, 3 skip, 0 lỗi** (bao gồm hai test
Chromium page readings); build/minify, generated file, TypeScript, ESLint,
Prettier và 6/6 quality-ratchet đều đạt. Fixture notebook thực tế
320/390/1280px cũng đạt cả ba, có kiểm tra dùng phím Shift trong ô tìm kiếm
không bật pin popup. Ảnh được chạy lại với mã cuối cùng và rà soát trực quan.
