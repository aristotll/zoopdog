# zoopdog: rà soát mã nguồn và kế hoạch cải thiện

**Ngày:** 2026-12-07 · **Nhánh cơ sở:** `master` · **Commit đã đọc:** `4fe4f7af5ba9d911942091dd23ec11b34e958f58`

Phạm vi: website và IndexedDB, popup từ điển, userscript thường và local, các form Nôm, lưu trạng thái đã khám phá, pipeline dữ liệu, build/phát hành, workflow và kiểm thử liên quan. Đợt này chỉ commit tài liệu.

## P1 · Form chỉ báo đã lưu khi server xác nhận

- **Phát hiện:** Transport đổi JSON rỗng/không hợp lệ thành object rỗng rồi vẫn trả thành công nếu HTTP 2xx. Hai form Nôm đóng và báo đã lưu theo việc promise hoàn tất. Tái hiện bằng mã transport hiện hành trong Node: phản hồi giả HTTP 200 có HTML trả về object rỗng thay vì lỗi.
- **Nguồn:** [scripts/userscript/local-transport.js:59–65](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/scripts/userscript/local-transport.js#L59-L65), [scripts/userscript/local-nom-form.js:188–221](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/scripts/userscript/local-nom-form.js#L188-L221), [scripts/userscript/local-nom-order-form.js:152–159](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/scripts/userscript/local-nom-order-form.js#L152-L159).
- **Cải thiện và kiểm thử:** Kiểm tra schema xác nhận theo loại thao tác, không cấm object rỗng hợp lệ cho mọi lookup. Nếu kết quả ghi chưa rõ, giữ form và hướng dẫn đọc lại trước khi gửi lần nữa. Test HTTP 2xx sai định dạng, object báo lỗi, lookup không khớp, ghi đã xác nhận và mất phản hồi sau ghi.

## P1 · Chỉ cho xác nhận đúng bản xem trước người dùng đã thấy

- **Phát hiện tĩnh:** Sửa input có xóa preview cũ, nhưng nếu request đang chờ thì phản hồi đến muộn vẫn có thể hiển thị preview cũ và bật Confirm. Guard chỉ khóa nút. Khi xác nhận, form xây lại payload từ giá trị hiện tại, có thể khác nội dung người dùng vừa xem.
- **Nguồn:** [scripts/userscript/local-modal-guard.js:17–31](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/scripts/userscript/local-modal-guard.js#L17-L31), [scripts/userscript/local-nom-form.js:162–166](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/scripts/userscript/local-nom-form.js#L162-L166), [scripts/userscript/local-nom-form.js:196–219](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/scripts/userscript/local-nom-form.js#L196-L219), [scripts/userscript/local-nom-order-form.js:111–157](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/scripts/userscript/local-nom-order-form.js#L111-L157).
- **Cải thiện và kiểm thử:** Gắn preview với snapshot bất biến và định danh lượt. Bỏ phản hồi nếu sửa input hoặc đóng/mở form; xác nhận phải dùng cùng snapshot. Nếu server hỗ trợ revision, so revision khi ghi để không đè thay đổi đồng thời. Dùng fixture phản hồi trễ cho cả hai form, xác minh chưa có ghi cho tới khi làm preview mới.

## P1 · Kết quả popup thuộc đúng lần tra cứu và đúng vị trí

- **Phát hiện:** Callback hiện đối chiếu chữ của từ, không đối chiếu lượt tra cứu. Xóa popup khi rời vị trí/cuộn chưa vô hiệu hóa mọi callback; timer cũ cũng có thể tác động lượt mới. Tái hiện với hàm lookup hiện hành và transport giả: kết quả hiện tại được vẽ, sau đó phản hồi của một vị trí cũ cùng từ ghi đè popup.
- **Nguồn:** [scripts/userscript/popupdict.runtime.js:280–285](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/scripts/userscript/popupdict.runtime.js#L280-L285), [scripts/userscript/popupdict.runtime.js:376–420](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/scripts/userscript/popupdict.runtime.js#L376-L420), [scripts/userscript/popupdict.runtime.js:497–521](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/scripts/userscript/popupdict.runtime.js#L497-L521).
- **Cải thiện và kiểm thử:** Dùng định danh lượt tăng dần gắn vị trí/ngữ cảnh, vô hiệu hóa khi cuộn, rời điểm hoặc node bị tháo. Hợp nhất lookup trùng còn đang chạy ở cùng vị trí. Test A→B→A, cùng chữ khác hậu tố, phản hồi đảo thứ tự, và rời popup trước khi có phản hồi.

## P1 · Hai tab không được cài ngược phiên bản từ điển

- **Phát hiện:** Mỗi tab có bộ điều phối riêng, nhưng cùng database Dexie. Bộ điều phối gộp trong từng instance rồi thay dữ liệu mà không kiểm tra bản đã cài thay đổi từ lúc đọc metadata. Tái hiện trong Node với hai coordinator dùng cùng adapter: B mới cài trước, A cũ tải xong sau và ghi đè.
- **Nguồn:** [js/popupdict.js:181–199](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/js/popupdict.js#L181-L199), [js/popupdict.js:240–265](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/js/popupdict.js#L240-L265), [zd-extension/js/zd-dictionary-runtime.js:174–181](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/zd-extension/js/zd-dictionary-runtime.js#L174-L181), [zd-extension/js/zd-dictionary-runtime.js:256–319](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/zd-extension/js/zd-dictionary-runtime.js#L256-L319).
- **Cải thiện và kiểm thử:** So revision kỳ vọng và ghi thay trong cùng transaction, đọc mới sau xung đột; hoặc dùng khóa liên tab và đọc lại metadata trong khóa. Không sắp thứ tự theo chuỗi hash. Kiểm thử hai thứ tự hoàn thành và bài thử hai tab thật cùng IndexedDB; trạng thái cuối không được lùi phiên bản.

## P2 · Cache đã khám phá phải kín, chịu lỗi tạm thời và biết bỏ dữ liệu cũ

- **Phát hiện tĩnh:** Kết quả suy ra từ lịch sử được lưu vào bộ nhớ của origin trang, nên script của trang có thể đọc. Batch đánh dấu đã hỏi trước khi có phản hồi; lỗi tạm thời có thể khiến khóa không được thử lại. Batch đến trễ có thể chèn dữ liệu thế hệ cũ vào cache vừa đổi revision.
- **Nguồn:** [scripts/userscript/local-explored-highlight.js:170–221](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/scripts/userscript/local-explored-highlight.js#L170-L221), [scripts/userscript/local-explored-highlight.js:263–280](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/scripts/userscript/local-explored-highlight.js#L263-L280).
- **Cải thiện và kiểm thử:** Dùng bộ nhớ riêng của userscript hoặc không lưu bền. Tách pending/success, retry hữu hạn theo khóa lỗi và bỏ phản hồi sai thế hệ. Test lỗi tạm thời, kết quả không khớp vẫn được cache, revision đổi khi request đang chờ, và không ghi dữ liệu suy ra từ lịch sử vào storage của trang.

## P2 · Tag phát hành phải trỏ vào đúng commit đã build

- **Phát hiện tĩnh:** Manifest ghi SHA của checkout và hash của artifact, nhưng lúc gọi `gh release create` không chỉ định commit đích hoặc yêu cầu tag phải có sẵn. Nếu tag chưa có, GitHub CLI có thể tạo tag từ đầu nhánh mặc định, khác checkout hoặc khác SHA vừa build khi nhánh tiến lên.
- **Nguồn:** [scripts/lib/release-manifest.js:98–110](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/scripts/lib/release-manifest.js#L98-L110), [scripts/release-userscripts.js:179–186](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/scripts/release-userscripts.js#L179-L186), [tài liệu GitHub CLI](https://cli.github.com/manual/gh_release_create).
- **Cải thiện và kiểm thử:** Gắn tag với `manifest.commit`, kiểm tra tag có sẵn trỏ đúng SHA và xác nhận nguồn build sạch hoặc ghi rõ provenance. Test checkout nhánh khác, default branch tiến giữa chừng và tag trùng sai SHA. Không cần tác động release thật để kiểm tra lệnh được tạo.

## CI, thứ tự thực hiện và giới hạn

- [Verify trên commit được review](https://github.com/aristotll/zoopdog/actions/runs/46916927431) đạt cả `make verify`, `make check-openspec` và Chromium. Tuy vậy, smoke chạy userscript không bật local mode, và job browser hiện chỉ cảnh báo. Thêm fixture local xác định kết quả trước khi biến thành cổng bắt buộc. [scripts/browser-smoke.js:67–80](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/scripts/browser-smoke.js#L67-L80), [.github/workflows/verify.yml:16–28](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/.github/workflows/verify.yml#L16-L28).
- [Dictionary meaning audit gần nhất tìm được](https://github.com/aristotll/zoopdog/actions/runs/46429315618) là lượt theo lịch 30/11 trên commit cũ, báo 138 cặp nghĩa có thể dư chưa có trong baseline. Không suy ra đúng 138 cặp tại HEAD. Chạy audit ở SHA hiện tại rồi duyệt từng nhóm; không tự động chấp nhận hoặc xóa cả danh sách. Đây là việc tiếp nối [kế hoạch 02/12](2026-12-02-three-repo-review-and-improvement-plan.md).
- Ưu tiên làm đúng luồng preview/xác nhận và báo thành công; sau đó xử lý quyền cập nhật popup và đồng bộ IndexedDB. Song song, bổ sung case Local cho smoke, rồi xử lý cache riêng tư và provenance phát hành.
- Đối chiếu hợp đồng lỗi/xác nhận khi gọi server với `book-translator` và `online-dict`; kiểm thử liên repo nên giả lập phản hồi mất giữa chừng để phân biệt “chưa rõ đã ghi” với “chưa gửi”.

Đã đọc mã ở SHA cố định, đọc log workflow và chạy ba kiểm tra Node cô lập (transport, popup, hai coordinator). Không chạy lại toàn bộ `make verify` tại máy cloud, không dùng dữ liệu thật và không tạo release.
