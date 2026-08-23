# availability-datetime-picker

Availability-aware date & time pickers for React, built around one idea:
**an invalid selection must be unselectable, not caught-and-wiped after the
fact.** Blocked periods, minimum durations, lead times, and booking horizons
are enforced _while picking_ — the calendar, the time slots, and the final
verdict all derive from one pure engine, so they can never disagree.

- **4 styled components** — trip range + times, single date + time (30-min
  slots or exact minute), single date, date-only range — sharing one
  responsive shell: a popover ≥768 px, and below it bottom sheets that step
  from a scrolling month list to the time list, with 44 px touch targets.
- **Headless hooks** if you want your own UI on the same state machines.
- **A pure availability engine** (`/core`, zero React) you can also run
  server-side to validate what the client picked.
- **Timezone-parameterized**: values are UTC epoch milliseconds; the
  `timeZone` prop shapes only day boundaries and labels. The engine's test
  matrix passes identically under `TZ=UTC` and `TZ=Pacific/Kiritimati`.
- **Self-contained styling**: one shipped stylesheet, no Tailwind required,
  themeable at runtime via CSS custom properties.

## Install

```bash
npm install availability-datetime-picker
npx availability-datetime-picker init     # optional: wires up the stylesheet
```

`init` detects Next.js (App Router or Pages) or Vite, shows you the exact line
it wants to add and where, and asks before writing. It is idempotent, supports
`--dry-run` and `--yes`, and has zero dependencies of its own. Everything it
does is a one-line edit you can equally make by hand.

Requirements: React 18 or 19. The package is **ESM-only** and ships
`'use client'` directives per file — it works out of the box in Next.js
(App Router / RSC), Vite, and any modern bundler.

## Quick start

```tsx
import { useState } from 'react'
import { DateTimeRangePicker, BookingValue } from 'availability-datetime-picker'
import 'availability-datetime-picker/styles.css'

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone

export function TripDates() {
  const [value, setValue] = useState<BookingValue>({ pickup: null, ret: null })
  return (
    <DateTimeRangePicker
      blocks={[
        // Half-open [start, end): `end` is the instant availability resumes.
        {
          id: 'b1',
          kind: 'booking',
          start: 1767225600000,
          end: 1767484800000,
          label: 'Booked',
        },
      ]}
      timeZone={zone}
      value={value}
      onChange={(next, { complete, verdict }) => {
        setValue(next)
        if (complete && verdict?.ok !== false) save(next)
      }}
    />
  )
}
```

## Pick your component

| You need                                                | Component                                     | Value type                                |
| ------------------------------------------------------- | --------------------------------------------- | ----------------------------------------- |
| Trip range with pickup/return times, availability-aware | `DateTimeRangePicker`                         | `BookingValue { pickup, ret }` — epoch ms |
| One date + one time, 30-min slots                       | `SingleDateTimePicker` (precision `'slots'`)  | `Instant \| null` — epoch ms              |
| One date + exact-minute time                            | `SingleDateTimePicker` (precision `'minute'`) | `Instant \| null` — epoch ms              |
| One date, no time                                       | `SingleDatePicker`                            | `DayKey \| null` — `'yyyy-MM-dd'` string  |
| Date range, no time (filters)                           | `DateOnlyRangePicker`                         | `DayRangeValue { from, to }` — `DayKey`s  |

All four share the engine, calendar, shell, and tokens. See
[docs/usage.md](./docs/usage.md) for per-mode quick-starts, the config
cookbook, and troubleshooting; [docs/limitations.md](./docs/limitations.md)
for explicit exclusions.

## Styling & theming

Import the stylesheet once:

```ts
import 'availability-datetime-picker/styles.css'
```

The sheet is **safe to drop into any app, in any import order**: no global
resets (a minimal element reset is scoped to package-rendered roots), every
utility ships prefixed (`.adp\:flex`, never a bare `.flex`) so nothing can
restyle your elements, and utilities ship unlayered so your CSS framework's
preflight can never break the picker. It coexists with no CSS framework,
Tailwind v3, or Tailwind v4.

Retheme at runtime by setting `--bdp-*` custom properties on `:root`
(the picker portals its popover/drawer to `<body>`, so set them at the
root, not on a wrapper):

```css
:root {
  --bdp-primary: #7c3aed; /* selection, CTAs        */
  --bdp-primary-dark: #5b21b6; /* hover                  */
  --bdp-primary-pale: #f3e8ff; /* range band, info tints */
  --bdp-radius-sm: 6px; /* inner controls         */
}
```

Full token list (colors, radius scale, shadow, border widths) in
[docs/usage.md#theming](./docs/usage.md#theming).

Beyond tokens, every part carries a `bdp-*` hook class and publishes its state
as `data-*`, and all four components accept a `classNames` part map:

```css
/* plain CSS — no props, no build step */
.bdp-day[data-status='blocked'] {
  background-image: repeating-linear-gradient(
    45deg,
    transparent 0 4px,
    rgb(0 0 0 / 0.06) 4px 8px
  );
}
```

```jsx
<DateTimeRangePicker classNames={{ daySelected: '!bg-fuchsia-600' }} />
```

Tailwind utilities passed through `classNames` need the `!` modifier — the
package's utilities are unlayered, so a layered utility of yours cannot outrank
them. Full part list, `data-*` inventory and the specificity rules:
[docs/styling-api.md](./docs/styling-api.md).

## Server-side validation

The pure engine is importable without any client code:

```ts
import { createAvailabilityEngine } from 'availability-datetime-picker/core'

const engine = createAvailabilityEngine(blocks, { timeZone: 'UTC' })
const verdict = engine.validateRange(pickupMs, returnMs)
if (!verdict.ok) reject(verdict.violations)
```

## Architecture

```
core/    Pure TS availability engine — day statuses, slot enumeration,
         range/instant verdicts, nearest-window suggestions. No React.
react/   Headless hooks: useBookingPicker, useSinglePicker,
         useSingleDateSelect, useDateRangeSelect.
ui/      Styled components on react-day-picker, Radix Popover/Tooltip, vaul.
```

Engine rules are all configurable (`EngineConfig`): `minRentalMinutes` (420),
`maxRentalMinutes` (`null` — uncapped trip length, distinct from the horizon),
`slotIntervalMinutes` (30), `leadTimeMinutes` (60), `turnaroundMinutes` (0),
`maxAdvanceDays` (365), plus an explicit `window {min,max}` for past-allowed
or future-capped selection. Presets `dateOnlyConfig()` /
`singleInstantConfig()` zero the trip rules.

Full internals documentation — layer-by-layer deep dives, design decisions
and invariants, build/CI mechanics, test-matrix map — starts at
[docs/README.md](./docs/README.md).

## Examples

- [`examples/vite-playground`](./examples/vite-playground) — all components,
  no Tailwind, runtime retheme demo.
- [`examples/next-ssr`](./examples/next-ssr) — Next.js App Router smoke test
  (server-side engine + client pickers).

## License

[MIT](./LICENSE)
