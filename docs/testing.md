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

| Describe block                           | Contract pinned                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| case 1                                   | Full-day block classified `blocked`, distinct from `past`; day frees when the block ends at midnight; source blocks exposed for reason display.                                                                                                                                                                                                                                                                                                                                                       |
| case 2/8                                 | `maxCheckout` clamps to the next block's start; every return day beyond the clamp disabled; return exactly at the block boundary allowed (midnight slot only).                                                                                                                                                                                                                                                                                                                                        |
| case 3                                   | Day a block releases = `partial`; pickup slots before the release instant disabled, after enabled.                                                                                                                                                                                                                                                                                                                                                                                                    |
| case 4                                   | Block starting mid-day keeps the free morning; morning pickups enabled iff the minimum trip still fits.                                                                                                                                                                                                                                                                                                                                                                                               |
| case 5                                   | Block ending mid-day frees the rest of the day.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| case 6                                   | Intra-day block → `partial`; both sides of the free window handled.                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| case 7                                   | `turnaroundMinutes=0` allows an exact touch; a configured gap rejects it.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| case 13                                  | Multiple blocks per day all considered (7 h trip rejected in a 6 h gap); both blocks exposed on the day.                                                                                                                                                                                                                                                                                                                                                                                              |
| case 16                                  | Malformed blocks surfaced as issues, valid remainder still used.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| case 17                                  | `minValidReturn` = null when the minimum trip can't fit; that pickup slot disabled up front.                                                                                                                                                                                                                                                                                                                                                                                                          |
| case 18                                  | `defaultRange` lands in free space, honors lead time, shrinks to the available gap.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| case 19                                  | Deep-linked ranges validated with reasons; every problem flagged.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| case 20                                  | A range spanning several blocks names **all** of them.                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| case 21                                  | Half-open boundaries: pickup at block end OK, return at block start OK, one minute of overlap rejected either side.                                                                                                                                                                                                                                                                                                                                                                                   |
| cases 11/12                              | Day keys anchored to the display zone (not the runtime zone); spring-forward day has 46 slots / fall-back 50; a block spanning the DST gap stays wall-hour-tight; trip duration measured in real time.                                                                                                                                                                                                                                                                                                |
| lead time and past slots                 | `past` vs `lead-time` reasons distinct; whole past days disabled.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| nearest-valid-window suggestion          | Moves a blocked window to the nearest free one preserving duration; clamps to lead time; null when nothing fits the horizon.                                                                                                                                                                                                                                                                                                                                                                          |
| slot grid rounding                       | Grid instants pass through; odd instants round up on the wall-clock grid.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| explicit selection window (past)         | `window.min` in the past makes past days/slots selectable; `outside-window` before it; instants validated against the window, not now.                                                                                                                                                                                                                                                                                                                                                                |
| explicit selection window (future)       | `window.max` = end of today keeps today selectable, disables tomorrow; `OUTSIDE_WINDOW` beyond it.                                                                                                                                                                                                                                                                                                                                                                                                    |
| date-only config with blocks             | Fully blocked days gated; partial days stay selectable.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| maximum trip length (`maxRentalMinutes`) | Return slots and whole return days past `pickup + cap` disabled with `max-duration`; `TOO_LONG` at its documented position in the violation array; the bound is inclusive; `maxValidReturn` floors to the grid and yields to a nearer block; `defaultRange` and `suggestNearestWindow` never exceed the cap, and both return `null` rather than propose a window their own validator rejects when the cap sits below the floor; a cap below the floor reports `config-conflict`; uncapped is a no-op. |
| single-instant semantics                 | Strictly-inside rejected, both boundaries allowed; off-grid minute instants accepted; zeroed min-rental removes the min-duration lookahead.                                                                                                                                                                                                                                                                                                                                                           |
| window defaults for booking config       | Without an explicit window, past/lead-time reasons and horizon violations keep their fine-grained codes.                                                                                                                                                                                                                                                                                                                                                                                              |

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

## The mobile audit

[scripts/mobile-audit.mjs](../scripts/mobile-audit.mjs) (`npm run
test:mobile`) drives the real `dist/` in Chromium across four device
profiles — iPhone SE, iPhone 13, Pixel 5, Galaxy S9+ — and asserts the mobile
sheets are usable. Every assertion corresponds to a defect measured on the
pre-1.2 surface, so re-introducing one fails the run:

| Assertion                                                                    | The defect it pins                            |
| ---------------------------------------------------------------------------- | --------------------------------------------- |
| Swiping down inside the slot list does not dismiss the sheet                 | it did, discarding the selection              |
| Exactly one scroll region per sheet                                          | two nested scrollers were the root cause      |
| Sheet height unchanged across a selection                                    | it jumped ~190px on the first date tap        |
| The slot list is fully within the viewport                                   | it overflowed the bottom on every device      |
| Day and slot cells ≥ 44px on both axes                                       | they were 36×36                               |
| Month grid fills ≥ 90% of the sheet width                                    | 35% of the width was dead space               |
| ≥ 2 months, each strictly below the previous                                 | one month at a time, behind arrows            |
| Each picker announces its own sheet title                                    | all four announced "Select trip dates"        |
| The step name appears once                                                   | header and footer said the same sentence      |
| The sheet reserves the home-indicator inset                                  | nothing did                                   |
| Every band shares one horizontal edge (±1px)                                 | the calendar sat 12px left of the summary     |
| The list opens on a day that can be picked                                   | 22 past cells pushed today off a 320px screen |
| Exactly 7 weekday cells per sheet                                            | the row repeated once per rendered month      |
| `mobile.fullScreen:true` fills the viewport; no sheet ships a resize control | height was a seed the viewer could undo       |
| Escape unwinds one step; the close control dismisses                         | —                                             |

It builds its own harness (esbuild, into `node_modules/.cache/`) against
`dist/`, so it exercises what a consumer installs. **Run `npm run build`
first** — a stale `dist/` audits stale code.

Playwright is deliberately not a dependency: it would add ~300MB of browsers
to every install. The script resolves `playwright` or `playwright-core` from
anywhere Node can see and **skips with a message** when neither is present,
so `npm run build` and CI never break on a missing browser. To run it:

```bash
npm i -D playwright && npx playwright install chromium
npm run build && npm run test:mobile
```

Two things it cannot judge, because headless Chromium has neither: the `dvh`
sizing against a collapsing mobile URL bar, and the safe-area inset against a
real home indicator. Both need a device.

## What is NOT tested (known coverage gaps)

- **The react/ hooks and ui/ components have no unit tests.** The hooks'
  transition rules (anti-wipe, re-clamp, restart-before-start) and the
  shell's re-target guard are verified only through the engine's guarantees,
  the mobile audit above, and manual/example usage. If you touch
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
