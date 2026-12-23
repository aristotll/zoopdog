# pronunciation-engine

## Purpose

Canonical specification for the `pronunciation-engine` capability, promoted from change `harden-pronunciation-engine`.

## Requirements

### Requirement: Pronunciation core is pure and shared
The system SHALL provide one dependency-free pronunciation core that is importable under CommonJS and loadable by first-party browser surfaces. Importing or calling it MUST NOT mutate built-in prototypes, create implicit globals, read the DOM, or write files, and every website and generated-userscript consumer SHALL derive pronunciation behavior from that source.

#### Scenario: Core is imported in isolation
- **WHEN** a test imports the pronunciation core and invokes its exported transformations
- **THEN** no built-in prototype, global property, DOM, or repository file is changed

#### Scenario: Consumers are inspected
- **WHEN** structural verification scans pronunciation and homophone consumers
- **THEN** it finds one core implementation and only thin rendering or event adapters outside it

### Requirement: Every input has a stable result contract
Pronunciation guide SHALL trả hợp đồng đã công bố chứa hanoi, quangnam và saigon cho mọi input được chấp nhận. Input rỗng, whitespace-only, punctuation-only, unsupported và numeric MUST trả kết quả đầy đủ rõ ràng hoặc diagnostic có kiểu ổn định; MUST NOT có .zd bị thiếu, duyệt nhầm prototype key thành dialect hoặc ném TypeError không được công bố. Đồng âm nhiều từ SHALL trả mảng rỗng cho mỗi dialect khi input rỗng hoặc chỉ có whitespace và SHALL giữ hợp đồng array-or-count hiện có cho input khác; core MUST NOT dùng chuỗi HTML sentinel làm dữ liệu. Mọi UI adapter SHALL xử lý kết quả rỗng trước khi chia paragraph hoặc lặp mảng.

#### Scenario: Input is empty or whitespace
- **WHEN** core nhận chuỗi rỗng hoặc chuỗi chỉ có khoảng trắng, tab và newline
- **THEN** pronunciation guide trả kết quả rỗng đã công bố cho cả ba dialect và đồng âm trả các mảng rỗng

#### Scenario: Input is zero
- **WHEN** core nhận số 0 hoặc chuỗi 0
- **THEN** nó xử lý theo quy tắc numeric đã công bố mà không thiếu dialect field hoặc làm adapter lỗi

#### Scenario: Input is unsupported
- **WHEN** core nhận token ngoài grammar word/number đã công bố
- **THEN** nó trả kết quả có kiểu ổn định theo hợp đồng đã công bố; ký tự dấu câu và ký hiệu được giữ dưới dạng text, có thể được tách bằng khoảng trắng, và mọi UI adapter vẫn dùng được

#### Scenario: Both website adapters render whitespace
- **WHEN** source js/zd-pron.js thật chạy trên trang pronunciation và homophones với input chỉ có whitespace
- **THEN** cả hai render trạng thái rỗng không có TypeError và vẫn render input hợp lệ tiếp theo

### Requirement: Vietnamese number spelling is positional and deterministic
The core SHALL spell every supported integer token by numeric position rather than global text substitution. Zero, tens, internal zero hundreds, and dialect-sensitive forms SHALL have explicit fixtures, and identical input/dialect pairs SHALL produce identical NFC-normalized output.

#### Scenario: One hundred ten is pronounced
- **WHEN** the number speller receives `110`
- **THEN** it produces `một trăm mười` for the applicable standard form rather than `một trăm mươi`

#### Scenario: One thousand ten is pronounced
- **WHEN** the number speller receives `1010`
- **THEN** its tens position uses the documented `mười` form and its internal-zero wording matches the dialect fixture

### Requirement: Verified phonetic branches are exercised
Each documented dialect, tone family, onset/rime branch, and minor-vowel transformation SHALL have deterministic fixtures. Conditions SHALL compare values using their actual runtime types so a branch cannot remain unreachable through a string-versus-number mismatch.

#### Scenario: Minor vowel branch runs
- **WHEN** a fixture reaches the short `ɤ`/`ə` transformation documented by the pronunciation data
- **THEN** the produced IPA matches that documented minor-vowel rule

#### Scenario: Valid legacy corpus is characterized
- **WHEN** the refactored core runs the approved representative-word corpus
- **THEN** every output is byte-equivalent to the characterized baseline except named reviewed corrections

### Requirement: Homophone lexicon is generated and efficiently indexed
The real-word lexicon SHALL have a readable, provenance-documented source and a deterministic generated browser artifact. Homophone membership SHALL use a prebuilt lookup index, returned candidates SHALL be normalized and stable-ordered, and generation SHALL preserve accepted-word membership across all consumers.

#### Scenario: Lexicon is rebuilt unchanged
- **WHEN** the lexicon builder runs twice against unchanged source
- **THEN** the generated artifact is byte-identical and reports the same word count and SHA-256

#### Scenario: Homophones are generated repeatedly
- **WHEN** a multiword homophone request performs many membership checks
- **THEN** it reuses one indexed lexicon rather than linearly scanning the raw array for each candidate

### Requirement: Pronunciation verification covers generated consumers
`make verify` SHALL run the core behavioral suite, edge/failure fixtures, source-ownership checks, and generated popup-userscript contract tests without network access, Chrome, or writes to tracked files.

#### Scenario: Verification runs from a clean checkout
- **WHEN** a maintainer runs `make verify`
- **THEN** pronunciation tests execute in isolated memory or temporary paths and leave `git status --short` unchanged

### Requirement: Homophone enumeration is independent of token stack depth
Phép sinh tích Descartes đồng âm SHALL giữ thứ tự kết quả và giới hạn số tổ hợp đã công bố, và MUST NOT dùng call stack tuyến tính theo số token đầu vào. Input nhiều token nhưng ít tổ hợp SHALL được xử lý đầy đủ mà không bị cắt hoặc tăng giới hạn stack để che lỗi.

#### Scenario: Four thousand singleton tokens
- **WHEN** getMultiWordHomophones nhận 4.000 token xyz cách nhau bằng space và limit 10.000
- **THEN** nó hoàn tất cho mọi dialect không RangeError và trả mảng rỗng sau khi loại tổ hợp trùng input

#### Scenario: Small products preserve order
- **WHEN** các fixture nhiều nhánh chạy qua generator mới và baseline được đặc tả
- **THEN** trình tự tổ hợp và quy tắc loại input gốc giống nhau

#### Scenario: Combinations reach the existing limit
- **WHEN** số tổ hợp đạt hoặc vượt limit
- **THEN** API trả count theo hợp đồng hiện có mà không materialize toàn bộ tích
