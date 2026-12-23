# userscript-runtime-performance

## Purpose

Canonical specification for the `userscript-runtime-performance` capability, promoted from change `speed-up-userscripts`.

## Requirements

### Requirement: Embedded data loads as parsed JSON strings
The generated userscripts SHALL embed the popup dictionary and the nom-ruby term and case-sensitive maps as `JSON.parse` of a single JavaScript string literal, not as object literals, and `scripts/lib/userscript.js`'s `extractAssignedJson` SHALL still recover those maps from the generated files.

#### Scenario: Generated maps round-trip
- **WHEN** a userscript is built and `extractAssignedJson` reads `NOM_MAP` and `ZOO_DICTIONARY` from it
- **THEN** the returned objects deep-equal the maps the builder embedded

#### Scenario: Object-literal fixtures still parse
- **WHEN** `extractAssignedJson` reads a file whose assignment is a plain object literal
- **THEN** it returns the same object as before this change

### Requirement: Matching output is unchanged
For any text and any dictionary, the nom matcher SHALL return the same sequence of matches (`index`, `length`, `nom`) and the same `canContinuePast` answers as the character-trie implementation it replaces, including terms named like `Object.prototype` members, decomposed input, and double-whitespace gaps.

#### Scenario: Differential equivalence
- **WHEN** the reference trie matcher and the current matcher run over generated and real-dictionary text
- **THEN** every `findNomMatch` stream and every `canContinuePast` result is identical

#### Scenario: Prototype-named term
- **WHEN** the dictionary lacks a term `constructor` and the text contains that word
- **THEN** no match is reported for it

### Requirement: A word run is segmented once per text
`findNomMatch` SHALL compute the word run and best segmentation for a run of a given text at most once, however many times it is called on that text, so scanning a run of `n` words costs `O(n)` segmentations rather than `O(n²)`.

#### Scenario: Long unmatched run
- **WHEN** a run of 2,000 space-joined words with no dictionary hit is scanned start to end
- **THEN** `zdNomRunWords` runs once for the run, not once per word

### Requirement: Annotation produces the same DOM
Runtime nom-ruby SHALL giữ cấu trúc DOM của phép chèn một lượt và nhiều lượt tương đương: source text node giữ phần đầu, tiếp theo là ruby.zoopdog-nom-ruby và các tail text node. Runtime SHALL bỏ qua text không chứa word character, giữ hành vi NFC đã công bố, và quản lý ownership của mọi source segment cùng node được chèn khi một match trải qua nhiều node. Khi trang thay đổi hoặc loại bỏ một source segment, runtime MUST retire annotation cũ bị ảnh hưởng, bảo toàn nội dung mới của trang và annotate lại vùng hợp lệ mà không giữ thêm chữ cũ.

#### Scenario: Batched insertion
- **WHEN** một text node chứa ba match
- **THEN** child list bằng trình tự mà thuật toán splitText từng match tạo ra và node gốc vẫn chứa phần đầu

#### Scenario: Streaming page rewrites a node
- **WHEN** trang viết lại text của một node đã annotate
- **THEN** các node đã chèn cho nội dung cũ bị dọn và nội dung mới được annotate một lần

#### Scenario: A later source segment is rewritten
- **WHEN** `tình ` và `cảm` trong hai wrapper được annotate như một cụm rồi trang đổi source node thứ hai thành `bạn`
- **THEN** visible text là `tình bạn`, không có chữ cảm hoặc ruby của cụm cũ còn lại, và nội dung mới được xét annotate đúng một lần

#### Scenario: First, middle and last segments change
- **WHEN** trang viết lại node đầu, giữa hoặc cuối của một match nhiều node
- **THEN** runtime retire mọi phần annotation cũ liên quan, giữ nguyên nội dung của trang và các match không liên quan

#### Scenario: A source segment is removed
- **WHEN** trang tháo bỏ hoặc thay một wrapper chứa source segment
- **THEN** cleanup không hồi sinh wrapper hoặc snapshot đã bị trang xóa và không để lại annotation cũ ở các segment còn lại

### Requirement: The script does not rescan its own work
The nom-ruby runtime SHALL NOT queue a subtree for rescanning because of mutations caused by its own annotation writes, and SHALL NOT queue a node whose ancestor is already queued.

#### Scenario: Own mutations ignored
- **WHEN** a pass annotates a text node
- **THEN** no further pass is scheduled for that node's parent because of the ruby insertion

### Requirement: Annotation eligibility is consistent across entry points
Runtime SHALL áp dụng một chính sách exclusion tổ tiên chung trước mọi phép annotation, bao gồm initial traversal, subtree addition, direct characterData và flush của queue. Text dưới code, pre, script, style, textarea, input, select, ruby/rt hoặc vùng editable bị loại trừ theo chính sách hiện có MUST NOT bị sửa bởi annotation, kể cả khi text hoặc vị trí DOM thay đổi sau startup.

#### Scenario: Excluded text is updated after startup
- **WHEN** một text node đã có dưới vùng bị loại đổi từ `foo` sang `bạn`
- **THEN** nội dung mới giữ nguyên và không có ruby nào được chèn

#### Scenario: A queued node moves into an editor
- **WHEN** node được queue ở vùng hợp lệ rồi chuyển vào contenteditable trước flush
- **THEN** runtime kiểm tra lại eligibility và không sửa node trong editor

#### Scenario: Eligible text remains annotatable
- **WHEN** cùng văn bản được thêm hoặc cập nhật bên ngoài vùng bị loại
- **THEN** cả initial traversal và mutation path tạo cùng kết quả annotation

### Requirement: Mutation work follows the changed region
Runtime SHALL xử lý child-list mutation bằng vùng mới/dirty cùng vùng nối cần thiết cho matching và cleanup ownership. Một mutation nhỏ MUST NOT mặc định làm phân tích lại toàn body hoặc mọi text node không liên quan của target lớn. Việc reconcile SHALL có giới hạn traversal rõ ràng, giữ cross-wrapper matching, shadow-root support, coalescing theo tổ tiên và bỏ qua mutation do runtime tạo.

#### Scenario: Empty body addition does not rescan old paragraphs
- **WHEN** sau initial scan của 100 paragraph, một div rỗng được append trực tiếp vào body
- **THEN** text của 100 paragraph cũ không bị đọc/phân tích lại chỉ vì target là body

#### Scenario: One leaf changes in a large feed
- **WHEN** một leaf mới có văn bản xuất hiện trong feed có nhiều paragraph cũ
- **THEN** công việc phân tích chỉ thuộc leaf và vùng nối liên quan có giới hạn, không tăng theo toàn bộ số paragraph cũ

#### Scenario: A delayed line recovers its neighbor
- **WHEN** một dòng widget đến muộn và trường hợp missed-first-line trong fixture hiện tại cần reconcile dòng liền kề
- **THEN** các dòng liên quan vẫn được annotate mà không mở rộng thành quét toàn trang

#### Scenario: Performance verification counts work
- **WHEN** test đo một mutation nhỏ trên hai DOM có lượng nội dung cũ khác nhau
- **THEN** counter traversal/phân tích xác nhận nội dung không liên quan không bị quét lại; wall-clock timing không phải gate duy nhất
