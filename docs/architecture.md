# Architecture

## The three layers

```
┌───────────────────────────────────────────────────────────────┐
│ ui/        Styled components ('use client')                   │
│            react-day-picker calendar, Radix Popover/Tooltip,  │
│            vaul drawer, slot lists, banners, trigger fields   │
├───────────────────────────────────────────────────────────────┤
│ react/     Headless state machines ('use client')             │
│            useBookingPicker · useSinglePicker ·               │
│            useSingleDateSelect · useDateRangeSelect ·         │
│            useMediaQuery/useIsBelowBreakpoint/useCanHover     │
├───────────────────────────────────────────────────────────────┤
│ core/      Pure TypeScript availability engine (no React,    │
│            no 'use client', no browser APIs)                  │
│            createAvailabilityEngine · blocks · zoned-day ·    │
│            suggest · types                                    │
└───────────────────────────────────────────────────────────────┘
```

The dependency direction is **strictly `core ← react ← ui`**:

- `core/` imports nothing from the other layers (only `@date-fns/tz`).
- `react/` imports from `core/` only.
- `ui/` imports from `react/` and `core/`, plus the vendored UI deps
  (`react-day-picker`, `@radix-ui/react-popover`, `@radix-ui/react-tooltip`,
  `vaul`).

Nothing may import "upward". This is what makes the `/core` subpath
server-safe: `availability-datetime-picker/core` resolves to
[src/core/index.ts](../src/core/index.ts), whose import graph contains zero
`'use client'` files, so the engine can run in Node / RSC / edge runtimes for
server-side validation of what a client picker produced.

## Entry points

| Import specifier                            | File                                                           | Contents                                                                                                                      |
| ------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `availability-datetime-picker`              | [src/index.ts](../src/index.ts)                                | Everything: engine + hooks + styled components + all types.                                                                   |
| `availability-datetime-picker/core`         | [src/core/index.ts](../src/core/index.ts)                      | Engine, block parsing, zoned-day helpers, config presets. Server-safe.                                                        |
| `availability-datetime-picker/styles.css`   | built from [src/styles/index.css](../src/styles/index.css)     | The one shipped stylesheet (see [styling-and-theming.md](./styling-and-theming.md)).                                          |
| `availability-datetime-picker/tailwind.css` | extracted from [src/styles/theme.css](../src/styles/theme.css) | **Optional.** The `@theme` block alone, for consumers who want the design tokens in their own Tailwind build. Never required. |
| `npx availability-datetime-picker` (`bin`)  | [src/cli/index.ts](../src/cli/index.ts)                        | The `init` setup command. Node-only; zero dependencies.                                                                       |

## File-by-file map

### `src/core/` — the pure engine

| File                                           | Role                                                                                                                                                                                                                      |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [types.ts](../src/core/types.ts)               | Every shared type (`Instant`, `DayKey`, `RawBlockInput`, `AvailabilityBlock`, `EngineConfig`, `DayInfo`, `Slot`, `Verdict`, …), `ENGINE_DEFAULTS`, and the two config presets `dateOnlyConfig` / `singleInstantConfig`.   |
| [blocks.ts](../src/core/blocks.ts)             | `parseRawBlocks` (untrusted-input validation — never silently drops) and `mergeBlocks` (overlapping/touching blocks → sorted disjoint intervals, sources retained). The half-open `[start, end)` contract is stated here. |
| [zoned-day.ts](../src/core/zoned-day.ts)       | All zone-aware helpers: day-key ↔ instant conversion, day boundaries, slot enumeration, wall-clock round-up, label formatting, `Date` interop. The only file that touches `@date-fns/tz` / `Intl`.                        |
| [engine.ts](../src/core/engine.ts)             | `createAvailabilityEngine(raw, config)` — the factory returning the `AvailabilityEngine` object every other layer consumes. Day classification, slot gating, range/instant validation, clamps, defaults.                  |
| [suggest.ts](../src/core/suggest.ts)           | `suggestNearestWindow` — Turo-style nearest-valid-window search (Manhattan distance over slot ticks, duration deviation weighted 2×). Engine wires its own internals in via `SuggestContext`.                             |
| [value-format.ts](../src/core/value-format.ts) | `encodeInstant`/`decodeInstant`/`encodeDay`/`decodeDay` — the `valueFormat` codecs (`'epoch-ms'`, `'epoch-seconds'`, `'iso'`, `'day-key'`). Translate at the component boundary; engine math stays epoch ms.              |
| [index.ts](../src/core/index.ts)               | The `/core` subpath barrel (server-safe exports).                                                                                                                                                                         |
| [engine.test.ts](../src/core/engine.test.ts)   | The vitest matrix — one `describe` per behavioural case. See [testing.md](./testing.md).                                                                                                                                  |

### `src/react/` — headless hooks

| File                                                            | Role                                                                                                                                                   |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [use-booking-picker.ts](../src/react/use-booking-picker.ts)     | Range (pickup + return) state machine. Also exports `dayKeyFromCalendarDate`, used by every other hook and the calendar.                               |
| [use-single-picker.ts](../src/react/use-single-picker.ts)       | Single `Instant` state machine; two validation models switched by `rangeAnchor` (trip-end vs standalone instant); `'slots' \| 'minute'` precision.     |
| [use-date-select.ts](../src/react/use-date-select.ts)           | Date-only state machines: `useSingleDateSelect` (one `DayKey`) and `useDateRangeSelect` (`{from, to}` `DayKey`s), both over a `dateOnlyConfig` engine. |
| [use-media-breakpoint.ts](../src/react/use-media-breakpoint.ts) | SSR-safe `matchMedia` hooks via `useSyncExternalStore` (server snapshot = `false` → desktop-first render).                                             |

### `src/ui/` — styled components

| File                                                                 | Role                                                                                                                                                                                    |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [date-time-range-picker.tsx](../src/ui/date-time-range-picker.tsx)   | **Entry component** — trip range + times. Composes everything below.                                                                                                                    |
| [single-date-time-picker.tsx](../src/ui/single-date-time-picker.tsx) | **Entry component** — one date + time (slot column or minute selects).                                                                                                                  |
| [single-date-picker.tsx](../src/ui/single-date-picker.tsx)           | **Entry component** — one date, no time (`DayKey` value).                                                                                                                               |
| [date-only-range-picker.tsx](../src/ui/date-only-range-picker.tsx)   | **Entry component** — date range, no time (`DayRangeValue`).                                                                                                                            |
| [picker-shell.tsx](../src/ui/picker-shell.tsx)                       | Responsive container: Radix Popover (desktop) / a sequence of vaul bottom-sheets (mobile: date, then time). Owns the outside-click re-target guard and the one-scroller-per-sheet rule. |
| [range-calendar.tsx](../src/ui/range-calendar.tsx)                   | react-day-picker wrapper + `CalendarPickerAdapter` interface. All day-cell styling lives in its `DayButton` override.                                                                   |
| [time-slot-list.tsx](../src/ui/time-slot-list.tsx)                   | Scrollable slot column; disabled slots stay visible with a reason hint (tooltip on hover devices, popover on touch).                                                                    |
| [minute-time-field.tsx](../src/ui/minute-time-field.tsx)             | Exact-minute entry: native hour/minute `<select>`s + AM/PM segmented buttons.                                                                                                           |
| [trigger-field.tsx](../src/ui/trigger-field.tsx)                     | Bordered label+value button (the default trigger row).                                                                                                                                  |
| [search-bar-trigger.tsx](../src/ui/search-bar-trigger.tsx)           | Alternate trigger: two inline segments for a white search pill (`trigger='search-bar'`).                                                                                                |
| [day-reason-hint.tsx](../src/ui/day-reason-hint.tsx)                 | Dismissible callout explaining why a tapped day is unavailable.                                                                                                                         |
| [suggestion-banner.tsx](../src/ui/suggestion-banner.tsx)             | "Next available window" banner with an apply button. Exported standalone (usable outside the shell).                                                                                    |
| [icons.tsx](../src/ui/icons.tsx)                                     | Vendored inline SVG icons (calendar, clock, info, close, chevron) — no icon library dependency.                                                                                         |
| [cx.ts](../src/ui/cx.ts)                                             | Tiny class-name joiner (no clsx dependency).                                                                                                                                            |
| [class-names.ts](../src/ui/class-names.ts)                           | The styling API: `PickerClassNames`, the `PART` hook-class map, and `useStableClassNames` (identity freeze for react-day-picker).                                                       |

### `src/styles/` — stylesheet build entry

| File                                 | Role                                                                                                                                                                                         |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [index.css](../src/styles/index.css) | Build entry for `dist/styles.css`: unlayered `prefix(adp)` utilities, the layered token + reset blocks, Tailwind imports scoped with `source(none)` + `@source`.                             |
| [theme.css](../src/styles/theme.css) | The design tokens: every Tailwind theme variable points at a runtime `--bdp-*` custom property with a default. Also the `bdp-bw-*` border-width utilities and the vendored pop-in animation. |

## Data flow

### Render path (styled component)

```
consumer props { blocks, timeZone, value, config, onChange }
        │
        ▼
entry component (e.g. DateTimeRangePicker)
        │  builds EngineConfig = { timeZone, ...config }
        ▼
headless hook (e.g. useBookingPicker)
        │  engine = useMemo(createAvailabilityEngine(blocks, config), [blocks, config])
        ▼
AvailabilityEngine  ── one instance feeds ALL of:
        ├── CalendarPickerAdapter → RangeCalendar day states (dayStatus, isDayDisabled)
        ├── pickupSlots / returnSlots → TimeSlotList
        ├── validateRange / validateInstant → verdict (CTA, error text)
        ├── suggestNearestWindow → SuggestionBanner
        └── issues → onIssues (malformed-input reporting)
```

### Selection path (user interaction)

```
calendar day click ──► hook.selectDay(date)
   │  day key read from the cell's own calendar parts (dayKeyFromCalendarDate)
   │
   ├─ day cannot serve the active field ──► onBlockedAttempt(DayInfo)
   │                                        └─► DayReasonHint callout (no state change)
   │
   └─ day valid ──► pick first enabled slot of the day as the time
                    ├─ re-clamp the OTHER endpoint if now invalid (never clear)
                    └─► commit(next) ──► onChange(value, { complete, verdict })

slot click ──► hook.setPickupTime / setReturnTime / setTime ──► commit(next)
```

`commit` always computes a fresh verdict via the engine and hands it to the
consumer alongside the value — the consumer never needs to re-derive
validity.

## Values and units

| Context                        | Type / unit                                                        |
| ------------------------------ | ------------------------------------------------------------------ |
| Inside the package             | `Instant` = epoch **milliseconds** UTC                             |
| Date-only values               | `DayKey` = `'yyyy-MM-dd'` string in the display zone               |
| Block inputs (`RawBlockInput`) | epoch ms, half-open `[startMs, endMs)`                             |
| Consumer API boundaries        | consumer's business — convert once in the consumer's adapter layer |

No frontend timezone conversion happens anywhere in the package: instants
pass through untouched, and `timeZone` shapes only day boundaries and labels
(see [design-decisions.md](./design-decisions.md#timezone-policy)).

## Runtime dependencies

From [package.json](../package.json):

| Dependency                | Used by / for                                                          |
| ------------------------- | ---------------------------------------------------------------------- |
| `@date-fns/tz` (TZDate)   | `core/zoned-day.ts` only — wall-clock → instant construction in a zone |
| `react-day-picker` v9     | `ui/range-calendar.tsx` — calendar grid, run with its `timeZone` prop  |
| `@radix-ui/react-popover` | desktop shell + touch slot-reason hints                                |
| `@radix-ui/react-tooltip` | hover slot-reason hints                                                |
| `vaul`                    | mobile bottom-sheet drawer (owns scroll locking)                       |

Peer: `react` / `react-dom` `>=18 <20`. The package is ESM-only and ships
`'use client'` per file (see [build-tooling-and-ci.md](./build-tooling-and-ci.md)).
