# Testing

## What is tested

Two suites. [src/core/engine.test.ts](../src/core/engine.test.ts) (573
lines, vitest) carries the behavioural matrix and is **executable
documentation of the engine's behavioural contract** — one `describe` block
per case, where "case NN" refers to the origin app's booking-date analysis
document (see
[provenance-and-sync.md](./provenance-and-sync.md#the-case-nn-numbering)).
[src/core/value-format.test.ts](../src/core/value-format.test.ts) (79 lines)
pins the `valueFormat` codecs: lossless round-trips through `epoch-ms`,
`epoch-seconds` and `iso`, and zone-sensitive day encoding.

| Describe block                     | Contract pinned                                                                                                                                                                                        |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| case 1                             | Full-day block classified `blocked`, distinct from `past`; day frees when the block ends at midnight; source blocks exposed for reason display.                                                        |
| case 2/8                           | `maxCheckout` clamps to the next block's start; every return day beyond the clamp disabled; return exactly at the block boundary allowed (midnight slot only).                                         |
| case 3                             | Day a block releases = `partial`; pickup slots before the release instant disabled, after enabled.                                                                                                     |
| case 4                             | Block starting mid-day keeps the free morning; morning pickups enabled iff the minimum trip still fits.                                                                                                |
| case 5                             | Block ending mid-day frees the rest of the day.                                                                                                                                                        |
| case 6                             | Intra-day block → `partial`; both sides of the free window handled.                                                                                                                                    |
| case 7                             | `turnaroundMinutes=0` allows an exact touch; a configured gap rejects it.                                                                                                                              |
| case 13                            | Multiple blocks per day all considered (7 h trip rejected in a 6 h gap); both blocks exposed on the day.                                                                                               |
| case 16                            | Malformed blocks surfaced as issues, valid remainder still used.                                                                                                                                       |
| case 17                            | `minValidReturn` = null when the minimum trip can't fit; that pickup slot disabled up front.                                                                                                           |
| case 18                            | `defaultRange` lands in free space, honors lead time, shrinks to the available gap.                                                                                                                    |
| case 19                            | Deep-linked ranges validated with reasons; every problem flagged.                                                                                                                                      |
| case 20                            | A range spanning several blocks names **all** of them.                                                                                                                                                 |
| case 21                            | Half-open boundaries: pickup at block end OK, return at block start OK, one minute of overlap rejected either side.                                                                                    |
| cases 11/12                        | Day keys anchored to the display zone (not the runtime zone); spring-forward day has 46 slots / fall-back 50; a block spanning the DST gap stays wall-hour-tight; trip duration measured in real time. |
| lead time and past slots           | `past` vs `lead-time` reasons distinct; whole past days disabled.                                                                                                                                      |
| nearest-valid-window suggestion    | Moves a blocked window to the nearest free one preserving duration; clamps to lead time; null when nothing fits the horizon.                                                                           |
| slot grid rounding                 | Grid instants pass through; odd instants round up on the wall-clock grid.                                                                                                                              |
| explicit selection window (past)   | `window.min` in the past makes past days/slots selectable; `outside-window` before it; instants validated against the window, not now.                                                                 |
| explicit selection window (future) | `window.max` = end of today keeps today selectable, disables tomorrow; `OUTSIDE_WINDOW` beyond it.                                                                                                     |
| date-only config with blocks       | Fully blocked days gated; partial days stay selectable.                                                                                                                                                |
| single-instant semantics           | Strictly-inside rejected, both boundaries allowed; off-grid minute instants accepted; zeroed min-rental removes the min-duration lookahead.                                                            |
| window defaults for booking config | Without an explicit window, past/lead-time reasons and horizon violations keep their fine-grained codes.                                                                                               |

Tests inject a fixed `now` via `EngineConfig.now` — no fake timers, no
wall-clock dependence.

## The timezone-independence requirement

The suite must pass **identically under any runtime zone**:

```bash
npm run test:tz    # TZ=UTC vitest run && TZ=Pacific/Kiritimati vitest run
```

CI runs the full matrix (Node 20/22 × the two zones). Kiritimati (UTC+14,
no DST) is the far-edge choice. If a change passes in one zone and fails in
the other, it has introduced runtime-zone-dependent math — the bug class
this package exists to eliminate. Fix the math, never the test.

## What is NOT tested (known coverage gaps)

- **The react/ hooks and ui/ components have no automated tests.** The
  hooks' transition rules (anti-wipe, re-clamp, restart-before-start) and
  the shell's re-target guard are verified only through the engine's
  guarantees plus manual/example usage. If you touch
  `use-booking-picker.ts` transition logic, there is no safety net —
  consider adding `@testing-library/react` hook tests in the same PR.
- **The examples are build gates, not assertion suites** — they catch
  packaging/SSR regressions (directives, imports, CSS), not behaviour.
- **The stylesheet has no visual regression tests**; the CSS collision gate
  checks name collisions only. Dead classes (utilities with no backing
  token) are not caught — one exists today, see
  [styling-and-theming.md](./styling-and-theming.md#known-dead-class-pre-publish-fix-list).

## Adding a test

Follow the existing pattern: build blocks with the helpers at the top of
the file, create an engine with a fixed `now` and explicit `timeZone`,
assert on statuses/slots/verdicts. Name the `describe` after the behaviour
(and the case number if it maps to one). Run `npm run test:tz` before
calling it done.
