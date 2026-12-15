# Giao diện Zoopdog

**Classic** vẫn là mặc định; **Reading Room** là tùy chọn dùng nền giấy ấm, thẻ màu kem,
viền nâu dịu và kiểu chữ serif cho tiêu đề. Hai chế độ dùng cùng nội dung, tác vụ và điều
khiển. Màu có ý nghĩa riêng (thanh điệu, loại âm, cảnh báo và dấu trên trang nguồn)
không được thay đổi vì chủ đề.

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
