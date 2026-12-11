# Zoopdog: rà soát sau tích hợp, 2026-12-11

**Mốc rà soát:** [`claude/blissful-fermat-mzmlon` tại `69acaea9`](https://github.com/aristotll/zoopdog/commit/69acaea9d093ddb162124f1ee92df972bdcea664). [So với `b094bf3`](https://github.com/aristotll/zoopdog/compare/b094bf39a0e3ef8971e93d8bf16855ea09ede7f2...69acaea9d093ddb162124f1ee92df972bdcea664), nhánh tích hợp đi trước 5 commit, không đi sau; diff cuối chỉ thêm hai Markdown của lượt rà soát cũ. [`master` vẫn ở `4fe4f7a`](https://github.com/aristotll/zoopdog/commit/4fe4f7af5ba9d911942091dd23ec11b34e958f58). [Verify đúng SHA tích hợp](https://github.com/aristotll/zoopdog/actions/runs/48692915366) đã chạy: `verify` và `browser-smoke` đạt, job thông tin `external-asset-health` không đạt. Không lặp lại finding thiếu CI trên nhánh tích hợp.

Bốn mục dưới đây là tình huống mới: hai nhánh xử lý sau khi ghi, có xét việc watchdog đọc/ghi giờ độc lập; một lỗi dọn khóa sau khi đã ghi; và cách chọn màu khi một kết quả có nhiều liên kết. Không đề xuất lùi lại việc kiểm tra schema, bảo vệ preview Nôm, CAS hay transaction native.

## P2 · Lượt ghi timeout có thể báo không có cache dù tab khác vừa cài xong

**Bằng chứng.** [Watchdog ghi dùng controller riêng](https://github.com/aristotll/zoopdog/blob/69acaea9d093ddb162124f1ee92df972bdcea664/zd-extension/js/zd-dictionary-runtime.js#L363-L385), nhưng khi ghi lỗi, [`fail` vẫn quan sát DB bằng signal cũ của lượt đọc](https://github.com/aristotll/zoopdog/blob/69acaea9d093ddb162124f1ee92df972bdcea664/zd-extension/js/zd-dictionary-runtime.js#L213-L243). Khi ngân sách đọc đã hết, đọc thất bại ngay và fallback về snapshot lúc mở tab. Chạy coordinator thật với hai trạng thái tổng hợp: ban đầu trống, tab kia đã cài cache đúng lúc writer hiện tại trả lỗi không tiến triển. Kết quả của tab hiện tại là `unavailable`, chỉ có một lần đọc DB, dù adapter đã có generation B hợp lệ. Không khẳng định lỗi này đã xảy ra trên máy người dùng.

**Cách xử lý.** Sau khi writer đã có kết quả terminal và deadline đọc cũ hết, cho phép đúng một lần quan sát **chỉ đọc** với ngân sách phục hồi ngắn và độc lập. Nếu đọc được cache sử dụng được, cấp quyền tra cứu ngay và báo stale/đang dùng cache; chưa được báo current chỉ dựa trên pointer mạng cũ. Không bắt đầu lại giao dịch ghi, không kéo dài đợi khi DB tiếp tục treo, không bỏ qua tín hiệu hủy của transaction đang hoạt động.

**Red → green.** Dùng đồng hồ và hai adapter/coordinator có chung DB giả. Cold tab bị timeout sau khi peer commit: app được tra cache mà không phải bấm Retry; cache phải đúng revision/số mục hiện có. Thêm ca DB còn treo, đọc phục hồi bị treo, và writer vẫn chưa terminal: kết thúc đúng ngân sách ở ca đọc, không mở lần ghi chồng lên writer chưa biết kết quả. Giữ ca Chromium rollback và cold install đầy đủ.

## P2 · Sau khi thua CAS, trạng thái current vẫn có thể xác nhận snapshot cũ

**Bằng chứng.** [Nhánh current thông thường đã đọc lại DB](https://github.com/aristotll/zoopdog/blob/69acaea9d093ddb162124f1ee92df972bdcea664/zd-extension/js/zd-dictionary-runtime.js#L290-L314), nhưng [đường sau khi CAS thua chỉ đọc một snapshot trước lần fetch metadata](https://github.com/aristotll/zoopdog/blob/69acaea9d093ddb162124f1ee92df972bdcea664/zd-extension/js/zd-dictionary-runtime.js#L388-L402). Ca tổng hợp chạy coordinator thật: A ban đầu, CAS thua và quan sát peer B/1 mục; giữ phản hồi metadata B rồi để peer khác cài C/2 mục. Tab chậm báo current B/1 dù DB là C/2. Lượt đó không ghi lại B; đây là sai trạng thái chứ không phải rollback.

**Cách xử lý.** Dùng cùng helper đối chiếu metadata và quan sát DB cho cả đường current thông thường và đường sau CAS thua. Dùng snapshot vừa đọc để phân biệt chưa biết/current/stale; không tái thử ghi dựa trên snapshot B đã cũ. Nếu deadline không cho đọc xác minh, trả degraded state dựa trên dữ liệu cuối đã quan sát. Không cần tạo một vòng đọc vô hạn để đuổi pointer đang thay đổi.

**Red → green.** Giữ request thứ ba, thay B bằng C, nhả phản hồi B; không còn báo B/1 là current hoặc ghi B. Thêm ca B đứng yên vẫn current, lần đọc lại thất bại không tự báo current, và các ca trượt CAS vốn có vẫn cài đúng generation. Có thể dùng response barrier, không dùng sleep dựa trên tốc độ trình duyệt.

## P2 · Lỗi dọn khóa có thể che kết quả ghi đã thành công

**Bằng chứng.** [Helper trả kết quả từ operation rồi thực hiện dọn khóa trong `finally`](https://github.com/aristotll/zoopdog/blob/69acaea9d093ddb162124f1ee92df972bdcea664/scripts/lib/dictionary-source-lock.js#L68-L86). Tiêm filesystem giả để `write` thay thành công bytes nguồn từ `before` thành `after`, rồi `unlinkSync(owner)` trả EACCES. Operation hoàn tất và dữ liệu đã đổi, nhưng caller nhận exception dọn khóa chung; lock vẫn còn. Ca này diễn ra **sau khi ghi thành công**, khác với lỗi marker lúc lấy khóa đã được sửa.

**Cách xử lý.** Tách kết quả ghi và kết quả dọn khóa thành hai pha có trạng thái. Nếu chính thao tác ghi trả thành công nhưng dọn lỗi, báo rõ dữ liệu đã lưu, lock cần kiểm tra và không nên chạy lại thao tác. Nếu thao tác ghi không hoàn tất, giữ lỗi gốc và bổ sung lỗi dọn làm ngữ cảnh. Giữ so sánh định danh thư mục/marker, không thử xóa khóa owner khác và không tự thử lại thao tác ghi chưa biết kết quả.

**Red → green.** Tiêm lỗi sau khi `write` trả thành công, trước khi ghi và sau khi owner thay đổi. Ca đầu bytes mới giữ nguyên và thông báo không mập mờ; ca thứ hai giữ bytes trước và lỗi gốc; ca thứ ba không xóa khóa lạ. Kiểm tra CLI exit/status có thể phân biệt “đã lưu, cần dọn” với “chưa ghi”. Không dùng file từ điển thật.

## P3 · Màu của kết quả tìm kiếm có thể đổi chỉ vì DOM đổi thứ tự liên kết

**Bằng chứng.** [Renderer duyệt các liên kết rồi gán lại màu/title cho cùng block](https://github.com/aristotll/zoopdog/blob/69acaea9d093ddb162124f1ee92df972bdcea664/scripts/userscript/local-explored-highlight.js#L111-L163). Fixture chạy renderer thật với một block kiểu Brave, một link kết quả và một link phụ có hai trạng thái hợp lệ khác nhau. Cùng match map, khi đảo thứ tự DOM, block đổi từ “Auxiliary site ignored”/đỏ sang “Article verified”/xanh; cả hai lượt còn báo đã tô hai lần dù chỉ một block đổi. Không truy cập lịch sử thật.

**Cách xử lý.** Gom theo block trước khi tô và chọn winner theo thứ tự ý nghĩa ổn định: đích của tiêu đề kết quả, rồi link chính khác, rồi gợi ý phụ nếu không có match mạnh. Nếu cả hai là link chính nhưng có trạng thái khác nhau, ghi rõ quy tắc tie-break không phụ thuộc DOM. Chip AI vẫn tô theo link riêng. Tính số block thực đã tô và chỉ xóa khi không còn match hợp lệ nào của block.

**Red → green.** Đảo hai link trong cùng block và giữ target URL/match map: màu và nhãn không đổi; chỉ một lượt tô được tính. Kiểm tra thêm khi chỉ link phụ có match, khi mọi match bị gỡ, hai chip AI riêng biệt và xác minh schema/backoff vẫn giữ màu cũ khi phản hồi thiếu trường.

## Bằng chứng và thứ tự triển khai

Ưu tiên hai mục runtime cache trước, vì cùng chạm các nhánh sau kết quả transaction. Sửa dọn khóa riêng để có thể kiểm tra CLI và thông báo lỗi tường minh. Mục xếp màu độc lập. Mỗi bằng chứng mới chạy đúng hàm ở SHA nêu trên với adapter, filesystem hoặc DOM tổng hợp; không chạy lại đầy đủ Node/Chromium trong lượt rà soát (đã đối chiếu GitHub Verify đúng SHA). Không sửa mã chạy, không thay nhánh tích hợp hoặc mặc định, không đọc dữ liệu riêng và không phát hành.
