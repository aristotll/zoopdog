# Review of the recent code (2026-12-16)

Owner, 2026-12-16: "review 3 repos recent code extremely carefully and commit the improvement plan and
improve them accordingly." This is the zoopdog part. Branch `claude/quality-pass`; reviewed at `d8f36fc`.

## Scope

| Range | What | Depth |
|---|---|---|
| `5417fac..4fe4f7a` (owner, 2026-12-02) | `-local` popup asks `GET /v1/zoopdog/lookup` instead of embedding the dictionary (`cbe4d5d`); `:8770` write guard and control-token contract (`c313b6c`, `802f066`); hostile-gloss render test and the `innerHTML` lint rule (`5e5a756`); dictionary audit baseline (`4fe4f7a`). | Only what earlier rounds did not cover. Rounds 5-11 of `docs/2026-12-12-quality-pass-plan.md` took `4fe4f7a` as their baseline and read the whole runtime; round 11 read `popupdict.runtime.js`, `popup-nom-review.js` and every `-local` fragment. Re-read here: the lookup call path end to end (`local-server.js` `zooServerLookup` -> `popupdict.runtime.js` hover -> book-translator `scripts/reader/popup_lookup.py`), the lint rule, the write-guard contract test. The dictionary audit is data plus a baseline file: checked for consistency only. |
| `164e439..e4b5813` (round 12) | vnedict payload pruning, circuit breaker and request timings, `release --prune --keep`, bad-response handling, `zooReportOnce`, the corrupt review-queue backup, the Escape guard, the Nôm form guards, the explored-cache cap, Z8 in CI. | Deepest. Every changed source file read in full with its callers and tests: `local-transport.js`, `local-server.js`, `local-selection-bar.js`, `local-explored-highlight.js`, `local-nom-form.js`, `local-modal.js`, `local-requests.js`, `popup-report.js`, `nom-review-store.js`, `popup-nom-review.js` (queue glue), `build-extension-vnedict-json.js`, `publish-runtime-dictionary.js`, `release-userscripts.js`, `quality-metrics.js`, `test-fast.js`, `.github/workflows/verify.yml`, `Makefile`. |
| `b7932a4..e6a2b34` (visual rounds) and `e6a2b34..d8f36fc` (UI styles) | Light-mode colour pairs, phone layouts, frame sense grouping (`zd-frame-senses.js`), homophone paging and capitals (`zd-pron-format.js`), tap lookup on the demo page, ARIA roles, focus rings, the safe-HTML attribute list, popup host-CSS reset, `-local` modal phone layout and Confirm styling. | Every changed JS file read in full; CSS read for specificity and box-model mistakes; each contrast ratio in the commit messages and docs recomputed (all correct: 5.72, 7.19, 6.40, 5.69, 3.45, 6.19, 7.58, 7.46). |

## Method

- Read each path, then wrote a probe or a failing test before writing a finding down. A finding that
  could not be confirmed is marked [UNCLEAR] with what would confirm it.
- Baseline gates at `d8f36fc`: `make verify` 743 tests, 740 pass, 0 fail, 3 skipped (exit 0);
  `make quality-metrics` Z1 15 of 109, Z2 10, Z3 0, Z4 30, Z5 3, Z6 0.
- Checked and found sound (no finding): the breaker's admit/probe/settle state machine (one probe at
  a time, a probe whose send throws frees the slot, the watchdog always settles, an own-timeout
  request never opens it); the `-local` path guard; `selectReleasesToPrune` (only
  `userscripts-YYYYMMDD-HHMMSS` tags, never the latest, `--apply` required, `gh` mocked in tests);
  vnedict pruning only after the new metadata is written, only `vnedict.<64 hex>.json` names, never on
  a static deploy, and only in the metadata's own directory (every test passes a temp dir); the
  review-queue backup (a failed backup overwrites nothing); the Nôm form's two race guards; the Escape
  guard; the search button's own-entry release; Z8 (`git archive HEAD` copy, exit status gate); the
  popup host reset (`:where()` keeps it at id specificity; every rule of ours outranks it, and the
  `-local` actions are buttons, which it does not touch); the phone modal width (the modals are
  `border-box`, restored size and position are clamped to the viewport); the frame template
  (`{{def}}` is escaped); the CJK-only sense test drops no text in the real dictionary (scanned:
  0 senses with CJK plus a non-ASCII letter and no ASCII letter); `zdFormatHomophonesLike`
  (`matchAll` copies the global regex, a unit-count mismatch is returned untouched).

## Findings

No P0 or P1: nothing in the range loses data, deletes outside what it promises, exposes a write
endpoint or breaks a gate.

| # | Pri | Where | What is wrong | Evidence | Fix | Effort | Status |
|---|---|---|---|---|---|---|---|
| R1 | P2 | `scripts/userscript/local-transport.js:84`, `:202` | The health listener runs inside the request's settle, before the promise's callback. If it throws, the promise never settles (the watchdog is already cleared) and the throw goes into the manager's `onload`/`onerror`. The listener (`zooOnLocalHealthChange`) builds the modals and shows a toast on a third-party page, so it is the piece most exposed to a hostile DOM. A hung request keeps `zooGuard` buttons disabled and the search button's in-flight entry held. Not reproduced on a real page: `zooSetHTML` and `zooShowToast` guard their own failures today, so this is latent. | Probe: `onHealthChange: () => { throw }`, then `onerror()` -> the request is still pending after 400 ms. | The breaker calls the listener in a `try`; a throw is reported once (`console.error`, never thrown on) and the request settles normally. | S | Planned |
| R2 | P2 | `scripts/userscript/local-server.js:57-63` (owner, `cbe4d5d`) | `zooServerLookup` turns every failure into "no match" silently. When the reader server answers 503 because `popup_local_dictionary.json` has not been built (book-translator `popup_lookup.py` says "run `make rebuild-local-userscripts` in zoopdog"), every hover shows nothing and nothing anywhere says why; the breaker counts a 503 as an answer, so the health marker stays "ok". | Read: the rejection handler is `function() { done(null); }`; `popup_lookup.py` returns 503 with that message. | The rejection is passed to `zooReportOnce('reader-server lookup', error)`: the first failure, with the server's message, goes to the console once; the hover still shows nothing. No UI element added. | S | Planned |
| R3 | P3 | `scripts/build-extension-vnedict-json.js:251` | "Keeps two generations" (plan, round 12; the function's comment) does not hold after a rebuild that produces the same revision: the previous metadata then names the current payload, so the one generation before it is deleted and only one payload is left. | Test: publish A, publish B, publish B again -> A is gone. | When the previous metadata names nothing or names the current payload, the newest other payload (by modification time) is kept as the previous generation. | S | Planned |
| R4 | P3 | `scripts/userscript/popup-nom-review.js:115` | The review-queue reset reports under a tag that contains the backup key (with `Date.now()`), so `zooReportOnce` never dedupes it and `__zoopdogLocalStats.errors` gets one key per reset. | Read. | Constant tag; the backup key goes in the logged error. | S | Planned |
| R5 | P3 | `scripts/userscript/local-transport.js:116` | The request log promises "the path only; query parameters (the words looked up) are not kept", but it keeps `path` as given. A server-made Notes action path (`zooRenderNotesAllRows`, `action.path`) may carry a query; `zooLocalRequestUrl` handles exactly that case. [UNCLEAR] whether book-translator sends one today (its docs show `path` and `params` apart). | Read. | The record keeps the path up to `?`. | S | Planned |
| R6 | P3 | `scripts/userscript/local-server.js:58` (owner, `cbe4d5d`) | The whole hover context goes into the lookup URL. The first text node's clause has no length bound (`getWordAndContext`), so a long unpunctuated node puts kilobytes of page text in every hover's GET, three times longer once percent-encoded; the server reads only the first 2000 characters (`MAX_CONTEXT_CHARS` in `popup_lookup.py`). | Read both sides. | Send at most the first 2000 characters: the same text the server reads, so the answer does not change and the contract is untouched. | S | Planned |
| R7 | P3 | `scripts/lint-userscripts.js:77` (owner, `5e5a756`) | The "one HTML sink" rule catches `innerHTML` only; `outerHTML` and `insertAdjacentHTML` are the same sink and pass. None is used today. | Read; `grep` finds no use. | The rule names all three. | S | Planned |
| R8 | P3 | `scripts/userscript/overlay-labels.js:260` vs `nom-ruby.runtime.js` (visual round, `dd93a2d`) | "Nôm readings at least 10 px" holds in ruby mode (`max(0.65em, 10px)`) but the translated-page overlay draws labels at `max(9, size * scale)`, so a 13 px caption still gets 9 px Nôm there. | Read. | Not changed: the overlay engine is shared with cjk-ruby, so a 10 px floor there is a visual change for both scripts; recorded for a visual round. | S | Not done (visual change, out of this pass) |
| R9 | P3 | `scripts/userscript/local-selection-bar.js` `zooOnLocalHealthChange` | Showing the "server down" toast builds and wires all three modals (document-level `keydown`/`input`/`mousedown` listeners, a hidden container) on any page where three requests failed, which with the server stopped is any page the reader hovers on. Behaviour is correct; it is just more than a toast needs. | Read. | Not changed: a standalone toast means splitting `zooBuildModals`; low value. | M | Not done (low value) |

Not findings (checked because they looked suspicious): the Escape guard asks once per dirty open
modal; the breaker message "next try in 1 s" while a probe is in flight is accurate enough; the
explored-cache cap evicts by answer order, and a page with over 1000 matching hosts (which would
thrash) does not exist in practice; `release --keep` orders by the local-time tag, which only
misorders across a clock-zone change between releases.

## Gates and results

Filled in after the fixes.
