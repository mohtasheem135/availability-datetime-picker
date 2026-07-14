/**
 * Optional value serialization for the styled components (and consumer
 * adapters). The engine always computes over UTC epoch milliseconds
 * (`Instant`); these codecs translate at the component boundary so a
 * consumer whose app speaks epoch seconds, ISO strings, or day-key strings
 * can pass `value` and receive `onChange` in that format directly.
 *
 * Date+time formats are lossless for on-grid instants ('epoch-seconds'
 * truncates sub-second precision only — selectable instants are whole
 * minutes). Day formats encode at the day's start in the given zone.
 */
import { DayKey, Instant } from './types'
import { dayStart, instantToDayKey } from './zoned-day'

/** Wire formats for date+time values (one `Instant`). */
export type InstantValueFormat = 'epoch-ms' | 'epoch-seconds' | 'iso'

/** Wire formats for date-only values (one `DayKey`). */
export type DayValueFormat = 'day-key' | 'epoch-ms' | 'epoch-seconds' | 'iso'

/** The TS type a date+time value has in a given format. */
export type FormattedInstant<F extends InstantValueFormat> = F extends 'iso'
  ? string
  : number

/** The TS type a date-only value has in a given format. */
export type FormattedDay<F extends DayValueFormat> = F extends
  | 'epoch-ms'
  | 'epoch-seconds'
  ? number
  : string

/** `Instant` → the consumer's wire format. */
export function encodeInstant<F extends InstantValueFormat>(
  instant: Instant,
  format: F,
): FormattedInstant<F> {
  switch (format) {
    case 'epoch-seconds':
      return Math.round(instant / 1000) as FormattedInstant<F>
    case 'iso':
      return new Date(instant).toISOString() as FormattedInstant<F>
    default:
      return instant as FormattedInstant<F>
  }
}

/** The consumer's wire format → `Instant`. Throws on unparseable input. */
export function decodeInstant(
  value: number | string,
  format: InstantValueFormat,
): Instant {
  const instant =
    format === 'epoch-seconds'
      ? Number(value) * 1000
      : format === 'iso'
        ? Date.parse(String(value))
        : Number(value)
  if (!Number.isFinite(instant)) {
    throw new Error(
      `availability-datetime-picker: cannot decode ${JSON.stringify(value)} as '${format}'`,
    )
  }
  return instant
}

/**
 * `DayKey` → the consumer's wire format. Non-day-key formats encode the
 * day's START (00:00:00.000) in `timeZone` — expand to `endOfDay` yourself
 * if your API wants an inclusive upper bound.
 */
export function encodeDay<F extends DayValueFormat>(
  day: DayKey,
  format: F,
  timeZone: string,
): FormattedDay<F> {
  if (format === 'day-key') return day as FormattedDay<F>
  return encodeInstant(
    dayStart(day, timeZone),
    format as InstantValueFormat,
  ) as FormattedDay<F>
}

/** The consumer's wire format → `DayKey` (in `timeZone` for instant formats). */
export function decodeDay(
  value: number | string,
  format: DayValueFormat,
  timeZone: string,
): DayKey {
  if (format === 'day-key') return String(value)
  return instantToDayKey(
    decodeInstant(value, format as InstantValueFormat),
    timeZone,
  )
}
