# Zoopdog: rà soát sau khi tích hợp, 2026-12-10

## Mốc đã đồng bộ

- Đã rà soát [`claude/blissful-fermat-mzmlon` tại `5ba1479`](https://github.com/aristotll/zoopdog/commit/5ba147916a898630f3e25cc75b35f6f21713b61d). Đây là bản người dùng đã push; không dùng `master` cũ làm mốc kỹ thuật. [`master` vẫn ở `4fe4f7a`](https://github.com/aristotll/zoopdog/commit/4fe4f7af5ba9d911942091dd23ec11b34e958f58).
- [So sánh với `7b2301b`](https://github.com/aristotll/zoopdog/compare/7b2301b3983120add8bcbaa5971e52e77d62690e...5ba147916a898630f3e25cc75b35f6f21713b61d): thêm 4 commit, không đi sau; chỉ workflow và tài liệu rà soát cũ khác. Ref topic cũ không còn resolve, nhưng mã đã nằm trong ancestry của nhánh tích hợp. Không cần phục hồi hay merge lại topic cũ.
- Đã kiểm tra cả hai phần: thay đổi của người dùng trong workflow và các đường mã vừa tích hợp (khóa ghi từ điển, deadline và tra cache, biểu mẫu Nôm, màu theo tab, smoke trình duyệt). Bản kế hoạch này chỉ thêm Markdown trên nhánh riêng; không đụng dữ liệu từ điển, phát hành hoặc triển khai.
- Đề nghị sửa mục P1 trước. Ba mục P2 độc lập, có thể triển khai song song nhưng chỉ đánh dấu hoàn thành sau khi có ca hồi quy riêng.

## P1 · Deadline web không giải thoát khi đọc IndexedDB bị treo

**Hiện trạng.** Hạn chế thời gian cho metadata, tải payload và digest đã có; ca seed cache rồi giữ metadata đã qua ở lượt triển khai. Nhưng [`readInstalled` chờ adapter không qua deadline](https://github.com/aristotll/zoopdog/blob/5ba147916a898630f3e25cc75b35f6f21713b61d/zd-extension/js/zd-dictionary-runtime.js#L183-L188), cả lúc [khởi động](https://github.com/aristotll/zoopdog/blob/5ba147916a898630f3e25cc75b35f6f21713b61d/zd-extension/js/zd-dictionary-runtime.js#L266-L286) và [khôi phục sau lỗi](https://github.com/aristotll/zoopdog/blob/5ba147916a898630f3e25cc75b35f6f21713b61d/zd-extension/js/zd-dictionary-runtime.js#L211-L241). [Đồng hồ chỉ abort signal](https://github.com/aristotll/zoopdog/blob/5ba147916a898630f3e25cc75b35f6f21713b61d/zd-extension/js/zd-dictionary-runtime.js#L357-L376), nên nếu thao tác IndexedDB không settle thì trạng thái cuối, thao tác tra và Retry vẫn không tiến.

**Bằng chứng.** Chạy chính coordinator ở `5ba1479` với adapter giả chỉ giữ `readState()`, và deadline 5 ms. Sau khi abort: 0 request metadata, 0 cập nhật trạng thái, promise vẫn pending, `ensureReady()` tiếp theo vẫn trả cùng promise. Đây là bằng chứng ranh giới thời gian trong mã, không khẳng định một lỗi IndexedDB đã xảy ra trên thiết bị người dùng.

**Triển khai.** Bao lần đọc đầu và lần đọc ở đường lỗi bằng deadline có thể kết thúc kể cả khi API không nhận signal; nếu đã hết hạn, không khởi động thêm lần đọc bắt buộc. Dùng snapshot đã quan sát để trả stale, hoặc unavailable với Retry nếu chưa có snapshot. Phân biệt lỗi I/O lưu trữ với lỗi mạng. Với thao tác ghi, một cuộc đua promise không đủ: chặn trước CAS và hủy transaction thực khi có thể; không tạo một lượt ghi mới khi lượt ghi cũ chưa biết kết quả, không báo thất bại rồi lại ghi muộn.

**Red → green.** Điều khiển đồng hồ, giữ lần đọc đầu và lần đọc xử lý lỗi riêng rẽ: cả hai kết thúc trong ngân sách, Retry bắt đầu lần mới và kết quả cũ không đổi UI. Thêm Chromium fixture với DB adapter bị giữ, giữ nguyên ca cache + metadata treo và hai tab CAS đã có. Với transaction đã bắt đầu, thêm ca tách biệt chứng minh hủy hoặc chờ kết quả an toàn; không mô phỏng thành công bằng cách chỉ bỏ qua kết quả commit.

## P2 · Lookup nền có thể hủy Preview Nôm dù người dùng không sửa gì

**Hiện trạng.** Phản hồi GET đến muộn đã không ghi đè chữ Nôm đang nhập. Nhưng [`refresh(true)` vẫn gọi `resetPreview()` vô điều kiện](https://github.com/aristotll/zoopdog/blob/5ba147916a898630f3e25cc75b35f6f21713b61d/scripts/userscript/local-nom-order-form.js#L73-L89); [debounce gọi nó 400 ms sau khi sửa từ](https://github.com/aristotll/zoopdog/blob/5ba147916a898630f3e25cc75b35f6f21713b61d/scripts/userscript/local-nom-order-form.js#L116-L131). Nếu người dùng nhập chữ Nôm và bấm Preview trong khoảng đó, [POST đúng giá trị bị loại vì generation đã đổi](https://github.com/aristotll/zoopdog/blob/5ba147916a898630f3e25cc75b35f6f21713b61d/scripts/userscript/local-nom-order-form.js#L150-L174).

**Bằng chứng.** Chạy hàm gắn sự kiện và bộ generation thật, giả DOM/transport: cùng POST preview `bạn → 伴`, cùng phản hồi hợp lệ, không đổi trường nào. Khi không chạy debounce, diff xuất hiện và có Confirm; chạy debounce trong lúc POST chờ thì không render diff, Confirm vẫn ẩn. Không gửi ghi thật và không kết luận đã đổi dữ liệu phía server.

**Triển khai.** Tách đổi ngữ cảnh người dùng khỏi làm mới danh sách gợi ý. Lookup nền theo đúng term/chế độ/phiên chỉ cập nhật options; không reset generation, status ghi hoặc preview đang hiển thị nếu fingerprint trường có nghĩa không đổi. Chỉ reset khi thao tác người dùng thật sự đổi payload hoặc một giá trị mặc định được áp dụng làm payload đổi. Giữ kiểm tra revision lúc Confirm.

**Red → green.** Dùng timer giả để POST đang chờ trước 400 ms, sau đó cho GET chạy và lần lượt đảo thứ tự hai phản hồi. Diff/Confirm còn hợp lệ khi nội dung không đổi; vẫn loại được preview cũ khi đổi term, chế độ, rendering, hoặc phiên modal. Có thêm ca đã hiển thị diff rồi GET nền đến sau, và ca revision conflict vẫn yêu cầu preview lại.

## P2 · Lỗi ghi dấu chủ khóa có thể để lại khóa rỗng

**Hiện trạng.** Khóa liên tiến trình đã dùng chung theo tên nguồn canonical. Nhưng [tạo thư mục khóa trước rồi mới ghi file `owner`](https://github.com/aristotll/zoopdog/blob/5ba147916a898630f3e25cc75b35f6f21713b61d/scripts/lib/dictionary-source-lock.js#L34-L46), và [chỉ dọn khi đọc được marker đúng](https://github.com/aristotll/zoopdog/blob/5ba147916a898630f3e25cc75b35f6f21713b61d/scripts/lib/dictionary-source-lock.js#L52-L57). Khi ghi marker lỗi lúc vừa lấy khóa, dữ liệu chính không hỏng nhưng khóa rỗng còn lại, trong khi hướng dẫn khôi phục mặc định yêu cầu xem PID.

**Bằng chứng.** Thay đúng ranh giới filesystem của hàm khóa thật: tạo thư mục thành công, giả `ENOSPC` khi ghi marker, lần đọc marker trả `ENOENT`. Lượt đầu trả lỗi ghi; thư mục vẫn tồn tại; lượt thứ hai báo “Dictionary is busy” chẳng có writer đang chạy.

**Triển khai.** Tách rõ giai đoạn tạo khóa, xác nhận quyền sở hữu và thực hiện sửa. Đảm bảo lỗi trước khi ghi marker có rollback chỉ cho artifact do lượt hiện tại vừa tạo. Có thể dùng một file khóa exclusive, giữ handle và kiểm tra định danh trước khi unlink, hoặc xử lý riêng rollback takeover của thư mục rỗng với bảo vệ định danh tương ứng. Không được dọn marker của owner khác. Cập nhật quy trình nhận biết khóa rỗng/marker hỏng sau sự cố và không tự xóa khóa có người đang dùng.

**Red → green.** Tiêm `ENOSPC`/lỗi ghi ở đúng giai đoạn; bản cũ để khóa rỗng, bản mới cho chạy lại hoặc trả hướng dẫn phục hồi xác định được, không ghi dữ liệu chính. Kiểm tra song song khóa có owner khác không bị xóa, lỗi từ writer giải phóng chỉ khóa của nó, và alias canonical vẫn không cho phép hai import ghi đồng thời.

## P2 · Merge trên nhánh tích hợp chưa kích hoạt Verify

**Hiện trạng.** [Danh sách nhánh push trong Verify](https://github.com/aristotll/zoopdog/blob/5ba147916a898630f3e25cc75b35f6f21713b61d/.github/workflows/verify.yml#L1-L8) có thêm tên topic cũ, không có nhánh tích hợp hiện hành. Tại mốc rà soát, API Actions trả **0** run dạng push và **0** run dạng PR cho `5ba1479`. Đó không phải kết luận kiểm thử đỏ; chỉ chưa có kết quả CI GitHub cho chính merge này. [First-party và external smoke đã được tách](https://github.com/aristotll/zoopdog/blob/5ba147916a898630f3e25cc75b35f6f21713b61d/.github/workflows/verify.yml#L25-L55); giữ ranh giới đó.

**Triển khai.** Cho nhánh tích hợp thực tế chạy Verify trên push, hoặc dùng một convention bền vững nếu chủ repo thường xuyên đổi tên nhánh. Thêm `workflow_dispatch` để xác minh lại một đầu nhánh đã push mà không cần commit giả; giữ quyền đọc, không phát hành và không cần token deploy. Đừng dùng filter quá rộng nếu không cần chạy khi chỉ cập nhật văn bản.

**Red → green.** Kiểm tra cấu hình với mẫu event của nhánh tích hợp mới, default, topic cũ và PR. Khoản hoàn thành cuối là nhìn thấy Verify chạy đúng SHA mới trên nhánh tích hợp; xác minh kiểm thử first-party vẫn bắt lỗi 404/script nội bộ, còn lỗi fetch font/audio ngoài origin chỉ ảnh hưởng job thông tin.

## Kiểm chứng và giới hạn

Ba bài tái hiện của lượt rà soát này dùng mã đúng SHA tích hợp với ranh giới tổng hợp (filesystem, route/DOM, hoặc adapter); kiểm tra trigger/run lấy từ GitHub. Không chạy lại toàn bộ suite trên merge. Lượt triển khai gần nhất của mã runtime `7b2301b` đã chạy `make verify` (670 qua, 3 bỏ qua, lint sạch), Chromium offline 9/9 và first-party smoke qua. Diagnostic external báo không lấy được Google Fonts/Wikimedia từ môi trường kiểm thử; không suy ra dịch vụ đó ngừng hoạt động toàn cầu. Không dùng dữ liệu thật của người dùng.
