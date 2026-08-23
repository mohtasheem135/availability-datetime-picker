# Core engine deep dive

Everything in `src/core/` is pure TypeScript: no React, no browser APIs, no
`'use client'`. The only external dependency is `TZDate` from `@date-fns/tz`
(inside [zoned-day.ts](../src/core/zoned-day.ts)). The engine is deliberately
usable standalone — e.g. server-side, to re-validate a range the client
picker produced.

## Vocabulary ([types.ts](../src/core/types.ts))

| Type                | Meaning                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------ |
| `Instant`           | `number` — epoch milliseconds, UTC. The unit of _all_ interval math.                                         |
| `DayKey`            | `string` — `'yyyy-MM-dd'` calendar day in the display zone. Compared lexicographically (safe for ISO dates). |
| `RawBlockInput`     | Untrusted block from the consumer: `{ id, startMs, endMs, kind, label? }`.                                   |
| `AvailabilityBlock` | A validated block, half-open `[start, end)`.                                                                 |
| `MergedInterval`    | Disjoint union of overlapping/touching blocks; keeps every source block for reason attribution.              |
| `SelectionWindow`   | `{ min?, max? }` inclusive instants; each provided side **replaces** the corresponding now-derived bound.    |
| `EngineConfig`      | `timeZone` (required) + optional `now`, trip rules, `window`.                                                |
| `DayInfo`           | `{ day, status, blocks, freeWindows }` — the classified day.                                                 |
| `Slot`              | `{ instant, label, disabled, reason? }` — one selectable tick.                                               |
| `Verdict`           | `{ ok: true } \| { ok: false, violations: Violation[] }`.                                                    |
| `BookingWindow`     | `{ pickup, ret }` instants — a complete candidate range.                                                     |

### Engine defaults (`ENGINE_DEFAULTS`)

| Field                 | Default | Effect                                                                                                                                                                                                                                                                                                |
| --------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `minRentalMinutes`    | 420     | Shortest trip (7 h). Rejects short ranges (`TOO_SHORT`), disables short return slots (`min-duration`), and disables pickup slots from which no minimum trip fits before the next block.                                                                                                               |
| `maxRentalMinutes`    | `null`  | Longest trip, in minutes between the two endpoints — `null` is uncapped. Rejects long ranges (`TOO_LONG`) and disables return slots and whole return days past `pickup + this` (`max-duration`). NOT `maxAdvanceDays`: that bounds how far ahead you may book, this bounds how long the booking runs. |
| `slotIntervalMinutes` | 30      | Wall-clock tick size (`:00`/`:30`). Also the suggestion search grid.                                                                                                                                                                                                                                  |
| `leadTimeMinutes`     | 60      | Earliest pickup = `now + 60 min` (`lead-time` slots, `LEAD_TIME` violations).                                                                                                                                                                                                                         |
| `turnaroundMinutes`   | 0       | Gap required between a trip and any block, on both sides. 0 = exact touch allowed (half-open).                                                                                                                                                                                                        |
| `maxAdvanceDays`      | 365     | Booking horizon from `now` (`BEYOND_MAX_ADVANCE`).                                                                                                                                                                                                                                                    |

These are **client-side product constants** — a consumer with per-resource
settings should feed them into `EngineConfig` per instance
([limitations.md](./limitations.md) #2).

### Config presets

- `dateOnlyConfig({ timeZone, window, now })` — zeroes `minRentalMinutes`,
  `leadTimeMinutes`, `turnaroundMinutes` so only the window and blocks gate
  selection. Used by the date-only hooks. The engine stays mandatory even
  without times — one availability truth.
- `singleInstantConfig({ timeZone, window, slotIntervalMinutes, now })` —
  same zeroing for single-instant modes (no minimum-trip lookahead).

## Block parsing ([blocks.ts](../src/core/blocks.ts))

**Contract (stated in the file header): blocks are half-open `[start, end)`
— `end` is the exact instant availability resumes.** If a backend means
"blocked through the whole end day", the _consumer's_ mapping layer must
extend `end` to that zone's end-of-day; the engine never changes semantics.

`parseRawBlocks(raw)` validates untrusted input and **never silently
drops** anything (behavioural case 16):

| Input anomaly                          | Handling                                                                      | Issue `problem` |
| -------------------------------------- | ----------------------------------------------------------------------------- | --------------- |
| `null` entry / non-number start or end | skipped                                                                       | `missing-field` |
| `NaN` / `±Infinity`                    | skipped                                                                       | `non-finite`    |
| `end < start` (inverted)               | **swapped and kept** — over-blocking is safer than offering a booked resource | `inverted`      |
| `end === start` (zero-length)          | skipped (no instant is blocked) but still flagged                             | `inverted`      |

Output blocks are sorted by `start`, then `end`. Issues surface on
`engine.issues` and are reported by the UI layer via the `onIssues` prop —
wire them to error monitoring.

`mergeBlocks(blocks)` folds overlapping **or touching** blocks into sorted
disjoint `MergedInterval`s in one pass (input must be sorted, as
`parseRawBlocks` guarantees). Every source block is retained on the interval
so day cells and violations can name the actual reasons (case 13/14).

## Zone-anchored day math ([zoned-day.ts](../src/core/zoned-day.ts))

A "day" is the half-open instant window
`[wall-clock midnight, next wall-clock midnight)` in the display zone —
**23 real hours on spring-forward, 25 on fall-back**. Nothing in this file
adds fixed 24-hour offsets to instants.

Key helpers:

- `dayStart(day, zone)` / `nextDayStart(day, zone)` — via `TZDate`
  construction (DST-correct).
- `endOfDay(day, zone)` — next midnight − 1 ms; the inclusive upper bound to
  use for "future disabled" windows (`window.max`).
- `instantToDayKey(instant, zone)` — via a cached `Intl.DateTimeFormat`
  with locale `en-CA` (which renders `yyyy-MM-dd` directly).
- `addDaysToKey(day, n)` — pure calendar arithmetic through `Date.UTC`
  (no zone involved, cannot be off-by-one).
- `enumerateDaySlots(day, zone, interval)` — real-time steps from midnight
  to (exclusive) next midnight. DST shifts are interval-multiples in
  practice, so ticks always land on the wall-clock grid; a DST day simply
  yields fewer/more slots (46 / 50 for 30-min ticks).
- `roundUpToSlotGrid(instant, zone, interval)` — rounds up to the
  **wall-clock** grid (reads the minute-of-hour in the zone, not
  `instant % gridMs`), so it stays correct in zones with odd UTC offsets.
- `wallTimeToInstant` / `wallTimeParts` — used by minute-precision entry to
  keep a chosen wall time when the day changes.
- `localDateToDayKey` / `dayKeyToLocalDate` — interop with form state that
  stores plain `Date`s. These use the `Date`'s **own local getters**; they
  are boundary helpers, not zone math.
- Label formatters (`formatTimeLabel`, `formatDayLabel`,
  `formatDayTimeLabel`, `formatZoneAbbreviation`) — all `Intl`-based, all
  cached per zone in module-level `Map`s.

## The engine ([engine.ts](../src/core/engine.ts))

`createAvailabilityEngine(raw, config)` resolves defaults, parses + merges
blocks once, and returns a closure-based object. It is **immutable per
creation**: `now` is fixed at creation (injectable for tests), and there is
a per-instance `dayInfoCache` memoizing day classification. Fresh data ⇒
create a fresh engine (the hooks do this via `useMemo` on
`[blocks, config]`).

### Selection window resolution

```
windowMin = config.window?.min ?? now + leadTimeMinutes
windowMax = config.window?.max ?? now + maxAdvanceDays
```

Each explicit side **replaces** its now-derived bound. The
`hasExplicitMin/Max` flags decide _vocabulary_, not behaviour: explicit
bounds report `outside-window` / `OUTSIDE_WINDOW`, while the now-derived
defaults keep the finer-grained `past` / `lead-time` / `BEYOND_MAX_ADVANCE`
reasons. This is how non-booking modes express "past allowed" (`min` far in
the past) or "future disabled" (`max = endOfDay(today)`).

### Turnaround padding

`paddedStart(m) = m.start − turnaroundMs`, `paddedEnd(m) = m.end + turnaroundMs`.
Trip-fit tests (`isPickupFree`, `maxCheckout`, overlap checks in
`validateRange`/`validateInstant`) use padded intervals; **day
classification (`dayInfo`) uses unpadded geometry** — the calendar shows
where blocks _are_, the machinery decides what _fits_.

### `dayInfo(day)` — day classification

Computes the day's `[start, end)` instant window, finds the merged intervals
touching it, sweeps out `freeWindows` (unblocked sub-intervals), then
classifies:

| Status          | Condition                                                                                                            |
| --------------- | -------------------------------------------------------------------------------------------------------------------- |
| `past`          | `day < windowMinDay` — entirely before the selectable window (now-anchored unless an explicit `window.min` moved it) |
| `available`     | no block touches the day                                                                                             |
| `partial`       | blocked, but at least one free sub-window remains (amber-dot day)                                                    |
| `checkout-only` | fully blocked, but a block starts exactly at midnight — that first instant is still a valid trip **end** (half-open) |
| `blocked`       | fully blocked otherwise                                                                                              |

### Slot enumeration

`pickupSlots(day)` — every tick of the day with the first matching reason:

```
instant < windowMin → 'outside-window' (explicit min) | 'past' | 'lead-time'
instant > windowMax → 'outside-window'
!isPickupFree(instant) → 'blocked'
minValidReturn(instant) === null → 'min-duration'   ← case 17: a pickup from
                                                       which no minimum trip fits
                                                       is disabled up front
```

`returnSlots(day, pickup)` — reasons: `outside-window`/`past`,
`min-duration` (before `pickup + minRental`), `max-duration` (after
`pickup + maxRental`), `beyond-clamp` (after `maxCheckout(pickup)`).

The order matters and is first-match-wins: `max-duration` is tested **before**
`beyond-clamp`, so a return past both the length cap and the next booking
reports whichever bound is tighter — the one the user can act on.

`maxCheckout(pickup)` is the padded start of the first merged interval at or
after the pickup, clamped to the horizon — the "you cannot span a block"
rule (case 2). `minValidReturn(pickup)` grid-rounds
`pickup + minRentalMs` up and returns `null` if it exceeds the clamp;
`maxValidReturn(pickup)` is the mirror — `min(pickup + maxRental, clamp)`
grid-rounded **down**, since rounding up would step past the bound it
enforces. The length cap is deliberately NOT folded into `maxCheckout`: that
bound means "the next booking is in the way", carries the `beyond-clamp`
vocabulary, and is also read by `minValidReturn`, `defaultRange` and the
suggester — folding would quietly change four behaviours at once.

Day-level gates are built on slots:
`isPickupDayDisabled(day)` = outside window-day bounds, or
`blocked`/`checkout-only`, or _every_ pickup slot disabled.
`isReturnDayDisabled(day, pickup)` = before the pickup day, or every return
slot disabled. `isDaySelectable(day)` (date-only modes) = inside window-day
bounds and status `available`/`partial`.

### Validation

`validateRange(pickup, ret)` accumulates **all** violations (except
`INVERTED`, which short-circuits): window-min vocabulary as above,
`TOO_SHORT`, `TOO_LONG`, window-max vocabulary, and `OVERLAPS_BLOCKS` listing
**every** offending block (case 20) with turnaround padding applied. The order
is load-bearing: an existing test asserts the exact violation array, so a new
code has to be pushed at its documented position, not appended. Messages are
human-ready, formatted in the display zone.

`validateInstant(instant)` is the standalone-instant model (single modes
without a `rangeAnchor`): window bounds + _strictly inside_ a block —
boundary instants are free on **both** sides (half-open semantics, case 21).

A self-contradictory config — `maxRentalMinutes` below `minRentalMinutes` —
leaves no valid trip at all. Both bounds are still honoured literally rather
than one being dropped, and the contradiction is reported as a
`config-conflict` entry on `engine.issues` so a developer can see why
everything is disabled.

### Defaults and suggestions

`defaultRange(durationMinutes = 2880)` walks the slot grid from the earliest
pickup and returns the first bookable window: full desired duration if it
fits before the clamp, otherwise shrunk to the clamp (never below the
minimum rental) (case 18). Both the requested duration and the shrink branch
are capped by `maxRentalMinutes`, so it never proposes a window the same
engine would immediately reject. When the cap sits _below_ `minRentalMinutes`
no window can satisfy both bounds, so it returns `null` instead of seeding a
selection the user never chose and cannot repair — the contradiction is on
`engine.issues`. `suggestNearestWindow` refuses the same case for the same
reason.

`suggestNearestWindow(desired)` delegates to
[suggest.ts](../src/core/suggest.ts): a bidirectional walk over the slot
grid outward from the desired pickup, scoring each feasible window by
Manhattan distance in ticks — `|Δstart| + 2·|Δduration|` (losing duration
costs double; shifting a trip beats shortening it). Each direction prunes
itself once its `|Δstart|` alone exceeds the best score, so termination is
guaranteed and the search is near-optimal-exit. Returns `null` when nothing
fits within the horizon (case 19's "suggest instead of dead-end"). The length
cap bounds both the desired duration and each candidate's clamp, for the same
reason.

## Complexity notes

- Engine creation: `O(B log B)` (sort) + `O(B)` (merge).
- `dayInfo`: `O(M)` per day, memoized per engine instance.
- `pickupSlots`/`returnSlots`: `O(S · M)` where `S` = ticks/day (48) and the
  `M` factor comes from `isPickupFree`/`maxCheckout` scanning merged
  intervals linearly. Fine for realistic block counts; a binary search over
  `merged` would be the first optimization if block lists grow large.
- `isPickupDayDisabled` calls `pickupSlots` — so a fully rendered month is
  ~`31 × 48 × M` interval tests per render of the calendar. The
  `dayInfoCache` only memoizes classification, not slot lists.

## Invariants (do not break)

1. All interval math on instants; the zone only shapes day boundaries and
   labels. The test suite must pass under `TZ=UTC` **and**
   `TZ=Pacific/Kiritimati`.
2. Half-open `[start, end)` everywhere: blocks, days, free windows.
   Boundary touching is legal at `turnaroundMinutes = 0`.
3. Malformed input is reported, never silently dropped; inverted blocks are
   swapped (over-block, don't under-block).
4. Violations name every offender, not just the first.
5. `hasExplicitMin/Max` changes vocabulary only — never the geometry.
