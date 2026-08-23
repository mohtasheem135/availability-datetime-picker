# availability-datetime-picker

Releases are cut by bumping `version` in `package.json`, adding the section
here, then pushing a matching `v*` tag — see
[docs/build-tooling-and-ci.md](./docs/build-tooling-and-ci.md#release).

## 1.4.0

Selection-flow and booking-rule work, from a report that picking a start date
seeded 12:00 AM and jumped straight to the end date.

### Added — `config.maxRentalMinutes`, a cap on trip LENGTH

```tsx
config={{ maxRentalMinutes: 30 * 24 * 60 }}   // at most 30 days
```

Not to be confused with `maxAdvanceDays`, which was the only cap available
before: that one bounds how far **ahead** a trip may be booked (an absolute
date), this one bounds how **long** it runs, relative to whichever start the
user picks. `null` (uncapped) is the default, so nothing changes unless you
set it.

Return slots and whole return days past `pickup + cap` disable with a new
`max-duration` reason ("Trip too long"); longer ranges fail with a new
`TOO_LONG` violation. `defaultRange` and `suggestNearestWindow` respect the
cap, so neither can propose a window the same engine would reject. A cap below
`minRentalMinutes` leaves no valid trip at all: both bounds are still honoured
literally rather than one being silently dropped, the contradiction is reported
as a `config-conflict` entry on `engine.issues`, and both proposal paths return
`null` rather than answering with a window that fails their own validator.

New on the engine: `maxValidReturn(pickup)`, and `roundDownToSlotGrid` in
`/core` — the counterpart to `roundUpToSlotGrid`, because the LATEST instant
under a cap has to floor, not round up past the bound it enforces.

### Changed — a day click now seeds the next slot from the clock

**This changes default behaviour.** Picking a future day used to commit the
day's first enabled slot, which on any day but today is 12:00 AM. It now
commits the clock rounded up to the slot grid, anchored to the chosen day: at
10:15 with a 30-minute grid, picking September 1 gives September 1, 10:30 AM.

The old rule was only ever right by accident. On **today** the lead-time
window disables everything earlier, so "first enabled slot" *is* "next
possible time" — the rule degenerated on future days, where nothing disables
midnight. The new default generalises what today already did, and today's
behaviour is unchanged.

Controlled by the new `defaultTime` prop on both date+time components:
`'current-time'` (default), `'day-start'` (the pre-1.4 rule), or a literal
`'09:00'`. In every case the result is the first *selectable* slot at or after
the target, so a blocked target steps forward instead of falling back to
midnight.

### Added — `advanceOn` on `DateTimeRangePicker`

`advanceOn='time'` keeps the edit target on the start of the range until a
start **time** is picked, instead of jumping to the end date the moment a day
is clicked. Default `'date'` — the existing behaviour.

Two things follow from it, both deliberate:

- **`phase` follows the flow.** The seeded instant is still committed on the
  day click (the slot list needs an anchor), so a purely value-derived phase
  would report `pick-end` while the user is still choosing a start time. Under
  `advanceOn: 'time'` it holds at `pick-start`. `phase` is published as
  `data-phase`, so this is public surface.
- **A day click still retargets the start.** While the start is unfinished,
  clicking another day changes the **start** date rather than setting the end.

The footer and mobile sheet title now distinguish "Select a pickup date" from
"Select a pickup time", and both honour the `labels` prop, which the phase
copy previously ignored.

Mobile needed no changes: the time sheet is driven by `selectDay`'s return
value rather than by `editing`, so it was already time-first in spirit.

## 1.3.0

Follow-up to 1.2.0, from screenshots of the mobile sheet on a real phone.

### Changed — the mobile calendar earns the space it takes

Three measurements drove this. On an iPhone SE the date sheet showed **2.1
rows of days**, and the first day the user could actually tap was **7.7px
below the fold** — the month grid starts on the 1st, so opening on the 23rd
rendered 22 past cells first. The weekday row was 44px of `<th>` repeated in
every month, and it scrolled away inside each one.

- The list now **opens on the first day that can be picked**, or on an
  existing selection. Reopening a trip booked months out still lands on it.
- The weekday row is **pinned once above the scroll region**
  (`CalendarWeekdayHeader`) instead of rendered per month. Its labels come
  from react-day-picker's own `formatWeekdayName`, so they cannot drift from
  the grid. `position: sticky` on a `<th>` was tried first and does not
  survive the table's collapsed borders.
- The month caption is 32px (`--bdp-month-label-height`), the sheet handle and
  header give back 8px, and the inter-month gap drops from 20px to 12px.

Net on an iPhone SE: **2 visible day rows → 3, none of them dead**, and 5 in
full screen. On an iPhone 12, 4 → 5 and 7 respectively.

### Added — `mobile.fullScreen`, and sheet height became yours alone

```tsx
<DateTimeRangePicker mobile={{ fullScreen: true }} />
```

`true` opens both sheets at `100dvh`, `false` at `85dvh`. It **overrides
`date` and `time`**, so the common case is one boolean rather than two
matching strings; reach for the per-step values only when the date step and
the time step need different heights.

There is no in-sheet control that changes it. An earlier 1.3.0 draft put a
⌃ / ⌄ toggle in the sheet header, which quietly made `presentation` advisory —
you could ask for `'full'` and a tap would collapse it. The toggle, the
shell's internal `expanded` state, the `bdp-sheet-resize` hook class, the
`sheetResize` part and the now-unused `up`/`down` chevron paths are all gone.
What the prop says is what renders.

### Fixed — one gutter for every band in the sheet

The calendar was inset by 4px while the summary, footer and prose kept 16px,
so the grid started 12px left of the row above it and read as overflowing the
sheet. The narrow inset existed to protect the 44px day cell: seven of them
need 308px, which a 320px screen cannot give up alongside a 16px gutter.

`sheet-gutter` computes the conflict away instead of picking a side —
`max(4px, min(16px, (100% - 7 * --bdp-control-size) / 2))`. Header, summary,
calendar, slot list, prose and footer all use it, so they share one edge: the
full 16px on every phone from 344px up, collapsing together (6px at 320px)
only where the alternative is a sub-44px target. Retheme with
`--bdp-sheet-gutter` / `--bdp-sheet-gutter-min`. The mobile audit now asserts
the bands agree to within 1px and names any that drifts.

### Fixed — trigger fields mangled a real value on a phone

Two side-by-side fields hold "Add date" but not a formatted instant: at 390px
each is 146px, and the flex row shrank the date to its min-content width,
stacking "Wed, Aug 26, 12:00 AM" four words deep into a 98px-tall trigger. The
fields now stack below `mobileBreakpointPx` — `layout='row'` still names the
desktop arrangement — and the value line carries `min-w-0` + `truncate`, so
one clipped line is the worst case. The footer's zone note had the same
problem from the other end and truncated to "Times are in the resource's local
time (G…"; mobile now prints `Times in GMT+5:30`.

### Fixed — `SingleDatePicker` kept its footer inside the scroll region

Clear sat ~300px below the fold on an iPhone SE, reachable only after
scrolling past every rendered month. Every sheet now renders the scroller and
the footer as siblings, the footer pinned.

### Fixed — the sheet could render wider than the screen

Not a bug in the picker, but one it cannot defend against alone, so it is
documented where people will hit it. The sheets are `position: fixed`, so they
span the **layout** viewport. When anything on the surrounding page is wider
than the display, mobile browsers widen that viewport to fit — and the sheet
then renders wider than the screen and is clipped off the edge. Measured on
the docs site: a `min-width: 180px` pager and a flex item without
`min-width: 0` held the layout viewport at 397px on a 320px phone.

[usage.md](./docs/usage.md#mobile--the-mobile-prop) now names the three causes
(a flex item missing `min-width: 0`, an unbreakable inline token, a table with
no scroll container). The mobile audit asserts nothing in the sheet reaches
past its own edges.

### Changed — the month list pages instead of rendering the horizon

`mobile.months` was a cap on a list that otherwise rendered all 13 months of
the default horizon: ~400 day cells and ~4,300px of scroll. It is now a **page
size, default 2** — the list appends another page as an `IntersectionObserver`
sentinel nears the end, and starts wide enough to contain an existing
selection so reopening a trip months out still lands on it.

### Added — a summary bar

The sheet covers the trigger fields, which made "change only the time" a
round-trip through re-picking the date. Both sheets now carry a summary under
the title:

```
PICKUP   [ Mon, Aug 24 ]  [ 5:00 AM ]
RETURN   [ Add date    ]  [ Time    ]
```

Every cell is a control: tapping a **time** opens that endpoint's time step
directly, tapping a **date** returns to the calendar targeting that endpoint.
Rendered by the pickers that have a time step; date-only pickers keep their
footer summary rather than repeating it.

The sheet's height is published as `data-presentation` for consumer CSS.

New styling handles: `bdp-summary`, `bdp-summary-label`,
`bdp-summary-control` (and the matching `classNames` parts), plus `data-part`
and `data-active` on each summary control.

## 1.2.0

### Fixed — the mobile picker was unusable in ways nothing caught

Measured with Playwright across four device profiles (iPhone SE, iPhone 13,
Pixel 5, Galaxy S9+). The worst of it:

- **A downward swipe inside the time list dismissed the sheet**, discarding
  the selection just made. With the list already scrolled, the same swipe did
  nothing at all. Root cause: the sheet held two nested scrollers, so vaul's
  drag detection resolved against the wrong one.
- **The sheet jumped ~190px** the instant a date was tapped — it sized itself
  to its content (74.6% → 92% of the screen on an iPhone SE).
- **The time list was never fully on screen** after picking a date, on any
  device tested — overflowing the bottom by up to 149px.
- **Tap targets were 36×36px**, under the 44px WCAG 2.5.5 / iOS HIG minimum,
  while 35% of the calendar's width sat unused.
- **Every picker announced "Select trip dates"** to screen readers, including
  the single-date ones — the drawer title was one hardcoded string.
- The phase text rendered twice (sheet heading and footer), `max-height` used
  `vh` rather than `dvh`, and nothing reserved the home-indicator inset.

All of it is now pinned by `npm run test:mobile`
([scripts/mobile-audit.mjs](./scripts/mobile-audit.mjs)), which fails if any
of it comes back. Write-up:
[docs/design-decisions.md](./docs/design-decisions.md) §10b.

### Changed — mobile is a scrolling month list, then a separate time step

Below `mobileBreakpointPx` the picker is now **two sheets**: a date sheet
holding one continuously scrolling list of every month in the booking horizon
(no prev/next arrows — a range crossing a month boundary costs a scroll, not
a paging tap), then a time sheet stacked over it. One scroll region per
sheet, which is what makes the swipe bug structurally impossible rather than
patched.

**If you relied on the old single-sheet layout**, `mobile={{ time: 'inline' }}`
restores it — including its nested scrollers. Desktop and tablet are
untouched.

### Added — the `mobile` prop

```tsx
<DateTimeRangePicker
  mobile={{ date: 'sheet', time: 'sheet', months: 6 }} // all optional
/>
```

`date` and `time` take `'sheet'` (85dvh, rounded top) or `'full'` (100dvh);
`time` also takes `'inline'`. `months` caps the month list. `SingleDatePicker`
and `DateOnlyRangePicker` accept `date` and `months` only — passing `time` is
a type error. See [docs/usage.md](./docs/usage.md#mobile--the-mobile-prop).

New styling handles: `bdp-time-sheet`, `bdp-sheet-header`, `bdp-sheet-title`,
`bdp-sheet-back`, `bdp-sheet-close`, `bdp-month-label` (and the matching
`classNames` parts), `data-presentation` / `data-step` on the sheet, and the
`--bdp-control-size`, `--bdp-control-size-touch`, `--bdp-safe-bottom` tokens.

### Changed — `selectDay` reports what it committed

`useBookingPicker`'s `selectDay` now returns `PickerField | null` and
`useSinglePicker`'s returns `boolean`, instead of `void`. Additive: callers
that ignore the result are unaffected. Blocked days stay clickable, so this
is the only reliable way to know whether a click selected anything, and which
endpoint it set.

## 1.1.0

### Fixed — selections rendered invisible under Tailwind

1.0.0 shipped its utilities inside `@layer bdp.utilities`. Cascade layers sort by
first declaration across the whole document, so a consumer who imported the
package stylesheet **before** their own Tailwind got `bdp.*` sorted below `base`
— and their preflight (`button { background-color: transparent }`) then beat the
picker's own fills. Selected days, the selected time slot and the range band
rendered as white text on a transparent background.

Utilities now ship **unlayered** and Tailwind-`prefix(adp)`-compiled, so:

- import order no longer matters, in any consumer;
- the sheet still cannot restyle your app — every utility is prefixed
  (`.adp\:flex`, never a bare `.flex`) and the element reset stays scoped to
  `.bdp` roots.

Four further defects found while fixing it are also resolved: the `@layer`
statement was never actually emitted; ~123 bare global utilities shipped
(including a `.container` family generated from the word "container" in a JSDoc
comment); 14 stock Tailwind `:root` variables leaked, `--spacing` among them; and
the build never cleaned `dist/`, so the published tarball carried orphan modules
from a pre-1.0.0 filename.

**If you worked around this** by pinning the import order or adding `bdp` to your
`@layer` statement, you can remove both. Keeping them is harmless — the layer
simply no longer exists. Full write-up:
[docs/postmortems/2026-07-cascade-layer.md](./docs/postmortems/2026-07-cascade-layer.md).

### Added — a styling API

Three handles, cheapest first: `--bdp-*` tokens, `bdp-*` hook classes with
`data-*` state, and a `classNames` part map.

```css
.bdp-day[data-status='blocked'] {
  background-image: repeating-linear-gradient(…);
}
.bdp-slot[data-reason='lead-time'] {
  display: none;
}
```

```tsx
<DateTimeRangePicker classNames={{ daySelected: 'my-day', popover: 'my-skin' }} />
```

New export: the `PickerClassNames` type. `classNames` is accepted by all four
entry components and `SuggestionBanner`; you may pass an inline object literal,
as the package freezes its identity internally.

Because our utilities are unlayered at `(0,1,0)`, a single consumer class only
_ties_ and resolves by stylesheet order — use a two-part selector, and use
Tailwind's `!` modifier when passing utilities through `classNames`. Full
reference in [docs/styling-api.md](./docs/styling-api.md).

### Added — `npx availability-datetime-picker init`

Detects Next.js (App or Pages Router) or Vite, shows the exact line it wants to
add and where, and asks before writing. Idempotent; `--yes` and `--dry-run`
supported; zero dependencies of its own.

### Added — `availability-datetime-picker/tailwind.css`

Optional. Adds the picker's design tokens to a consumer's **own** Tailwind build,
so `bg-bdp-primary` / `rounded-bdp-lg` work in your markup and in `classNames`.
Never required — the shipped stylesheet remains self-contained.

### Possibly breaking, if you styled the picker's internals

The compiled class names changed: `.bg-bdp-primary` is now
`.adp\:bg-bdp-primary`, `.flex` is now `.adp\:flex`, and the `bdp-bw-*` /
`bdp-scroll` utilities were renamed. These were never a documented API, but the
most common workaround for the bug above was a hand-written `.bg-bdp-primary`
rule — that rule will stop matching. Move any such CSS onto the new hook classes,
which _are_ a supported API and are stable across builds.

## 1.0.0

### Major Changes

- Renamed the `BookingDateTimePicker` component to `DateTimeRangePicker` — a
  domain-neutral name that describes what it is (a date+time range picker)
  rather than one use case. The associated public types are renamed to match:
  `BookingDateTimePickerProps` → `DateTimeRangePickerProps` and
  `BookingValueOf` → `DateTimeRangeValueOf`.

  **BREAKING:** update imports and JSX from `BookingDateTimePicker` to
  `DateTimeRangePicker` (and the two type names above). The headless layer is
  unchanged — `useBookingPicker` and its `BookingValue` type keep their names.

### Minor Changes

- `timeZone` is now optional on every styled component, the `EngineConfig`, and
  the `dateOnlyConfig` / `singleInstantConfig` presets. When omitted, the engine
  falls back to the runtime's own zone (the browser's on the client, the host's
  on a server) via the new exported `resolveTimeZone` helper. Passing an
  explicit `timeZone` keeps the previous behaviour, so this is backward
  compatible.

### Patch Changes

- Fixed two `DateTimeRangePicker` slot-panel bugs during return selection:
  - While picking the return (phase "Select a return date") the time column
    showed the **pickup** slot list, which is only gated by window/blocks/lead
    time — not by `pickup + minRentalMinutes`. Times before the pickup and
    inside the minimum-rental gap therefore looked selectable. The panel now
    mirrors the edited field and previews **return** slots for the earliest
    valid return day, so nothing below the minimum-rental gap is offered.
  - The slot list only auto-scrolled when the calendar day changed, so an
    auto-selected time (e.g. the first legal return) could stay off-screen when
    the list swapped fields on the same day. It now scrolls to the
    selected/first enabled slot on selection changes too, guarded so a normal
    click never jerks the list.
