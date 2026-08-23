# Usage guide

Practical how-to for `availability-datetime-picker`. The
[README](../README.md) covers install and architecture;
[limitations.md](./limitations.md) covers explicit exclusions.

## 1. Pick your mode

| You need                                                               | Component                                     | Value type                                |
| ---------------------------------------------------------------------- | --------------------------------------------- | ----------------------------------------- |
| Trip range with pickup/return times (30-min slots, availability-aware) | `DateTimeRangePicker`                         | `BookingValue { pickup, ret }` — epoch ms |
| One date + one time, 30-min slots                                      | `SingleDateTimePicker` (precision `'slots'`)  | `Instant \| null` — epoch ms              |
| One date + exact-minute time (e.g. actual return time)                 | `SingleDateTimePicker` (precision `'minute'`) | `Instant \| null` — epoch ms              |
| One date, no time (e.g. a service date)                                | `SingleDatePicker`                            | `DayKey \| null` — `'yyyy-MM-dd'`         |
| Date range, no time (e.g. a list filter)                               | `DateOnlyRangePicker`                         | `DayRangeValue { from, to }` — `DayKey`s  |

All components share the same engine, calendar, shell (popover ≥768 px /
drawer <768 px), and design tokens.

## 2. Quick-starts

### Booking range

```tsx
import {
  DateTimeRangePicker,
  BookingValue,
  RawBlockInput,
} from 'availability-datetime-picker'

const [value, setValue] = useState<BookingValue>({ pickup: null, ret: null })

<DateTimeRangePicker
  blocks={rawBlocks}                 // RawBlockInput[] (epoch ms, half-open [start,end)); [] if none
  timeZone={viewerZone}              // optional & display-only (values stay UTC epochs); omit to use the browser's zone
  value={value}
  onChange={(next, { complete, verdict }) => {
    setValue(next)
    if (complete && verdict?.ok !== false) persist(next)
  }}
  layout='column'                    // 'row' (two columns) | 'column' (stacked)
  // config={{ minRentalMinutes: 0, leadTimeMinutes: 0 }}  // override defaults as needed
/>
```

### Single date + time (slots)

```tsx
<SingleDateTimePicker
  timeZone={viewerZone}
  value={instant} // Instant | null (epoch ms)
  onChange={(next, { verdict }) => setInstant(next)}
  blocks={rawBlocks}
  rangeAnchor={tripStartMs} // optional: value = trip END, validated vs the anchor
  config={{ window: { min: currentReturnMs } }} // e.g. extend-only
  label='New return'
/>
```

### Single date + exact minute (past allowed)

```tsx
<SingleDateTimePicker
  timeZone={viewerZone}
  precision='minute'
  value={instant}
  onChange={next => setInstant(next)}
  config={{ window: { min: scheduledReturnMs } }} // past times after this are valid
  label='Actual return time'
/>
```

### Single date, no time (past only)

```tsx
<SingleDatePicker
  timeZone={viewerZone}
  value={dayKey} // 'yyyy-MM-dd' | null
  onChange={setDayKey}
  window={{ min: earliestMs, max: endOfDay(todayKey, viewerZone) }}
  label='Date of maintenance'
  error={formError}
/>
```

### Date range, no time (filter)

```tsx
<DateOnlyRangePicker
  timeZone={viewerZone}
  value={{ from, to }} // DayKeys
  onChange={(range, { complete }) => complete && apply(range)}
/>
```

## 3. Config cookbook

Defaults (`ENGINE_DEFAULTS`, exported from `/core` — documented per field):

| Field                 | Default | Meaning                                           |
| --------------------- | ------- | ------------------------------------------------- |
| `minRentalMinutes`    | 420     | shortest trip (7 h)                               |
| `maxRentalMinutes`    | `null`  | longest trip, in minutes (`null` = uncapped)      |
| `slotIntervalMinutes` | 30      | selectable tick size                              |
| `leadTimeMinutes`     | 60      | earliest pickup = now + 1 h                       |
| `turnaroundMinutes`   | 0       | gap required next to blocks (0 = back-to-back OK) |
| `maxAdvanceDays`      | 365     | booking horizon                                   |

- Pass a `config` override instead of re-hardcoding these numbers at call
  sites.
- "Block any window from now" (host-style tools):
  `config={{ minRentalMinutes: 0, leadTimeMinutes: 0 }}`.
- **Trip length vs booking horizon** — two different caps, easy to confuse.
  `maxAdvanceDays` bounds how far AHEAD a trip may be booked (an absolute
  date); `maxRentalMinutes` bounds how LONG it may run (relative to whichever
  start the user picks). "At most 30 days, starting any time this year" is
  `config={{ maxRentalMinutes: 30 * 24 * 60 }}` — the horizon stays 365.
- `onOpenChange={open => open && refetchAvailability()}` — refresh blocks on
  open.
- `onIssues` — malformed block input reports; wire to your error monitoring.
- **Selection window** — `config.window: { min?, max? }` (epoch ms,
  inclusive). Each provided side replaces its now-derived bound: `min` in
  the past = past selection allowed; `max = endOfDay(todayKey, zone)` =
  future disabled. Outside-window slots/values report `outside-window` /
  `OUTSIDE_WINDOW`.
- **Presets** — `dateOnlyConfig({ timeZone, window })` and
  `singleInstantConfig({ timeZone, window })` zero the trip rules so only
  window + blocks gate selection.
- **`valueFormat`** — the wire format of `value`/`onChange` (all four
  components). Date+time components: `'epoch-ms'` (default),
  `'epoch-seconds'`, `'iso'` (also applies to `rangeAnchor`). Date-only
  components: `'day-key'` (default, `'yyyy-MM-dd'`), `'epoch-ms'`,
  `'epoch-seconds'`, `'iso'` — instant formats encode the day's _start_ in
  `timeZone`. Engine math stays epoch-ms internally; the codecs
  (`encodeInstant`/`decodeInstant`/`encodeDay`/`decodeDay`) are exported
  for your own adapters too.
  ```tsx
  <SingleDatePicker valueFormat='epoch-seconds' value={sec} onChange=... />
  <SingleDateTimePicker valueFormat='iso' value={isoString} onChange=... />
  ```
- **`defaultTime`** (date+time components) — which time a day click
  preselects. `'current-time'` (default) takes the clock, rounds it up to the
  slot grid and looks for that time on the day you picked — at 10:15 with a
  30-minute grid, 10:30. `'day-start'` is the pre-1.4 behaviour, which on a
  future day means 12:00 AM. A literal `'09:00'` pins a fixed time. In every
  case the result is the first _selectable_ slot at or after the target, so a
  blocked target steps forward rather than falling back to midnight.
- **`advanceOn`** (`DateTimeRangePicker`) — when the picker moves from the
  start of the range to the end. `'date'` (default) moves as soon as a start
  date is picked; `'time'` waits for the start time, so one endpoint is
  finished before the user is moved to the next. Under `'time'`, clicking
  another day while the start is unfinished changes the **start** date rather
  than setting the end, and `phase` (and therefore `data-phase`) holds at
  `pick-start` until the time confirms.
- **`showFooter`** — the footer bar (selection summary + Clear/Done) on all
  four components; pass `false` when the surrounding product supplies its
  own summary and actions. Default `true`.
- **`showSlotHints` + `slotHintLabels`** (date+time components) — the ⓘ
  hint next to disabled slots (tooltip on hover, tap-popover on touch).
  `showSlotHints={false}` hides it; `slotHintLabels` overrides the text per
  reason, e.g. `{ 'min-duration': 'Trips need 24 hours minimum' }` — unset
  reasons keep the defaults (exported as `SLOT_REASON_LABELS`).
- **Partially booked days** carry a small dot in the day cell (token
  `--bdp-warning`, default amber) — the day is selectable and its slot list
  explains the blocked hours.
- **`disabled` + `disabledReason`** — greys the trigger, blocks opening,
  shows the reason as a tooltip + muted line (all entry components).
- **`trigger='search-bar'`** — inline pill segments for a search hero (on
  `DateTimeRangePicker`).
- **Trigger clicks while open re-target, never close.** Clicking
  Pickup/Return with the picker already open switches the edited endpoint in
  place. Close via Done, Esc, or a true outside click. On mobile the trigger
  is behind the sheet, so the sheet header carries the step instead.

### Mobile — the `mobile` prop

Below `mobileBreakpointPx` (default 768) the picker is a **sequence of
sheets**: a date sheet scrolling two months at a time, then — once a date is
chosen — a time sheet stacked over it. Nothing is required to get this;
`mobile` only seeds how the sheets present.

Both sheets carry a **summary bar** under the title:

```
PICKUP   [ Mon, Aug 24 ]  [ 5:00 AM ]
RETURN   [ Add date    ]  [ Time    ]
```

Every cell is its own control. Tapping a **time** opens that endpoint's time
step directly — changing only the time never means re-picking the date.
Tapping a **date** returns to the calendar targeting that endpoint. On mobile
this is the only way to re-target, because the sheet covers the trigger
fields. Date-only pickers render no summary: their footer already says the
same thing.

```tsx
<DateTimeRangePicker
  mobile={{
    fullScreen: false, // both sheets full-screen? wins over date/time
    date: 'sheet', // 'sheet' (85dvh) | 'full' (100dvh)
    time: 'sheet', // 'sheet' | 'full' | 'inline'
    months: 2, // months rendered at a time
  }}
  …
/>
```

| Key          | Values                            | Default   |
| ------------ | --------------------------------- | --------- |
| `fullScreen` | boolean                           | unset     |
| `date`       | `'sheet'` · `'full'`              | `'sheet'` |
| `time`       | `'sheet'` · `'full'` · `'inline'` | `'sheet'` |
| `months`     | number                            | `2`       |

- **`fullScreen` is the switch you usually want.** `true` opens both sheets at
  `100dvh`, `false` at `85dvh`. It overrides `date` and `time`, so reach for
  those two only when the date step and the time step need different heights.
- Sheet height is **entirely yours** — there is no in-sheet control that lets
  the viewer change it, so what you pass is what renders.
- `months` is a page size, not a cap: the list appends another page as the
  user scrolls toward the end, stopping at the booking horizon. It starts
  wide enough to include an existing selection, so reopening a trip booked
  eight months out still lands on it.

- `SingleDatePicker` and `DateOnlyRangePicker` select no time, so they accept
  `date` and `months` only — passing `time` is a type error.
- **`time: 'inline'`** puts the slot list back under the calendar in a single
  sheet, as before 1.2. It is the pre-1.2 layout including its drawback: two
  nested scrollers in one draggable sheet, where a downward swipe over the
  slot list can dismiss the sheet. Use it only if you had built around that
  layout.
- `precision='minute'` on `SingleDateTimePicker` always stays inline — the
  hour/minute selects are not a scroller, so they need no sheet of their own.
- Ignored entirely at or above the breakpoint; the desktop popover is
  unchanged.
- Retheme the touch density with `--bdp-control-size-touch` (default 44px)
  and the home-indicator inset with `--bdp-safe-bottom`.
- The month list opens on the first day that can be picked (or on an existing
  selection), and the weekday row is pinned above the scroll region rather
  than repeated inside every month.
- Every band in a sheet — header, summary, calendar, slot list, prose,
  footer — shares one horizontal inset. It is `--bdp-sheet-gutter` (16px)
  capped at whatever seven touch-sized day cells leave over, so it holds at
  16px on every phone from 344px up and collapses uniformly below that
  rather than shrinking the day cells.
- **Keep your own page from overflowing sideways.** The sheets are
  `position: fixed`, so they span the _layout_ viewport. If anything on the
  page is wider than the screen, mobile browsers widen that viewport to fit
  and the sheet renders wider than the display, clipped off the edge. The
  usual causes are a flex item missing `min-width: 0`, an unbreakable inline
  token, and a table with no scroll container — none of them in the picker,
  all of them capable of breaking it.

## 4. Value formats — the one rule that prevents bugs

- **Inside picker code:** `Instant` = epoch **milliseconds** UTC.
- **At URL / API boundaries:** convert once, in your adapter, nowhere else
  (e.g. `Math.round(ms / 1000)` out, `sec * 1000` in for epoch-seconds
  APIs).
- **Date-only:** `DayKey` strings (`'yyyy-MM-dd'`), never `Date` objects
  (zone-unambiguous). Helpers: `localDateToDayKey`, `dayKeyToLocalDate`,
  `dayStart`, `endOfDay`.
- **Blocks are half-open `[start, end)`**: `end` is the instant availability
  resumes. If your backend means "blocked through the end day", extend `end`
  to the end of that day in your mapping layer — the engine stays half-open.
- The `timeZone` prop shapes **display only** (day boundaries, labels).
  Values pass through as raw UTC epochs; no conversion happens inside.

## 5. Theming

Import `availability-datetime-picker/styles.css` once, then override
`--bdp-*` custom properties on `:root`. Set them at the root — the
popover/drawer portals to `<body>`, so variables scoped to a wrapper element
will not reach it.

| Variable                      | Default                       | Used for                         |
| ----------------------------- | ----------------------------- | -------------------------------- |
| `--bdp-primary`               | `#1b5eff`                     | selection, CTAs, focus ring      |
| `--bdp-primary-dark`          | `#0f3fcc`                     | CTA hover                        |
| `--bdp-primary-pale`          | `#e8eeff`                     | range band, info tints           |
| `--bdp-foreground`            | `oklch(0.145 0 0)`            | primary text                     |
| `--bdp-muted-foreground`      | `oklch(0.556 0 0)`            | secondary text                   |
| `--bdp-accent`                | `oklch(0.97 0 0)`             | hover surfaces                   |
| `--bdp-card`                  | `oklch(1 0 0)`                | popover/drawer/field surfaces    |
| `--bdp-destructive`           | `oklch(0.577 0.245 27.325)`   | invalid state                    |
| `--bdp-ring`                  | `oklch(0.708 0 0)`            | focus-visible ring               |
| `--bdp-red-pale`              | `#fee8e8`                     | invalid tint                     |
| `--bdp-warning`               | `#d97706`                     | partial-day dot                  |
| `--bdp-border-muted`          | `#e8e2da`                     | default borders                  |
| `--bdp-border-muted-strong`   | `#d8d0c4`                     | emphasis borders, drawer handle  |
| `--bdp-radius-xs/sm/md/lg`    | `6px / 10px / 14px / 20px`    | radius scale                     |
| `--bdp-shadow-elevated`       | soft two-layer shadow         | popover elevation                |
| `--bdp-border-width-hairline` | `1px`                         | hairline borders                 |
| `--bdp-border-width-medium`   | `1.5px`                       | field borders                    |
| `--bdp-control-size`          | `36px`                        | day / slot hit area (desktop)    |
| `--bdp-control-size-touch`    | `44px`                        | day / slot hit area (in sheets)  |
| `--bdp-safe-bottom`           | `env(safe-area-inset-bottom)` | sheet home-indicator inset       |
| `--bdp-sheet-gutter`          | `16px`                        | sheet horizontal inset (max)     |
| `--bdp-sheet-gutter-min`      | `4px`                         | sheet inset floor on tiny phones |
| `--bdp-month-label-height`    | `32px`                        | sticky month caption height      |

Tokens are the first of three styling handles. For per-part control — the
`bdp-*` hook classes, the `data-*` state attributes, and the `classNames` part
map — see [styling-api.md](./styling-api.md). It also explains why a Tailwind
class passed via `classNames` needs the `!` modifier.

## 6. Recipes

### URL as a projection of state

Keep in-progress selection in local state; write only completed ranges
through to the URL (in whatever unit your URL uses); read the URL once on
mount. This avoids fighting between half-picked state and URL round-trips.

### Refresh availability on open

```tsx
<DateTimeRangePicker
  onOpenChange={open => {
    if (open) refetchBlocks()
  }}
  ...
/>
```

### react-hook-form

Keep `Instant | null` in form state via `Controller`; convert to the API
format in the submit handler, not in the field.

### Headless (bring your own UI)

`useBookingPicker`, `useSinglePicker`, `useSingleDateSelect`, and
`useDateRangeSelect` expose the exact state machines the styled components
use — selection, day statuses, slot lists, verdicts, blocked-attempt
callbacks — with no DOM.

## 7. Troubleshooting

- **"Day looks off by one"** — you converted a `DayKey` through a `Date` in
  the wrong zone. Keep day keys as strings; convert only at the boundary.
- **"All slots disabled"** — lead time: earliest pickup is
  `now + leadTimeMinutes`. For non-booking surfaces pass
  `leadTimeMinutes: 0`.
- **"Pickup slot disabled with 'Trip too short'"** — no valid return fits
  before the next block (`minRentalMinutes`); that's overlap prevention, not
  a bug.
- **"Selection vanished"** — it can't; the state machine never wipes. If the
  value changed unexpectedly, check your controlled-value echo (are you
  feeding `onChange` back into `value`?).
- **"Popover unstyled / grey buttons"** — you forgot
  `import 'availability-datetime-picker/styles.css'`.
- **"Selected days / slots are invisible under Tailwind"** — fixed in 1.0.1.
  Earlier versions shipped their utilities inside a cascade layer, so a consumer
  who imported the package stylesheet before their own Tailwind had the layer
  sorted below their preflight, which blanked the selection. Upgrade; import
  order no longer matters. If you added a workaround (pinning the import order,
  or listing `bdp` in your own `@layer` statement) you can remove it — a `bdp`
  entry is now a harmless no-op.
- **"Theme override ignored"** — set `--bdp-*` on `:root`, not a wrapper
  (portals).
- **`onIssues` firing** — malformed block input; the engine kept the valid
  blocks and reported the rest.
- **Engine behavior questions** — `npm test`; the engine test matrix is
  executable documentation. Zone independence:
  `TZ=UTC npx vitest run && TZ=Pacific/Kiritimati npx vitest run`.
