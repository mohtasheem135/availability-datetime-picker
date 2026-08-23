/**
 * Server-safe entry (`availability-datetime-picker/core`): the pure
 * availability engine and zoned-day helpers, with zero React and zero
 * 'use client' files in the import graph. Use it for server-side
 * validation of ranges the client picker produced.
 */
export { createAvailabilityEngine } from './engine'
export type { AvailabilityEngine } from './engine'
export { parseRawBlocks, mergeBlocks } from './blocks'
export { dateOnlyConfig, singleInstantConfig, ENGINE_DEFAULTS } from './types'
export { suggestNearestWindow } from './suggest'
export {
  decodeDay,
  decodeInstant,
  encodeDay,
  encodeInstant,
} from './value-format'
export type {
  DayValueFormat,
  FormattedDay,
  FormattedInstant,
  InstantValueFormat,
} from './value-format'
export {
  addDaysToKey,
  dayKeyToLocalDate,
  dayStart,
  endOfDay,
  enumerateDaySlots,
  formatDayLabel,
  formatDayTimeLabel,
  formatTimeLabel,
  formatZoneAbbreviation,
  instantToDayKey,
  localDateToDayKey,
  nextDayStart,
  resolveTimeZone,
  roundDownToSlotGrid,
  roundUpToSlotGrid,
  wallTimeParts,
  wallTimeToInstant,
} from './zoned-day'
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
} from './types'
