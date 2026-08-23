/**
 * Zone-anchored day/slot helpers. A "day" is the half-open instant window
 * `[wall-clock midnight, next wall-clock midnight)` in the resource's IANA
 * zone — 23 h on spring-forward, 25 h on fall-back. Nothing here adds fixed
 * 24-hour offsets to instants.
 */
import { TZDate } from '@date-fns/tz'

import { DayKey, Instant, MINUTE_MS } from './types'

const DAY_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * The IANA zone to use when a caller omits one: the runtime's own zone.
 * `Intl` resolves the browser's zone on the client and the host's zone on a
 * server. Every public surface that accepts an optional `timeZone` funnels
 * through here, so the default lives in exactly one place. An empty or
 * whitespace-only string counts as "omitted".
 */
export function resolveTimeZone(timeZone?: string | null): string {
  if (timeZone && timeZone.trim()) return timeZone
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

const dayKeyFormatters = new Map<string, Intl.DateTimeFormat>()
const timeLabelFormatters = new Map<string, Intl.DateTimeFormat>()
const dayTimeLabelFormatters = new Map<string, Intl.DateTimeFormat>()
const minuteOfHourFormatters = new Map<string, Intl.DateTimeFormat>()

function getDayKeyFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = dayKeyFormatters.get(timeZone)
  if (!f) {
    // en-CA renders yyyy-MM-dd directly.
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    dayKeyFormatters.set(timeZone, f)
  }
  return f
}

/** Instant of wall-clock midnight of `day` in `timeZone`. */
export function dayStart(day: DayKey, timeZone: string): Instant {
  const match = DAY_KEY_RE.exec(day)
  if (!match) throw new Error(`Invalid day key: ${day}`)
  const [, y, m, d] = match
  return new TZDate(Number(y), Number(m) - 1, Number(d), timeZone).getTime()
}

/** Day key containing `instant` in `timeZone`. */
export function instantToDayKey(instant: Instant, timeZone: string): DayKey {
  return getDayKeyFormatter(timeZone).format(instant)
}

/** Calendar-level day-key arithmetic (no zone involved). */
export function addDaysToKey(day: DayKey, days: number): DayKey {
  const match = DAY_KEY_RE.exec(day)
  if (!match) throw new Error(`Invalid day key: ${day}`)
  const [, y, m, d] = match
  const utc = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d) + days))
  const yy = utc.getUTCFullYear().toString().padStart(4, '0')
  const mm = (utc.getUTCMonth() + 1).toString().padStart(2, '0')
  const dd = utc.getUTCDate().toString().padStart(2, '0')
  return `${yy}-${mm}-${dd}`
}

/** Instant of the next wall-clock midnight after `day`. */
export function nextDayStart(day: DayKey, timeZone: string): Instant {
  return dayStart(addDaysToKey(day, 1), timeZone)
}

/**
 * Last instant of `day` (next midnight − 1 ms) — the inclusive upper bound
 * to use for "future disabled" selection windows (`window.max`).
 */
export function endOfDay(day: DayKey, timeZone: string): Instant {
  return nextDayStart(day, timeZone) - 1
}

/**
 * Every selectable instant of the day: real-time steps of `intervalMinutes`
 * from midnight to (exclusive) next midnight. DST shifts are multiples of the
 * interval in practice, so every instant lands on a wall-clock :00/:30 grid;
 * a DST day simply yields fewer or more slots (46/50 for 30-min ticks).
 */
export function enumerateDaySlots(
  day: DayKey,
  timeZone: string,
  intervalMinutes: number,
): Instant[] {
  const start = dayStart(day, timeZone)
  const end = nextDayStart(day, timeZone)
  const step = intervalMinutes * MINUTE_MS
  const slots: Instant[] = []
  for (let t = start; t < end; t += step) slots.push(t)
  return slots
}

/** Wall-clock time label in the zone, e.g. "10:30 AM". */
export function formatTimeLabel(instant: Instant, timeZone: string): string {
  let f = timeLabelFormatters.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    timeLabelFormatters.set(timeZone, f)
  }
  return f.format(instant)
}

const dayLabelFormatters = new Map<string, Intl.DateTimeFormat>()

/** Date-only label in the zone, e.g. "Tue, Jan 14, 2026". */
export function formatDayLabel(instant: Instant, timeZone: string): string {
  let f = dayLabelFormatters.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
    dayLabelFormatters.set(timeZone, f)
  }
  return f.format(instant)
}

/** Date + time label in the zone, e.g. "Tue, Jan 14, 10:00 AM". */
export function formatDayTimeLabel(instant: Instant, timeZone: string): string {
  let f = dayTimeLabelFormatters.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    dayTimeLabelFormatters.set(timeZone, f)
  }
  return f.format(instant)
}

const zoneAbbrFormatters = new Map<string, Intl.DateTimeFormat>()

/** Short zone name for the instant, e.g. "PST" / "PDT" / "GMT+5". */
export function formatZoneAbbreviation(
  instant: Instant,
  timeZone: string,
): string {
  let f = zoneAbbrFormatters.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'short',
      hour: 'numeric',
    })
    zoneAbbrFormatters.set(timeZone, f)
  }
  const parts = f.formatToParts(instant)
  return parts.find(p => p.type === 'timeZoneName')?.value ?? timeZone
}

/** Instant at a wall-clock time of `day` in `timeZone` (DST-aware). */
export function wallTimeToInstant(
  day: DayKey,
  hours: number,
  minutes: number,
  timeZone: string,
): Instant {
  const match = DAY_KEY_RE.exec(day)
  if (!match) throw new Error(`Invalid day key: ${day}`)
  const [, y, m, d] = match
  return new TZDate(
    Number(y),
    Number(m) - 1,
    Number(d),
    hours,
    minutes,
    timeZone,
  ).getTime()
}

const wallTimePartsFormatters = new Map<string, Intl.DateTimeFormat>()

/** Wall-clock hour/minute of `instant` in `timeZone`. */
export function wallTimeParts(
  instant: Instant,
  timeZone: string,
): { hours: number; minutes: number } {
  let f = wallTimePartsFormatters.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      minute: 'numeric',
      hour12: false,
    })
    wallTimePartsFormatters.set(timeZone, f)
  }
  const parts = f.formatToParts(instant)
  const hours = Number(parts.find(p => p.type === 'hour')?.value ?? 0)
  const minutes = Number(parts.find(p => p.type === 'minute')?.value ?? 0)
  return { hours: hours === 24 ? 0 : hours, minutes }
}

/**
 * Day key from a Date's OWN calendar parts (local getters) — for
 * interop with form state that stores plain `Date`s.
 */
export function localDateToDayKey(date: Date): DayKey {
  const y = date.getFullYear().toString().padStart(4, '0')
  const m = (date.getMonth() + 1).toString().padStart(2, '0')
  const d = date.getDate().toString().padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** Local-midnight Date for a day key — for form-state interop. */
export function dayKeyToLocalDate(day: DayKey): Date {
  const match = DAY_KEY_RE.exec(day)
  if (!match) throw new Error(`Invalid day key: ${day}`)
  const [, y, m, d] = match
  return new Date(Number(y), Number(m) - 1, Number(d))
}

function wallMinuteOfHour(instant: Instant, timeZone: string): number {
  let f = minuteOfHourFormatters.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone, minute: 'numeric' })
    minuteOfHourFormatters.set(timeZone, f)
  }
  return Number(f.format(instant))
}

/**
 * Round an arbitrary instant DOWN to the wall-clock slot grid in the zone.
 * Grid instants pass through unchanged.
 *
 * The counterpart to {@link roundUpToSlotGrid}, and for the same reason it
 * reads the wall-clock minute rather than doing `instant % gridMs`: zones at
 * a :30 or :45 UTC offset are not aligned to the epoch, so modulo arithmetic
 * lands between ticks. Used for the LATEST valid instant under a cap, where
 * rounding up would step past the bound it is enforcing.
 */
export function roundDownToSlotGrid(
  instant: Instant,
  timeZone: string,
  intervalMinutes: number,
): Instant {
  const withinMinute = instant % MINUTE_MS
  const floored = instant - withinMinute
  const minute = wallMinuteOfHour(floored, timeZone)
  const remainder = minute % intervalMinutes
  return floored - remainder * MINUTE_MS
}

/**
 * Round an arbitrary instant up to the wall-clock slot grid (:00/:30 for a
 * 30-min interval) in the zone. Grid instants pass through unchanged.
 */
export function roundUpToSlotGrid(
  instant: Instant,
  timeZone: string,
  intervalMinutes: number,
): Instant {
  const withinMinute = instant % MINUTE_MS
  const floored = instant - withinMinute
  const minute = wallMinuteOfHour(floored, timeZone)
  const remainder = minute % intervalMinutes
  if (remainder === 0 && withinMinute === 0) return instant
  const bump = intervalMinutes - remainder
  return floored + bump * MINUTE_MS
}
