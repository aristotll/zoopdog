# Ba bố cục Popup style mới (2026-12-29)

Trong menu **Popup style** của trang demo và popup userscript Public/Local,
chọn một trong ba kiểu sau. **Standard** vẫn mặc định; Look, View và Large
Type độc lập với lựa chọn này, không thay đổi dữ liệu từ điển.

| Kiểu | Bố cục và lý do |
| --- | --- |
| Sense Mosaic | Ô nghĩa theo lưới tự co giãn, thứ tự đọc từ trái qua phải, trên xuống dưới. Dòng Hán–Nôm chiếm cả hàng ở đúng chỗ của nó, không đảo thứ tự. Nếu thẻ hẹp, lưới tự chuyển thành một cột. Peek vẫn giữ cách đọc cũ. |
| Interlinear Ledger | Từng nghĩa là một dòng sổ riêng: dạng chữ nguồn (nếu thật sự có), từ loại (nếu có), rồi nghĩa. Không tạo nhãn, phát âm, ví dụ hay liên kết ngữ nghĩa mới. |
| Anchor Reader | Tên mục bám theo vùng đọc khi cuộn một danh sách nghĩa dài; mục sau đẩy mục trước ra khỏi vùng đọc. Trên mobile dock, thanh công cụ đóng/cài đặt hiện có vẫn chiếm vị trí bám, tên mục không chồng lên. |

## Nguồn cảm hứng thiết kế

Không nhập mã hoặc thư viện mới từ những dự án này; chỉ áp dụng nguyên tắc bố cục phù hợp với DOM và dữ liệu hiện có.

- [aarohmankad/every-layout](https://github.com/aarohmankad/every-layout): bố cục nội tại, thích ứng với độ rộng của thành phần thay vì chỉ kích thước màn hình. Sense Mosaic áp dụng lưới tự co giãn, không lèn lại thứ tự bằng dense grid.
- [jakewvincent/HTML-interlinear-gloss](https://github.com/jakewvincent/HTML-interlinear-gloss): trình bày thông tin ngôn ngữ theo các tầng. Interlinear Ledger chỉ xếp các trường thật đã có, không suy diễn liên kết hình vị hay dịch thuật.
- [HCY-ASLEEP/hugo-PaperMod-Mod-Sidebar-Toc](https://github.com/HCY-ASLEEP/hugo-PaperMod-Mod-Sidebar-Toc): chỉ mục bám khi cuộn. Anchor Reader áp dụng ý tưởng bám theo mục từ, không thêm thanh điều hướng và không thay đổi chức năng pin.

## Kiểm tra

Các kiểm tra cấu trúc và lưu lựa chọn trong
`test/popup-styles-1229.test.js` và kiểm tra giao thức frame trong
`test/popup-runtime.test.js` chạy với dữ liệu giả; CSS của các kiểu chỉ
áp dụng trong vùng popup. Không đổi vị trí gốc của popup hay giao tiếp với
server local. Để chạy kiểm tra tập trung:

```sh
node --test test/popup-styles-1223.test.js test/popup-styles-1226.test.js test/popup-styles-1229.test.js test/popup-runtime.test.js
make check-types lint
```

Chưa xác minh trên iPhone thật hoặc Stay/Safari thật. Kiểu bám đầu mục chỉ dùng
CSS sticky; không thêm mã theo dõi cuộn hay yêu cầu quyền mới.

Kiểm tra Chromium (không dùng từ điển hoặc tài khoản thật trong trình duyệt):
`CHROMIUM_EXECUTABLE=/path/to/chromium PLAYWRIGHT_MODULE=/path/to/playwright node test/browser/popup-layouts.js`.
Có thể đặt `ZOOPDOG_POPUP_SCREENSHOTS` để lưu ảnh. Trình kiểm tra dùng
đúng route demo, iframe sandbox và cả hai userscript lắp ráp từ nguồn.
Nó kiểm tra lưới và thứ tự nghĩa, các tầng của Ledger, bám tiêu đề, lựa chọn
được lưu, pin, thoát bằng Escape, không gọi lại tra cứu khi chỉ đổi kiểu,
không tràn ngang ở 390 và 1280 px. Dữ liệu kiểm thử cố ý có chuỗi dài và
ký tự Nôm hiếm; kiểm tra tính nguyên vẹn chuỗi không phải là xác nhận font
hiển thị trên thiết bị thật.
