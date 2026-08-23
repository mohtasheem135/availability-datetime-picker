/**
 * availability-datetime-picker — availability-aware date & time pickers.
 * See README.md for usage and docs/limitations.md for exclusions.
 *
 * Layers: core (pure engine) ← react (headless state) ← ui (styled).
 * The `/core` subpath exports the engine alone (server-safe, no React).
 */

// Core engine (usable standalone, e.g. for server-side validation)
export { createAvailabilityEngine } from './core/engine'
export type { AvailabilityEngine } from './core/engine'
export { parseRawBlocks } from './core/blocks'
export { dateOnlyConfig, singleInstantConfig } from './core/types'
export {
  decodeDay,
  decodeInstant,
  encodeDay,
  encodeInstant,
} from './core/value-format'
export type {
  DayValueFormat,
  FormattedDay,
  FormattedInstant,
  InstantValueFormat,
} from './core/value-format'
export {
  addDaysToKey,
  dayKeyToLocalDate,
  dayStart,
  endOfDay,
  formatDayLabel,
  formatDayTimeLabel,
  formatTimeLabel,
  formatZoneAbbreviation,
  instantToDayKey,
  localDateToDayKey,
  resolveTimeZone,
  wallTimeParts,
  wallTimeToInstant,
} from './core/zoned-day'
export type {
  AvailabilityBlock,
  BlockKind,
  BlockParseIssue,
  BookingWindow,
  DayInfo,
  DayKey,
  DayStatus,
  EngineConfig,
  Instant,
  RawBlockInput,
  SelectionWindow,
  Slot,
  SlotDisabledReason,
  Verdict,
  Violation,
  ViolationCode,
} from './core/types'

// Headless layer
export type { DefaultTime } from './react/default-time'
export { useBookingPicker } from './react/use-booking-picker'
export type {
  BookingValue,
  PickerField,
  PickerPhase,
  UseBookingPickerOptions,
  UseBookingPickerReturn,
} from './react/use-booking-picker'
export { useSinglePicker } from './react/use-single-picker'
export type {
  SinglePrecision,
  UseSinglePickerOptions,
  UseSinglePickerReturn,
} from './react/use-single-picker'
export {
  useDateRangeSelect,
  useSingleDateSelect,
} from './react/use-date-select'
export type {
  DayRangeValue,
  DayValue,
  UseDateRangeSelectOptions,
  UseDateRangeSelectReturn,
  UseSingleDateSelectOptions,
  UseSingleDateSelectReturn,
} from './react/use-date-select'

// Styling API — see docs/styling-api.md
export type { PickerClassNames } from './ui/class-names'

// Mobile presentation — see docs/ui-components.md
export type {
  MobileDatePresentation,
  MobilePresentation,
  SheetPresentation,
} from './ui/picker-shell'

// Styled components — one per selection mode (docs/usage.md has the decision table)
export { DateTimeRangePicker } from './ui/date-time-range-picker'
export type {
  DateTimeRangePickerProps,
  DateTimeRangeValueOf,
} from './ui/date-time-range-picker'
export { SingleDateTimePicker } from './ui/single-date-time-picker'
export type { SingleDateTimePickerProps } from './ui/single-date-time-picker'
export { SingleDatePicker } from './ui/single-date-picker'
export type { SingleDatePickerProps } from './ui/single-date-picker'
export { DateOnlyRangePicker } from './ui/date-only-range-picker'
export type {
  DateOnlyRangePickerProps,
  DayRangeValueOf,
} from './ui/date-only-range-picker'
export { SuggestionBanner } from './ui/suggestion-banner'
export { SLOT_REASON_LABELS } from './ui/time-slot-list'
