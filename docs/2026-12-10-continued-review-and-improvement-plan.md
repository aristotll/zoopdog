# Zoopdog: kế hoạch rà soát bổ sung, 2026-12-10

**Mốc:** [nhánh tích hợp tại `5ba1479`](https://github.com/aristotll/zoopdog/commit/5ba147916a898630f3e25cc75b35f6f21713b61d), không đổi kể từ [kế hoạch sau merge](https://github.com/aristotll/zoopdog/commit/103b85bf49329fc02e8ee703ab6a117d7d16f3bb). `master` vẫn ở [`4fe4f7a`](https://github.com/aristotll/zoopdog/commit/4fe4f7af5ba9d911942091dd23ec11b34e958f58). Tài liệu này không lặp bốn hạng mục trước: deadline IndexedDB, preview Nôm bị reset, khóa rỗng khi ghi marker thất bại, và thiếu CI trên nhánh tích hợp. Thứ tự đề nghị dưới đây dựa trên tác động và bằng chứng tổng hợp, không phải tần suất quan sát trong thực tế.

## P2 · Phản hồi thiếu dữ liệu bị hiểu thành “không có trang nào đã xem”

**Bằng chứng.** [Code nhận phản hồi tra cứu](https://github.com/aristotll/zoopdog/blob/5ba147916a898630f3e25cc75b35f6f21713b61d/scripts/userscript/local-explored-highlight.js#L181-L207) kiểm tra generation nhưng dùng `data.matches || {}` và đánh dấu các key đã hỏi. [Refresh thủ công](https://github.com/aristotll/zoopdog/blob/5ba147916a898630f3e25cc75b35f6f21713b61d/scripts/userscript/local-explored-highlight.js#L237-L251) sau đó báo thành công “none explored yet”. [Probe phiên bản](https://github.com/aristotll/zoopdog/blob/5ba147916a898630f3e25cc75b35f6f21713b61d/scripts/userscript/local-explored-highlight.js#L268-L283) cũng chưa kiểm tra schema trước khi cập nhật state. Chạy hàm đúng SHA, thay transport và render bằng fixture: phản hồi hợp lệ tô `example.invalid`; refresh nhận JSON `{version:"A"}` thiếu `matches`; màu biến mất và toast nói không có kết quả. Không đọc lịch sử thật.

**Cách làm.** Kiểm tra hợp đồng probe và batch trước khi đổi state. Version phải có kiểu và giá trị hợp lệ theo hợp đồng; `matches` phải hiện diện và có hình dạng đúng. Chỉ một phản hồi hợp lệ có `matches: {}` mới là một lần tra không thấy kết quả. Với phản hồi thiếu/hỏng, giữ màu đã xác minh, bỏ dấu pending cho yêu cầu hiện hành, đưa vào backoff và báo lỗi cho thao tác thủ công. Không đánh đồng generation mới với lỗi schema. Giữ nguyên bảo vệ epoch/ticket và việc không dùng cache liên tab.

**Red → green.** Seed một match; lần refresh cùng generation trả thiếu `matches`, sai kiểu hoặc entry sai shape: màu giữ nguyên, không báo thành công, retry vẫn có thể thành công. Trả `matches: {}` đúng schema: màu được bỏ như bình thường. Với probe thiếu version, dữ liệu hiện tại không bị xóa và không chuyển sang trạng thái đã xác minh.

## P2 · Đường tắt `ready-current` có thể báo phiên bản không còn nằm trong DB

**Bằng chứng.** [Coordinator đọc snapshot rồi chờ metadata](https://github.com/aristotll/zoopdog/blob/5ba147916a898630f3e25cc75b35f6f21713b61d/zd-extension/js/zd-dictionary-runtime.js#L266-L289). Khi metadata khớp snapshot lúc đầu, nó trả current mà không kiểm tra DB sau quãng chờ. Ca tổng hợp chạy coordinator thật với adapter dùng chung: A có 1 mục, giữ request metadata của tab chậm; tab khác đổi DB thành B có 2 mục, rồi trả phản hồi A đang chờ. Tab chậm báo `ready-current` A/1 mặc dù DB B/2; chỉ đọc DB một lần, không tải hoặc ghi payload. Đây là báo sai trạng thái/đếm, **không phải DB bị rollback**.

**Cách làm.** Sau metadata, đọc lại snapshot đang dùng dưới cùng deadline trước khi công nhận current sớm. Nếu DB khác, không dùng snapshot cũ làm baseline cho một lần ghi mới; dùng luồng xác minh lại pointer/CAS với ngân sách hiện có. Nếu hiện tại không thể xác minh, chỉ báo stale/đang kiểm tra cho cache thực sự quan sát được. Không thay đổi đường CAS bảo vệ ghi hoặc chặn lại tra cứu cache đã hợp lệ.

**Red → green.** Dùng hai coordinator và response barrier để peer đổi revision với entry count khác khi metadata cũ đang chờ. Không được báo A/1 trong khi đã quan sát B/2; không tải/ghi A chỉ vì peer đã thay dữ liệu. Kiểm tra thêm fast path bình thường không tải payload và lần đọc xác minh bị giữ vẫn tuân thủ deadline. Mục này bổ sung, không thay thế kế hoạch về IndexedDB bị treo.

## P3 · Input tiếng Việt sai cấu trúc không được chẩn đoán nhất quán

**Bằng chứng.** [Importer đọc JSON rồi đi thẳng vào vòng lặp](https://github.com/aristotll/zoopdog/blob/5ba147916a898630f3e25cc75b35f6f21713b61d/scripts/merge-vi-entries-into-vnedict2.js#L35-L70); [lệnh chính ghi số liệu theo kết quả vòng lặp](https://github.com/aristotll/zoopdog/blob/5ba147916a898630f3e25cc75b35f6f21713b61d/scripts/merge-vi-entries-into-vnedict2.js#L75-L101). Chạy hàm lệnh thật với nguồn tổng hợp: một JSON string `"invalid"` được đếm thành 7 mục “skipped existing”, báo thành công; mảng gồm một mục tốt rồi `null` dừng bằng TypeError không có index. Không có ghi trong hai ca; đây không phải mất dữ liệu khi import.

**Cách làm.** Validate trước khi lấy khóa và phân biệt file không phải mảng, row sai cấu trúc, row trùng, và gloss bị loại theo quy tắc không mất nghĩa. Fallback an toàn cho import: báo lỗi có đường dẫn và số thứ tự row, không ghi một phần. Cho phép chế độ bỏ row xấu chỉ nếu là lựa chọn rõ ràng, có đếm riêng, và dry-run báo cùng chính sách. Không in toàn bộ row vào log.

**Red → green.** Input root là string/object, null row sau một row tốt, `en` sai kiểu và một mảng tốt: ba ca lỗi có thông báo chỉ đúng cấu trúc/row, hash của nguồn giữ nguyên và không để lại khóa; ca tốt vẫn giữ thứ tự, chuẩn hóa và idempotency.

## Đính chính cách chạy lại Verify

Không mở lại finding CI của tài liệu trước: cả [workflow trên mốc tích hợp](https://github.com/aristotll/zoopdog/blob/5ba147916a898630f3e25cc75b35f6f21713b61d/.github/workflows/verify.yml#L1-L8) và [workflow trên default](https://github.com/aristotll/zoopdog/blob/4fe4f7af5ba9d911942091dd23ec11b34e958f58/.github/workflows/verify.yml#L1-L8) chưa khai báo `workflow_dispatch`. Theo [GitHub Docs](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow#defining-inputs-for-manually-triggered-workflows), chỉ thêm dispatch trên nhánh tích hợp không kích hoạt được nút chạy tay khi default chưa có cấu hình đó. Mở rộng trigger `push` trên nhánh tích hợp là cách kiểm chứng mà không cần ghi default; tùy chọn chạy tay chỉ chấp nhận sau khi chủ repo cho phép sửa workflow trên default.

**Kiểm chứng:** ba bài tái hiện chạy đúng hàm ở SHA đã ghim, với adapter, transport, DOM hoặc filesystem tổng hợp tùy ca. Không chạy lại suite Chromium/Node đầy đủ trong lượt này, không sửa runtime, không merge hoặc phát hành.
