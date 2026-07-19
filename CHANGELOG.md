# availability-datetime-picker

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
