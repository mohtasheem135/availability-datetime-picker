# Headless layer — the React hooks

`src/react/` contains four state-machine hooks plus a media-query utility.
They own **selection state and transition rules**; all availability truth
comes from the engine they instantiate. Every styled component in `src/ui/`
is a thin skin over one of these hooks — a consumer can bring their own UI
and get identical behaviour.

## The anti-wipe contract (shared by all hooks)

The package's central promise: **an invalid selection can never come into
existence through a hook, and a valid one is never cleared as a side
effect.** Concretely:

- Days that cannot serve the active field are disabled _before_ the user can
  click them.
- A click on a disabled/blocked day is a **no-op** that reports the reason
  via `onBlockedAttempt(dayInfo)` — the UI shows a callout; state is
  untouched.
- Editing one endpoint **re-clamps and auto-adjusts** the other endpoint
  instead of clearing it (see `selectPickupDay` / `setPickupTime` in
  [use-booking-picker.ts](../src/react/use-booking-picker.ts)).
- `clear()` is the only transition that empties a selection, and it is
  always user-initiated.

If a consumer observes a "vanishing selection", the bug is in their
controlled-value echo (not feeding `onChange` back into `value`), not here —
see [usage.md](./usage.md#7-troubleshooting).

## Shared mechanics

All four hooks follow the same patterns:

- **Engine per input change**:
  `useMemo(() => createAvailabilityEngine(blocks, config), [blocks, config])`.
  The memo is on **reference equality** — consumers must keep `blocks` and
  `config` referentially stable (the styled entries memoize the config they
  build, but the `config`/`blocks` props they receive must themselves be
  stable). An unstable reference is _correct_ but rebuilds the engine and
  discards its `dayInfoCache` every render.
- **Controlled or uncontrolled value**: `value` prop wins when provided
  (`controlledValue ?? internal` — for nullable value types the check is
  `!== undefined`, so `value={null}` is a valid controlled empty state);
  `defaultValue` seeds the internal state otherwise. `commit()` always sets
  internal state _and_ calls `onChange` — harmless echo when controlled.
- **Fresh verdict on every commit**: `onChange(value, meta)` carries
  `verdict` (and `complete` where the value is a pair) computed by the
  engine at commit time; the render-time `verdict` is a `useMemo` over the
  current value.
- **Latest-callback refs**: `onChange` / `onBlockedAttempt` are stored in
  refs updated each render, so handler identities don't churn and stale
  closures are impossible.
- **Day identity from the calendar cell**: `dayKeyFromCalendarDate(date)`
  reads the `Date`'s own calendar getters. react-day-picker (run with its
  `timeZone` prop) hands cells `TZDate` instances whose getters return the
  displayed calendar day — so this is _not_ zone math, it is "read the label
  off the cell". Never replace it with an `Intl`-based conversion of the
  underlying instant.

## `useBookingPicker` — the range machine

State: `value { pickup, ret }` + `editing: 'pickup' | 'return'`.
Derived: `phase` (`pick-start` → `pick-end` → `complete`), `verdict`
(null until complete), `suggestion` (nearest valid window, only when the
complete value is invalid).

Transition rules (in [use-booking-picker.ts](../src/react/use-booking-picker.ts)):

| Event                                     | Rule                                                                                                                                                                         |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `selectDay` while editing pickup          | pickup = first enabled pickup slot of the day; if the existing return no longer validates, re-clamp it to `minValidReturn(pickup)` (case 8); switch `editing` to `'return'`. |
| `selectDay` while editing return          | if the clicked day is **before** the current pickup day → treat as a pickup restart from there; else return = first enabled return slot of the day.                          |
| `selectDay` on a day with no enabled slot | no-op + `onBlockedAttempt(dayInfo)`.                                                                                                                                         |
| `setPickupTime(instant)`                  | set pickup; re-clamp return if pushed invalid (cases 8/17).                                                                                                                  |
| `setReturnTime(instant)`                  | set return only.                                                                                                                                                             |
| `applySuggestion()`                       | adopt the suggested window, switch editing to return.                                                                                                                        |
| `clear()`                                 | both endpoints null, editing back to pickup.                                                                                                                                 |

Calendar bindings: `isDayDisabled` gates by `isReturnDayDisabled(day, pickup)`
when editing the return (clamp view), else `isPickupDayDisabled`.
`slotsForActiveField` mirrors the same switch for the slot column.

Note: `editing`'s initial value is derived from `value.pickup` **at mount
only**; afterwards it changes via `setEditing` / the transition rules.

## `useSinglePicker` — one `Instant`, two validation models

The `rangeAnchor` option switches the model
([use-single-picker.ts](../src/react/use-single-picker.ts)):

| Model                    | Gating                                             | Verdict                                             | Use case                                       |
| ------------------------ | -------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------- |
| **With `rangeAnchor`**   | `returnSlots(day, anchor)` / `isReturnDayDisabled` | `validateRange(anchor, value)` — full trip validity | edit-trip: trip start fixed, picking a new END |
| **Without (standalone)** | `pickupSlots(day)` / `isPickupDayDisabled`         | `validateInstant(value)` — window + blocks only     | e.g. "actual return time" entry                |

`precision: 'slots' | 'minute'`:

- `'slots'` — day click commits the first enabled slot of the day.
- `'minute'` — day click **preserves the currently chosen wall-clock time**,
  re-anchored to the new day via `wallTimeParts` + `wallTimeToInstant`; if
  that instant fails validation it falls back to the day's first enabled
  slot. `setTime` accepts any exact-minute instant (the engine's
  `validateInstant` accepts off-grid instants).

## `useSingleDateSelect` / `useDateRangeSelect` — date-only

Both build their engine internally from `dateOnlyConfig({ timeZone, window,
now })` (trip rules zeroed) — see
[use-date-select.ts](../src/react/use-date-select.ts). Day gating is
`engine.isDaySelectable` (inside the window, status `available` or
`partial`); there is no verdict because there is no time component.

`useDateRangeSelect` range rules (same anti-wipe spirit):

- No `from` yet, **or** range already complete, **or** clicked day `< from`
  → restart: `{ from: day, to: null }`.
- Otherwise → complete: `{ from, to: day }`, `onChange` meta reports
  `complete: true`.

Values are `DayKey` strings; interpret them as whole days at the consumer
boundary (`dayStart` / `endOfDay`).

## `useMediaQuery` / `useIsBelowBreakpoint` / `useCanHover`

[use-media-breakpoint.ts](../src/react/use-media-breakpoint.ts) —
`useSyncExternalStore` over `window.matchMedia`, with a server snapshot of
`false`. Consequences:

- SSR renders the **desktop/popover** branch and the **no-hover=false**
  branch; the client corrects on hydration if needed.
- `useIsBelowBreakpoint(px)` uses `max-width: px − 1`, so `px` itself is the
  first "desktop" width.
- `useCanHover()` (`(hover: hover)`) picks tooltip vs tap-popover for the
  slot reason hints.
