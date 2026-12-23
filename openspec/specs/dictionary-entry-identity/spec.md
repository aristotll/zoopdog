# dictionary-entry-identity

## Purpose

Canonical specification for the `dictionary-entry-identity` capability, promoted from change `normalize-dictionary-entry-identity`.

## Requirements

### Requirement: Dictionary rows have one canonical lookup identity
Every generated dictionary consumer SHALL derive logical entry identity with the shared Vietnamese term normalization: NFC, trimmed, Unicode-lowercased with the default (locale-independent) mapping, and internal whitespace collapsed. Vietnamese has no locale-specific case mapping, so this produces the same keys as `vi-VN` locale lowercasing. A generated runtime SHALL contain at most one logical entry per normalized key, and accent folding MUST NOT alter stored identity or display text.

#### Scenario: Capitalization variants collide
- **WHEN** source rows such as `Ba Lê` and `ba lê` normalize to the same key
- **THEN** generation emits one logical lookup entry for that key while retaining both source display forms and senses

#### Scenario: Consumers build from the same fixtures
- **WHEN** the website runtime and popup userscript builders receive identical fixture rows
- **THEN** they produce the same ordered logical keys and definition identities

#### Scenario: Default lowercasing keeps every key
- **WHEN** every headword of `vnedict2.json` is normalized with the default lowercasing and with `vi-VN` locale lowercasing
- **THEN** both produce the same key for every headword

### Requirement: Collision grouping is lossless and deterministic
Phép gộp dùng chung SHALL bảo toàn mọi định nghĩa nguồn khác biệt, POS và liên kết headword có ý nghĩa; định nghĩa trùng chính xác SHALL chỉ được giữ một lần theo identity dùng chung và thứ tự nguồn ổn định. Một bundle chỉ giao một phần với bundle khác MUST NOT bị loại bỏ nếu còn token nghĩa chưa được đại diện trong kết quả cuối. Mọi phép loại bỏ theo chuẩn hóa hoặc biến thể đã được chấp nhận MUST chứng minh bao phủ đầy đủ phần nội dung bị loại, và mọi biến đổi mất dữ liệu hoặc sai định dạng MUST thất bại trước khi xuất bản.

#### Scenario: Colliding rows carry different meanings
- **WHEN** hai row cùng normalized key nhưng chứa các định nghĩa khác nhau
- **THEN** entry gộp giữ mọi nghĩa khác biệt và liên kết display đủ để render mà không bịa hoặc bỏ nghĩa

#### Scenario: Exact definitions repeat
- **WHEN** các row va chạm có cùng normalized definition và POS
- **THEN** entry gộp lưu định nghĩa đó một lần tại vị trí ổn định đầu tiên

#### Scenario: A definition is lost
- **WHEN** bộ xác minh thấy một định nghĩa hoặc một phần nội dung nghĩa không rỗng của nguồn không còn đại diện trong kết quả
- **THEN** generation thoát khác zero và không thay runtime artifact

#### Scenario: Bundles overlap only partly
- **WHEN** nguồn chứa `sharp, biting, cutting` và `sharp, acute, keen` với POS tương thích
- **THEN** kết quả bảo toàn cả năm token nghĩa, và token chung `sharp` không cho phép bỏ `acute` hoặc `keen`

#### Scenario: Repository regression for bao bọc
- **WHEN** nguồn fixture của `bao bọc` chứa `cover, envelope, covering` và `to envelope, protect`
- **THEN** kết quả giữ nội dung `protect` cùng POS và headword tương ứng

#### Scenario: Validation is independent of overlap selection
- **WHEN** kết quả fixture được cố ý làm thiếu một token, POS hoặc liên kết headword dù vẫn còn một token chung với nguồn
- **THEN** validator từ chối kết quả mà không coi tín hiệu giao nhau dùng để chọn winner là bằng chứng bảo toàn

### Requirement: Collision diagnostics are compact and auditable
Generation SHALL report source-row count, logical-key count, collision-key count, duplicate-definition count, and output revision in compact `key=value` form, with a versioned JSON mode for detailed automation. Default output MUST NOT dump full dictionary rows or definitions.

#### Scenario: Current source is analyzed
- **WHEN** the grouping tool scans the current source
- **THEN** it reports the verified collision counts and stable normalized keys without printing the full 76,178-row dataset

#### Scenario: Automation requests JSON
- **WHEN** a caller passes the documented JSON option
- **THEN** one versioned JSON value contains counts, collision keys, validation status, and output identity

### Requirement: Persisted dictionary schema migrates by revision
Grouped runtime entries SHALL use a new explicit schema version. Browser clients SHALL validate the new shape before mutation and transactionally replace old-schema IndexedDB rows and metadata; a failed parse, validation, or write MUST leave the previously committed dictionary usable.

#### Scenario: Existing client has schema version 1
- **WHEN** a client with valid old rows loads grouped runtime metadata
- **THEN** it performs one full transactional replacement before reporting the new revision ready

#### Scenario: Grouped migration fails
- **WHEN** new grouped rows fail validation or persistence
- **THEN** the prior entries and metadata remain intact and the readiness result reports the documented stale or unavailable state

### Requirement: Lookup and rendering semantics agree across consumers
Website and popup userscript lookups SHALL return the same union and stable order of definitions for a normalized key. Rendering SHALL preserve meaningful headword variants and MUST NOT show duplicate cards merely because source capitalization differs.

#### Scenario: A verified collision is queried
- **WHEN** each consumer looks up a capitalization-collision key
- **THEN** each returns the same definitions in the same order and renders the documented variant labels without duplicate logical results

#### Scenario: A non-colliding key is queried
- **WHEN** each consumer looks up an ordinary single-row key
- **THEN** visible headword and definition behavior remains compatible with the current runtime

### Requirement: Identity verification is source-safe
Automated identity tests and generated-output checks SHALL use pure transforms, fixtures, or temporary targets and MUST NOT rewrite tracked dictionary or userscript files during normal `make verify` execution.

#### Scenario: Verification is interrupted
- **WHEN** the identity test process terminates before completion
- **THEN** no tracked source or generated artifact has been modified and no restore hook is required
