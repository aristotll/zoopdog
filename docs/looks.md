# Giao diện Zoopdog

**Classic** vẫn là mặc định. **Reading Room** giữ nền giấy ấm và tiêu đề serif như trước.
Danh sách đầy đủ các Look của website (kể cả Bento, Air mail, Gạch bông và Highlighter
từ 2026-12-23) nằm trong [look.md](look.md).
Năm lựa chọn sau thay cả cách bố trí, không chỉ bảng màu:

| Look | Trên website | Trong thẻ từ điển và công cụ Zoopdog |
| --- | --- | --- |
| Focus | Cột đọc hẹp, hai nút chính ở trang chủ xếp dọc, vùng nhập lớn hơn, các kết quả phương ngữ xếp lần lượt. | Tập trung vào từ đầu mục và định nghĩa; hộp thoại đặt trong khung đọc hẹp hơn. |
| Reading Desk | Trên desktop, hướng dẫn/dialect ở cạnh bản mẫu, bộ chọn phương ngữ ở cạnh kết quả, mục lục ở cạnh Notation Guide. Trên điện thoại các nhóm trở lại một cột. | Tách phần phát âm và nhóm thao tác bằng thanh nhỏ trong thẻ; không ép sidebar vào thẻ hẹp. |
| Compact | Khoảng cách nhỏ hơn cho biểu mẫu, danh sách và kết quả; vẫn giữ vùng bấm lớn trên màn hình cảm ứng. | Định nghĩa và hộp thoại gọn hơn; không bỏ thao tác. |
| Gallery | Thẻ lớn và thoáng hơn, khoảng cách rõ giữa các nhóm kết quả và phần hướng dẫn. | Từ đầu mục có khối riêng; hộp thoại và thẻ có khoảng cách rộng hơn. |
| Ledger | Các lối vào, kết quả phương ngữ và mục hướng dẫn dùng hàng có đường kẻ; nhãn và nội dung nằm cạnh nhau trên desktop, xếp dọc trên màn hình hẹp. | Mục từ và nghĩa phân cách bằng đường kẻ; khung và thanh thao tác phẳng, không che màu âm tiết hay trạng thái. |

Cả bảy chế độ dùng cùng nội dung, phím tắt, tác vụ và điều khiển. Màu có ý nghĩa riêng
(thanh điệu, loại âm, cảnh báo và dấu trên trang nguồn) không đổi theo Look.

- Website: mục **Look** trên thanh điều hướng của Trang chủ, Popup Dictionary,
  Pronunciation Generator, Homophone Generator và Notation Guide. Thẻ kết quả bên trong
  iframe đọc lựa chọn từ trang mẹ qua kênh thông điệp đã xác thực; iframe vẫn dùng
  `sandbox="allow-scripts"`. Lựa chọn dùng `localStorage["app.look"]` cho cùng origin và
  cập nhật giữa các tab cùng origin.
- Hai biến thể userscript Popup Dictionary: mục **Look** ở cuối thẻ định nghĩa của
  Zoopdog. Lựa chọn theo kho của từng userscript (`GM_getValue`, `GM_setValue`, cùng
  `app.look`), giữ qua tải lại và qua website, đồng bộ tab nếu trình quản lý hỗ trợ
  `GM_addValueChangeListener`. Giao diện chỉ áp dụng cho thẻ, hộp thoại, thanh công cụ
  và bảng hàng đợi Zoopdog tạo; không thay CSS của trang chủ hoặc đọc/ghi lựa chọn vào
  localStorage của trang chủ. Không đồng bộ giữa hai userscript, website hay thiết bị.
- Không áp dụng cho trang xác minh Google, chú thích (ruby) được chèn trong bài viết
  nguồn, hoặc màu đánh dấu liên kết/âm tiết có ý nghĩa. Không cập nhật bản phát hành
  userscript đã cài cho đến khi có bản phát hành riêng.

Nếu không có lựa chọn hợp lệ, Classic được dùng. Không ghi được bộ nhớ vẫn đổi được
giao diện đang mở; không lưu sang lần mở sau.

## Thêm giao diện

1. Thêm ID ổn định (chữ thường, số, dấu gạch ngang, tối đa 32 ký tự, bắt đầu bằng chữ)
   và nhãn ở bảng `options` trong `zd-extension/js/zd-looks.js`. Giữ Classic đầu tiên
   và giữ nguyên các ID cũ để lựa chọn đã lưu còn dùng được.
2. Thêm bộ biến CSS trong `css/look-tokens.css`, dưới các root có
   `data-app-look="<id>"` đã giới hạn đến Zoopdog. Các bộ giao diện không phải Classic
   dùng chung quy tắc trong `look-site.css` và `look-popup.css`; chỉ thêm CSS thành phần
   nếu thay đổi kiểu hiển thị ngoài bộ biến. Không đặt biến lên root của website bên thứ
   ba và không thêm mục tùy chọn vào từng trang.
3. Chạy `make build-pages` nếu thay đổi Pug, `make verify`, và
   `node scripts/browser-smoke.js --require` với Chromium/Playwright. Các bài kiểm thử
   trình duyệt sử dụng backend/dictionary fixture hoặc tài sản công khai đã ghim,
   không chạy trình quản lý userscript thật.

Có thể đặt `ZOOPDOG_LOOK_SCREENSHOTS` trỏ vào thư mục ngoài repo để bộ smoke test ghi
ảnh desktop (1100 px), điện thoại (390 px) và thẻ userscript với dữ liệu thử.

**Large Type** is a separate toggle next to Look. It enlarges the website reading
areas and dictionary cards and makes key controls easier to tap without changing
the selected Look. The website remembers this size per browser profile; each
installed popup userscript remembers its own setting in the script manager.

## Hai bố cục đối chiếu

- **Script & Meaning** (Popup style): trong thẻ cho từng từ, những dòng Hán–Nôm có sẵn nằm ở một vùng và các nghĩa ở vùng kia. Popup hẹp xếp dọc; mục chỉ có một loại nội dung dùng cả hàng. Peek vẫn giữ đúng phần xem nhanh. Áp dụng cho trang thử và cả hai userscript, không tra lại từ hay thay giao diện trang đang đọc.
- **Contrast Pairs** (View của Homophones): chọn một phương ngữ đang bật rồi đối chiếu câu nhập với một từ hoặc cụm đồng âm đã hiện. Danh sách và nút Show all gốc vẫn ở bên dưới. Bộ chọn chỉ liệt kê tối đa 100 kết quả đã hiện khác nhau. Đổi View hoặc chọn cặp không gọi thêm nguồn và không phát âm. Cặp đang chọn chỉ nằm trong bộ nhớ của trang; View vẫn được lưu như các View khác.

## View: bố cục theo từng công cụ

**View** độc lập với Look và Large Type. Classic là mặc định; mỗi trang nhớ View riêng
trong cùng trình duyệt. Hai bản userscript nhớ View riêng qua bộ nhớ của trình quản lý
userscript, không ghi vào trang đang đọc.

- **Home / Launchpad:** bốn lối vào trực tiếp và ô thử phát âm; câu thử được truyền
  bằng fragment, không gửi tới máy chủ và không giữ trong URL đang mở.
- **Popup Dictionary / Peek, Deep Dive:** Peek hiện đầu mục và nghĩa đầu tiên có sẵn,
  cùng phát âm nếu công cụ đang hiển thị phát âm. Deep Dive mở các nghĩa và thao tác
  hiện có ngay trong thẻ; không tải lại từ. Bản website dùng sandbox như cũ.
- **Pronunciation / Dialect Compare:** đối chiếu từng đơn vị đầu vào bằng cùng bộ tính
  phát âm; trên màn hình hẹp chọn một cột mà không tắt phương ngữ. Câu dài có nút
  hiển thị thêm. Chuyển View không sửa văn bản hoặc tự phát âm thanh.
- **Homophones / Sound Map, Word List:** Sound Map xem kết quả đã tính theo cụm âm và
  phương ngữ đang bật; Word List tìm trong mục đã hiện, không thay đổi tổng số kết quả.
- **Notation / Reference, Explore:** Reference xem toàn bộ; Explore đi theo bốn nhóm
  ký hiệu và liên kết mốc sẵn có, giữ nguyên ví dụ âm thanh.

`make browser-smoke REQUIRE=1` kiểm tra các View trong Chromium. Đặt
`ZOOPDOG_VIEW_SCREENSHOTS` để chụp các trang mẫu ở 390 px và 1100 px.

## Popup style: kiểu riêng cho thẻ từ điển

Mục **Popup style** nằm cạnh phần chọn giọng trên trang Popup Dictionary và trong
thẻ của cả hai userscript. **Standard** giữ thẻ như trước; **Pocket** nén khoảng
cách, **Flashcard** đặt từ đầu mục ở giữa một khối riêng, **Glossary** trình bày
nghĩa thành các dòng có số và đường kẻ. Cả bốn giữ nguyên dữ liệu và thao tác.

Popup style độc lập với Look, View (Classic/Peek/Deep Dive) và Large Type.
Trang demo nhớ lựa chọn theo trình duyệt; mỗi userscript nhớ riêng qua trình quản
lý script. Không ghi vào bộ nhớ của website đang đọc. Đổi kiểu không tra từ lại.

Từ 2026-12-23 có thêm bốn kiểu, sau **Script & Meaning** trong cùng menu:

| Popup style | Thẻ trông thế nào |
| --- | --- |
| **Hanging** | Như trang từ điển in: từ đầu mục nằm ở cột lề trái, phát âm, các nghĩa và thao tác thụt vào bên phải sau một đường kẻ dọc. |
| **Chips** | Mỗi nghĩa là một viên bo tròn, xuống dòng như thẻ tag; chữ Hán–Nôm là ô vuông nền nhạt; từ loại là huy hiệu nhỏ bên trong. |
| **Sense line** | Các nghĩa treo trên một đường dọc, mỗi nghĩa một chấm tròn có viền (Hán–Nôm là chấm vuông), như dòng thời gian. |
| **Receipt** | Như tờ hoá đơn: từ đầu mục căn giữa trên đường kẻ đôi, các nghĩa cách nhau bằng nét đứt, mép dưới răng cưa. |

Bốn kiểu này chỉ dùng CSS thường (không lồng CSS), chạy được trên Safari của iPhone
qua Stay; dữ liệu, thứ tự và thao tác không đổi.

Từ 2026-12-26 có thêm ba kiểu lấy ý tưởng từ GitHub, sau **Receipt**
(`docs/2026-12-20-style-ideas-research.md`, "2026-12-26 round"):

| Popup style | Thẻ trông thế nào |
| --- | --- |
| **E-ink** | Theo yomitan-eink-css: huy hiệu từ loại rỗng (nền thẻ, viền và chữ màu mực), góc vuông, chấm đầu dòng vuông, đường kẻ mực 2 px giữa các mục; thẻ userscript không có bóng. |
| **Handout** | Theo tufte-css: nghĩa dùng chữ có chân cỡ đọc, từ đầu mục nghiêng không đậm, không chấm đầu dòng, từ loại là chữ nghiêng nhỏ thay cho huy hiệu, chỉ một đường kẻ mảnh giữa các mục. |
| **Pixel frame** | Theo NES.css: mỗi mục trong khung mực 4 px có góc pixel khuyết, từ đầu mục nằm trên mép trên của khung. |

## Workspace: Tile style

Trong Workspace, mở **Layout → Tile style**. **Board** là mặc định (ô của Workspace
như trước). Các kiểu khác chỉ vẽ lại cùng các ô, cùng thứ tự, kích thước, tiêu điểm
và nội dung:

| Tile style | Ô trông thế nào |
| --- | --- |
| **Window** | Cửa sổ máy tính kiểu cũ: viền mực 2 px, bóng đổ cứng 3 px, thanh tiêu đề kẻ sọc; tên ô và các nút nằm trên nền trắng giữa các sọc. |
| **Sticky wall** | Bảng trắng xám, mỗi ô là một tờ giấy nhớ (vàng, hồng, xanh lá, xanh dương lần lượt theo vị trí), góc dưới phải hơi vểnh. |
| **Cork board** | Riêng bảng ô là bảng bần lấm tấm; mỗi ô là thẻ trắng ghim bằng một đinh ghim đỏ ở giữa mép trên. |
| **Folder** | Mỗi ô là một bìa hồ sơ: phần đầu ô là tai bìa ở mép trên bên trái, phần dưới là mặt bìa màu giấy kraft. |
| **Pixel** (2026-12-26, theo NES.css) | Khung mực 4 px góc pixel khuyết, góc vuông, đường kẻ mực dưới đầu ô. |
| **Dashboard** (2026-12-26, theo Homer) | Thẻ bo tròn không viền, bóng mềm, một chấm trạng thái màu theo loại ô ở lề trái đầu ô. |
| **Callout** (2026-12-26, theo GitHub alerts) | Vạch màu 4 px ở mép trái và tên ô cùng màu, mỗi loại ô một màu (xanh, lục, tím, vàng đất, đỏ). |
| **Luna window** (2026-12-26, theo XP.css) | Cửa sổ Windows XP: khung xanh bo góc trên, thanh tiêu đề xanh bóng với tên ô màu trắng, mặt cửa sổ màu be. |

Lựa chọn lưu trong trình duyệt này (`localStorage["zoopdogWorkspaceTileStyle"]`),
tách khỏi các bố cục nên tệp bố cục xuất ra không mang theo; `workspace.html?reset`
đưa về Board. Không có chuyển động, không xoay hay phóng ô (các đường thanh điệu đo
theo chữ).

## Bố cục học theo từng bước

- **Dialect Deck** (View, Pronunciation): lật từng đoạn của câu bằng Previous/Next
  và xem cách đọc của mọi phương ngữ đang bật ngay trên cùng một thẻ bài, kể cả
  trên điện thoại. Cùng một bộ tách đoạn và cùng ký hiệu như Dialect Compare; đó
  vẫn là chế độ xem bảng khi cần đối chiếu cả câu cùng lúc. Sửa câu sẽ quay về đoạn
  đầu, đổi View không sửa câu hay bật/tắt phương ngữ.
- **Guide Panels** (View, Notation Guide): chọn các nhóm ký hiệu muốn mở. Màn hình
  rộng đặt hai khung cạnh nhau để đọc song song; điện thoại xếp thành một cột.
  Các liên kết tới nhóm vẫn mở đúng mục, kể cả khi khung đang đóng, và nút âm
  mẫu vẫn phát cùng âm thanh. Trình duyệt nhớ các nhóm đã chọn; không lưu văn bản
  người dùng nhập.
- **Contrast Pairs**: khi bộ đồng âm báo quá nhiều kết quả để hiển thị, View
  giải thích giới hạn và gợi ý thử câu ngắn hơn, thay vì báo không có mục khác
  để so sánh. Giới hạn, danh sách và cách tra không đổi.

Ý tưởng chọn và ghép công cụ từ bản thử nghiệm Workspace được áp dụng ở phạm vi
nhỏ trong Guide Panels. Không thêm một bộ chọn giao diện, một kho lưu riêng cho
toàn Workspace hay một bản sao của dữ liệu. Classic vẫn là mặc định.
