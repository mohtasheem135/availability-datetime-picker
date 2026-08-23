# UI layer — the styled components

`src/ui/` skins the headless hooks. Four **entry components** (one per
selection mode) share one responsive shell, one calendar, one slot list, and
the same design tokens. Class strings are Tailwind v4 utilities, written with
the `adp:` prefix and compiled at package build time into `dist/styles.css` —
consumers do **not** need Tailwind (see
[styling-and-theming.md](./styling-and-theming.md)).

## Component composition

```
DateTimeRangePicker ─┐
SingleDateTimePicker ──┤            ┌─ RangeCalendar (react-day-picker)
SingleDatePicker ──────┼─ PickerShell ─┤─ TimeSlotList / MinuteTimeField
DateOnlyRangePicker ───┘  (popover /  │─ DayReasonHint / SuggestionBanner
                           drawer)    └─ footer (phase text · Clear · Done)
        triggers: TriggerField ×N  or  SearchBarTrigger
```

## `PickerShell` — the responsive container

[picker-shell.tsx](../src/ui/picker-shell.tsx). Renders the trigger inline,
and the content in a **Radix Popover** (desktop/tablet) or a **vaul
bottom-sheet drawer** (below the mobile breakpoint, default 768 px). The
drawer owns scroll locking — no hand-rolled locks.

Two load-bearing details:

1. **Outside-click re-target guard.** The trigger fields live in the popover
   _anchor_, which Radix considers "outside" the content. Clicking
   Pickup/Return while the picker is open should re-target the edited
   endpoint, not close-and-reopen. `onInteractOutside` calls
   `preventDefault()` when the event target is inside the anchor — without
   it, Radix dismisses and the field's `onClick` instantly reopens, a
   visible flicker.
2. **The `bdp` scope class** sits on every package-rendered root —
   the trigger wrapper _and_ both portalled surfaces (popover content,
   drawer content). It scopes the package's minimal element reset (the
   shipped stylesheet has no preflight and must never restyle consumer
   elements). Any new portalled surface **must** carry `bdp` too (see
   `HINT_CONTENT_CLASS` in time-slot-list.tsx and the standalone
   `SuggestionBanner` for the precedent).

## `RangeCalendar` + `CalendarPickerAdapter`

[range-calendar.tsx](../src/ui/range-calendar.tsx) wraps `react-day-picker`
(v9), run **with its `timeZone` prop** so every rendered cell is the
display-zone calendar day. Month navigation is bounded by
`startMonth = min(windowMin, now)` and `endMonth = horizon`.

`CalendarPickerAdapter` is the narrow interface the calendar needs from ANY
selection hook:

```ts
{
  ;(engine, selectDay, isDayDisabled, dayStatus, startDay, endDay)
}
```

Every entry component builds one (single-value modes set `startDay` and
`endDay` to the same day), so the day-cell styling is shared untouched
across all four modes.

Styling strategy — the part most likely to regress if edited casually:

- **Blocked days are NOT react-day-picker `disabled` days.** They stay
  clickable so a tap can explain why (case 15); the hook guarantees the
  click cannot select. Muting/`cursor-not-allowed`/`aria-disabled` are
  applied visually instead. Only `past` days get `pointer-events-none`.
- **All day-state styling is applied in the `DayButton` override, as one
  flat class list per button** — never split across `classNames` entries.
  Conflicting utilities resolve by _stylesheet_ order, not class order;
  spreading state styles across wrappers caused hover-repaints-selected-day
  bugs. The `classNames.day_button` entry carries only geometry + focus
  ring.
- **Exactly one rounding treatment per state** (`rangeMiddle` → none,
  start-only → right-squared, end-only → left-squared, else `rounded-bdp-sm`)
  — two radius utilities on one element fragment the range band into pills.
- Modifiers computed from the adapter: `rangeStart/End/Middle` (day-key
  comparison), `pastDay`, `blockedDay` (blocked ∪ checkout-only),
  `partialDay` (amber dot), `unavailable` (not past but disabled for the
  active field).
- Blocked/partial cells get a native `title` tooltip from
  `describeDayBlocks(info, zone)` — block label + span per line.
- **Every day cell publishes its state as `data-*`** (`data-status`,
  `data-selected`, `data-range-start/end/middle`, `data-today`,
  `data-unavailable`) and carries the `bdp-day` hook class. This is the public
  styling surface — see [styling-api.md](./styling-api.md). The state was
  already computed here; it used to be discarded.
- **The consumer's `classNames` arrives by context, not by prop.**
  `DAY_PICKER_COMPONENTS` and `DAY_PICKER_CLASS_NAMES` must keep a stable
  identity (RDP lists both in the `useMemo` that builds its `DateLib`; a new
  object remounts every cell and drops focus). `BdpDayButton` reads the part map
  off `DayCellContext` instead, and the three container parts
  (`calendar`/`month`/`weekday`) are merged in a `useMemo` keyed on those three
  strings — so the object handed to `DayPicker` only changes when its contents
  do. Entry components additionally run the incoming prop through
  `useStableClassNames`, which makes an inline object literal safe for
  consumers.

## Entry components

### `DateTimeRangePicker`

[booking-date-time-picker.tsx](../src/ui/booking-date-time-picker.tsx) —
trip range + times over `useBookingPicker`.

Beyond the props documented in [usage.md](./usage.md), behaviour worth
knowing when reviewing:

- **Responsive tiers**: mobile (< `mobileBreakpointPx`, default 768) =
  drawer, one month, stacked sections; tablet (< `tabletBreakpointPx`,
  default 1024) = popover, one month, slots below; desktop = popover, two
  months, slot column on the right (`w-44`).
- **`openOn(field)`** powers both trigger variants: sets the edited endpoint
  (return only allowed once a pickup exists), and only fires
  `handleOpenChange(true)` when not already open — so `onOpenChange` (the
  consumer's refetch hook) is **not** re-fired on re-target.
- **Slot panel** shows the slots of the _active_ endpoint's day
  (`pickupSlots(activeDay)` or `returnSlots(activeDay, pickup)`).
- **Footer phase text**: "Select a pickup date" → "Select a return date" →
  formatted duration ("2 days, 3 hours"). Footer buttons: Clear
  (`picker.clear`) and Done (closes; committing happened on every change).
- **`onIssues`** fires from an effect whenever a new engine instance carries
  parse issues.
- **Zone hints**: the viewer's zone is resolved **after mount**
  (`useEffect` + `Intl.DateTimeFormat().resolvedOptions().timeZone`) so
  server and client render alike. With `showZoneAbbreviation='auto'`, the
  abbreviation and the footer note ("Times are in the resource's local time")
  appear only when the display zone differs from the viewer's clock.
- **Notices area**: `DayReasonHint` after a blocked attempt (cleared on any
  successful change, and on close), `SuggestionBanner` when the complete
  value is invalid and a nearest window exists.

### `SingleDateTimePicker`

[single-date-time-picker.tsx](../src/ui/single-date-time-picker.tsx) — one
date + time over `useSinglePicker`. Base config is
`singleInstantConfig({ timeZone })` merged with the consumer's `config`
override (consumer wins, `timeZone` re-asserted last). Time panel is the
slot column (`precision='slots'`, only once a day is chosen) or
`MinuteTimeField` (`precision='minute'`). The first violation message
renders as a red-pale error line inside the picker. `rangeAnchor` passes
straight through to the hook (value = trip end).

### `SingleDatePicker`

[single-date-picker.tsx](../src/ui/single-date-picker.tsx) — one `DayKey`,
no time, over `useSingleDateSelect`. Selecting a day **closes the shell**
(single-action UX). Has an `error` prop for a form-level error line under
the trigger (also flips the trigger border to destructive). Trigger shows
`formatDayLabel` via `displayMode='date'`.

### `DateOnlyRangePicker`

[date-only-range-picker.tsx](../src/ui/date-only-range-picker.tsx) —
`{ from, to }` `DayKey`s over `useDateRangeSelect`. Two date-mode trigger
fields (From/To); the active highlight follows the phase (from empty → From
active; from set, to empty → To active). Stays open on completion (filter
UX — user confirms with Done); footer echoes `from → to`.

## Support components

| Component                                            | Notes                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [TriggerField](../src/ui/trigger-field.tsx)          | Bordered button: uppercase label + value (or placeholder + calendar icon). Border encodes state: destructive when `invalid`, primary when `active`, muted otherwise; disabled = 50% opacity + native `title` tooltip with `disabledReason`. `displayMode='date'` for date-only modes; optional zone abbreviation.                         |
| [SearchBarTrigger](../src/ui/search-bar-trigger.tsx) | Two inline segments (Pickup/Return) with icon+label over short date + mono time, divider between; per-segment focus ring; return segment dimmed until a pickup exists. Designed to sit inside a white search pill (`trigger='search-bar'`).                                                                                               |
| [TimeSlotList](../src/ui/time-slot-list.tsx)         | `role='listbox'`/`option` column. Disabled slots stay visible: struck-through mono label + info hint explaining why (`REASON_LABELS` maps `SlotDisabledReason` → copy). Hint is a Radix Tooltip on hover devices, tap Popover on touch (`useCanHover`). Auto-scrolls the selected (or first enabled) slot into view when the day changes. |
| [MinuteTimeField](../src/ui/minute-time-field.tsx)   | Native hour/minute `<select>`s + AM/PM segmented buttons (native selects: no Radix Select dependency, best mobile behaviour). Disabled until a day is chosen; emits via `wallTimeToInstant(day, h24, m, zone)`.                                                                                                                           |
| [DayReasonHint](../src/ui/day-reason-hint.tsx)       | Dismissible `role='status'` callout: "Booked until Tue, Jan 14, 10:00 AM" (block label + release instant), or past/no-fit copy. Rendered above the footer after a blocked attempt.                                                                                                                                                        |
| [SuggestionBanner](../src/ui/suggestion-banner.tsx)  | "These dates aren't available. Next available: … → …" + "Use these dates" (→ `applySuggestion`). Exported from the package root — usable standalone outside a shell, hence its own `bdp` scope class.                                                                                                                                     |
| [icons.tsx](../src/ui/icons.tsx)                     | Vendored inline SVGs (Calendar, Clock, Info, Close, Chevron) — keeps the package free of icon-library deps.                                                                                                                                                                                                                               |
| [cx.ts](../src/ui/cx.ts)                             | `cx(...classes)` — filter + join; no clsx/tailwind-merge dependency.                                                                                                                                                                                                                                                                      |

## Accessibility inventory

- Triggers are real `<button>`s with `aria-invalid` / `aria-disabled`;
  disabled reasons via native `title`.
- Calendar: react-day-picker's grid semantics; unavailable days get
  `aria-disabled` while remaining tappable (explain-on-tap); focus ring via
  `focus-visible:ring`.
- Slot list: `listbox`/`option` with `aria-selected`/`aria-disabled`; reason
  hints are labelled buttons.
- Drawer: vaul + a `sr-only` `Drawer.Title`; minute field: `sr-only` labels
  for the selects, `role='group'` + `aria-pressed` for AM/PM.
- Known gaps (deliberate, listed in [limitations.md](./limitations.md)): no
  roving arrow-key navigation over slots; mobile calendar pages month by
  month.
