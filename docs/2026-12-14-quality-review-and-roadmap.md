# Zoopdog quality review and roadmap — 2026-12-14

Base: owner integration `60132aa6281dccff33ca1578bb2c805ba1c3fb06`, which contains the preceding reviewed implementation. This branch does not change the default or release a userscript. The prior quality pass remains the baseline for large-file, exception and type-coverage trends.

## Review and implementation

- **Correctness:** the quality metrics command promised it could measure an exported tree, yet its Git inventory calls required a worktree. In a standalone archive it failed; in an archive nested inside a checkout it could silently enumerate the outer checkout. Select Git's NUL-delimited inventory only when the requested directory resolves to that exact worktree root; otherwise traverse an exported tree, excluding dependency/build/cache directories and not following links. The regression constructs a nested archive and verifies that the export census changes when its actual consumer is removed. Archive mode is for clean exports, not a substitute for ignore rules on arbitrary dirty directories.
- **Visual correctness:** home and popup forms had intrinsic 500px widths. Chromium at 390px measured document widths 500px and 501px. Bound their container/text field to available width, preserving desktop width and keyboard/hover logic. At narrow widths, shared sticky navigation wraps in flow rather than painting outside a fixed-height band, with 44px targets and keyboard focus outline; regenerate the tracked CSS. Both measured 390px after the change. The guide uses a 600px desktop cap and reflows to 390px; section jumps reserve the real height of the sticky navigation.
- **Second review:** escape/output surface is unchanged; archive fallback never recurses through symlinks, scans the intended root, and shares enumeration between quality counters. CSS does not change popup messaging/lookup or release artifacts beyond deterministic stylesheet generation. Directory scope and viewport checks need to remain small, repeatable and fixture-based.

## Visual inventory and consistency criteria

Real Chromium, 1280×900 and 390×844, on loopback using a synthetic dictionary and stubbed external requests. Public/local popup variants used bundled real runtime plus a mock local lookup. These are browser viewports, not device or screen-reader claims.

| Surface | Verified or next step |
| --- | --- |
| Home | Before/after width fixed; shared navigation now wraps within its colored bar, with 44px targets; preserve logo hierarchy and review keyboard focus manually. |
| Website Popup Dictionary | Before/after field width fixed; next align Retry, loading and stale states with a stable-width status area; test Vietnamese and long definitions. |
| Pronunciation | No horizontal document overflow observed at 390px; next verify dialect selector, tone canvases and focus order with keyboard. |
| Homophones | No horizontal document overflow observed at 390px; next align empty, error and populated result sections with Pronunciation. |
| Notation Guide | Reflows from 600px to 390px; labels stack, examples wrap, and section links stay visible below the sticky navigation. Mock-test audio events separately from live media delivery. |
| Website dictionary result frame | Browser smoke covers actual hover; add screenshots for first lookup, pinned/edge positions, stale badge and zoomed long definitions. |
| Public popup userscript | Mock hover definition rendered; next compare pinned/mobile states, frame isolation and keyboard dismissal. No installed-extension/device claim. |
| Local popup userscript | Mock local hover definition rendered; next capture Add Nôm, order Preview/Confirm/conflict, notes, explored-site tooltip, task/selection bar and offline/timeout states. |
| Public/local Nôm ruby and CJK ruby | Inventory by source and existing behavior tests, not screenshot equivalence; next capture vertical spacing, ruby density, mixed-script fallback, suppression and local settings/translation. |
| Extension/store surface | Website store badge and shared frame are visible; packaging/install, permissions, popup/options under a real browser profile remain unverified. |

Acceptance: no page-level clipping at 320/390/768 CSS px (intentional internal scroll limited to designated region), visible focus at keyboard zoom, no inaccessible modal action, and screenshots per distinct interaction state. Keep jsdom for state and event-order verification only.

## Roadmap and operational signals

1. **P1 fault tolerance:** add structured diagnostics for cache-read timeout, writer-idle timeout, CAS conflicts and recovery, and release asset verification; record result category, durations and counts, never dictionary input text, history, notes or URLs. Assert exactly one terminal event per operation and no extra write from recovery. Retain synthetic browser gates and separate non-blocking external health.
2. **P2 visual and performance:** finish the mobile guide and review shared navigation at 320px; capture baseline and candidate in the same Chromium revision, viewport, font policy and mock data. Add cold/warm cache duration and first lookup latency with a public pinned corpus; track p50/p95 in CI artifacts without treating an external asset failure as an app regression. Add mutation/retry sequences for local modals and explored styling, while preserving mock transport.
3. **P2 quality metrics:** compare same source inventory and explicit generated/vendor exclusions; record baseline SHA, selected Node/Chromium versions and test counts. Split code quality proxies from user-facing reliability dashboards. Apply budgets only after measuring a stable trend and keep the old workflow for equal-SHA comparisons.
4. **P2 disk-constrained seven-day rollback:** prefer immutable release artifacts/pinned commit and manifest hashes on durable remote storage, locally cache only active and last-known-good revisions, and retain seven days of small manifests plus checksummed pointers. If offline rollback is necessary, retain one compressed full snapshot plus validated compressed incremental revisions with a byte cap; refuse pruning the current and last-good generation, require checksum verification and rehydrate on demand. If snapshots exceed quota, report that seven-day local rollback cannot be guaranteed, offer offload, and do not silently drop the last rollback. Rehearse with an isolated synthetic dictionary: simulated low disk and interrupted download preserve current version, corrupt artifacts reject, last-good rollback passes smoke, and a day-seven manifest can restore on a clean environment.

No production release, data or device access. Screenshot set is synthetic evidence, not a pixel-baseline gate.
