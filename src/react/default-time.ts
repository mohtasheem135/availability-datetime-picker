/**
 * Which time gets preselected when a day is clicked.
 *
 * Picking a day has to commit an instant — the day alone is not a value —
 * so something must choose the time. The original rule was "the day's first
 * enabled slot", which is right for *today* (the lead-time window disables
 * everything before now, so the first enabled slot IS the next possible time)
 * but degenerates on any future day, where nothing disables midnight and the
 * user gets 12:00 AM.
 *
 * `'current-time'` generalises today's behaviour to every day: take the
 * clock, round it up to the slot grid, and look for that time-of-day on the
 * chosen day.
 */
import { DayKey, Instant, Slot } from '../core/types'
import {
  roundUpToSlotGrid,
  wallTimeParts,
  wallTimeToInstant,
} from '../core/zoned-day'

/**
 * - `'current-time'` (default) — the next slot from the current clock, on the
 *   chosen day. At 10:15 with a 30-minute grid that is 10:30.
 * - `'day-start'` — the day's first selectable slot, which on a future day
 *   means midnight. The behaviour before 1.4.0.
 * - `'HH:mm'` — a fixed wall-clock time, e.g. `'09:00'`.
 *
 * In every case the result is the first *selectable* slot at or after the
 * target, so a blocked or too-early target moves forward rather than falling
 * all the way back to midnight.
 */
export type DefaultTime = 'current-time' | 'day-start' | `${number}:${number}`

const HH_MM = /^(\d{1,2}):(\d{2})$/

/**
 * Wall-clock target for `defaultTime`, as an instant on `day`, or `null` for
 * "no preference — take the first slot".
 *
 * A `'HH:mm'` outside 00:00–23:59 falls back to `'current-time'`: the type
 * already rejects non-numeric input at compile time, and a picker that
 * refused to open because of a typo'd default would be worse than one that
 * quietly uses the ordinary rule.
 */
function targetInstant(
  defaultTime: DefaultTime,
  day: DayKey,
  timeZone: string,
  now: Instant,
  slotIntervalMinutes: number,
): Instant | null {
  if (defaultTime === 'day-start') return null

  const literal = HH_MM.exec(defaultTime)
  if (literal) {
    const hours = Number(literal[1])
    const minutes = Number(literal[2])
    if (hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59) {
      return wallTimeToInstant(day, hours, minutes, timeZone)
    }
  }

  // 'current-time', and the fallback for a malformed literal.
  const next = roundUpToSlotGrid(now, timeZone, slotIntervalMinutes)
  const { hours, minutes } = wallTimeParts(next, timeZone)
  return wallTimeToInstant(day, hours, minutes, timeZone)
}

/**
 * The instant to commit for a day click: the first enabled slot at or after
 * the `defaultTime` target, else the day's first enabled slot, else `null`
 * when the day cannot serve this endpoint at all.
 *
 * `slots` is the caller's already-computed list for the endpoint being
 * selected (`pickupSlots` or `returnSlots`), so this stays one pass over data
 * the caller needed anyway and never second-guesses the engine about what is
 * selectable.
 */
export function seedInstantForDay(
  slots: Slot[],
  day: DayKey,
  defaultTime: DefaultTime,
  timeZone: string,
  now: Instant,
  slotIntervalMinutes: number,
): Instant | null {
  const firstEnabled = slots.find(s => !s.disabled)
  if (!firstEnabled) return null

  const target = targetInstant(
    defaultTime,
    day,
    timeZone,
    now,
    slotIntervalMinutes,
  )
  if (target === null) return firstEnabled.instant

  const atOrAfter = slots.find(s => !s.disabled && s.instant >= target)
  return (atOrAfter ?? firstEnabled).instant
}
