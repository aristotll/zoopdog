# Post-fix review: dictionary state after a peer refresh (2026-12-08)

Reviewed `75f4fe080ae20f3c408f319036a1e2568d80746a`.

## P3: The refresh UI can advertise an older dictionary after the current one is already installed

[The failure handler](https://github.com/aristotll/zoopdog/blob/75f4fe080ae20f3c408f319036a1e2568d80746a/zd-extension/js/zd-dictionary-runtime.js#L194-L203) can recognize a matching installed revision, but [the download failure path](https://github.com/aristotll/zoopdog/blob/75f4fe080ae20f3c408f319036a1e2568d80746a/zd-extension/js/zd-dictionary-runtime.js#L226-L233) omits the pointer already validated by that run. A peer can install that exact version before the failing download returns, yet the UI [shows “Using the previous dictionary” and Retry](https://github.com/aristotll/zoopdog/blob/75f4fe080ae20f3c408f319036a1e2568d80746a/js/popupdict.js#L229-L238).

**Verified:** called the real coordinator in two instances over a shared synthetic adapter. Both resolved the same publication pointer. One installed it, the other's download failed, and it reported `ready-stale` with `payload-fetch` despite the correct installed revision. Data was not lost or rolled back; the defect is misleading status and an unnecessary retry. Existing `node --test test/popup-runtime.test.js` stayed green (66 tests), and [CI on the reviewed commit](https://github.com/aristotll/zoopdog/actions/runs/47987494727) passed verification and browser jobs.

**Plan:** after a failure, recognize a validated peer install only when it matches the last verified pointer, with an authoritative recheck if claiming current state. Keep the stale state for a truly older installation and unavailable for no usable data. Add a deterministic shared-adapter regression for equal and unequal pointers; retain existing rollback and retry checks. No release or live service call was made in this review.
