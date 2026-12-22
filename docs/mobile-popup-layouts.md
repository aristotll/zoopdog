# Bố cục popup Zoopdog trên điện thoại

Trong popup của userscript, mở **Appearance → Mobile layout**. Nếu đã chọn
một bố cục mới, mở **⋯** để quay lại phần cài đặt. **Classic** mặc định và vẫn
giữ cách đặt popup, pin, Look và View cũ. Tùy chọn chỉ áp dụng khi trình duyệt
báo ngón tay là con trỏ chính; không thay đổi demo trên website.

| Bố cục | Cách dùng |
| --- | --- |
| Quick Sheet | Xem từ, chữ Hán–Nôm và nghĩa đầu gần đáy; **More** mở toàn bộ kết quả. |
| Inline Gloss | Chèn một thẻ ngay sau đoạn văn đang đọc; vị trí câu gốc không đổi. Với liên kết, vùng nhập, shadow DOM hoặc khối không phù hợp, dùng thẻ đáy thay vì sửa vùng đó. |
| Word Chip | Một dòng có dấu lược khi thiếu chỗ; mở **More** để đọc đủ. |
| Study Card | Mặt trước hiện từ và chữ Hán–Nôm; bấm **Reveal** để tự kiểm tra nghĩa. Không tự sinh ví dụ hoặc phát âm không có trong dữ liệu. |
| Compare | Trên điện thoại đổi giữa **Meaning** và **Script**; vùng hiển thị rộng cho hai cột nếu cả hai có dữ liệu. Không ẩn kết quả chỉ có một loại dữ liệu. |
| Context Lens | Xem trích đoạn từ trang, đánh dấu đúng từ đang tra, rồi xem tất cả các nghĩa. Không dự đoán nghĩa của từ trong câu. |
| Lookup Trail | Quay lại tối đa tám lần tra trong phiên trang. Không gửi yêu cầu mới, không ghi lịch sử vào bộ nhớ lâu dài. Mục cũ chỉ để đọc; rời kiểu này sẽ xoá danh sách. |

**⋯ → Page annotations** độc lập với bố cục popup. **All (existing)** giữ nguyên
tất cả; có thể chọn Kana, Jyutping, Hán–Nôm, Reveal on tap hoặc Off. Các tuỳ chọn
rút gọn chỉ lọc lớp hiển thị do Zoopdog tạo, không xoá ruby của trang, không
đổi luật phân tích hay gọi lại dịch vụ. Chú âm Zoopdog trong các nút và vùng
điều hướng có đánh dấu ngữ nghĩa được ẩn ở các chế độ rút gọn. Reveal on tap và
bộ lọc riêng Kana/Jyutping cần trang đang chạy ở kiểu ruby; nhãn overlay CJK
được ẩn ở chế độ rút gọn vì có thể ghép nhiều loại cách đọc trong một nhãn.
Giá trị lưu trong trình quản lý userscript cho từng bản Public/Local, không
lưu trong localStorage của website.

**Lý do thiết kế:** trên màn hình nhỏ, tra một từ không nên che nhiều đoạn văn
hoặc buộc người đọc cuộn qua thiết lập. Bố cục mới giữ **Đóng** và nút mở
cài đặt ở đầu, dùng vùng nhìn thấy thật khi đặt thẻ đáy, và không thêm cử chỉ
bắt buộc. Đổi bố cục dùng lại kết quả đang có, kể cả các hành động gốc của
Local. Các bố cục mới không dùng pin hoặc View cũ; chọn Classic để quay lại.

Kiểm thử: `node scripts/browser-mobile-popup.js` (Playwright + Chromium).
Đặt `ZOOPDOG_MOBILE_SCREENSHOTS` tới thư mục muốn lưu các ảnh dữ liệu giả.
Để duyệt trên máy thật trước khi phát hành, cần thử Safari + trình quản lý
userscript trên iPhone và Android, đặc biệt khi thanh địa chỉ thu/phóng,
xoay ngang, hoặc đọc trong iframe.
