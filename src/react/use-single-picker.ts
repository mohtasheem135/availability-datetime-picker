'use client'

/**
 * Headless state for single date+time selection (one `Instant`).
 *
 * Two validation models:
 * - With `rangeAnchor` (edit-trip: the trip start is fixed), the instant is
 *   a trip END — days/slots gate via `returnSlots(day, anchor)` and the
 *   verdict is the FULL trip validity `validateRange(anchor, value)`.
 * - Without an anchor (standalone instant, e.g. actual return time), gating
 *   is window/blocks only via `pickupSlots` + `validateInstant`.
 *
 * Same anti-wipe contract as the range picker: disabled days are a no-op
 * that reports the reason; committed values are only replaced, never
 * cleared, by day/time picks.
 */
import { useCallback, useMemo, useRef, useState } from 'react'

import { createAvailabilityEngine } from '../core/engine'
import {
  DayInfo,
  DayKey,
  DayStatus,
  EngineConfig,
  Instant,
  RawBlockInput,
  Slot,
  Verdict,
} from '../core/types'
import { wallTimeParts, wallTimeToInstant } from '../core/zoned-day'
import { DefaultTime, seedInstantForDay } from './default-time'
import { dayKeyFromCalendarDate } from './use-booking-picker'

export type SinglePrecision = 'slots' | 'minute'

export interface UseSinglePickerOptions {
  blocks?: RawBlockInput[]
  config: EngineConfig
  precision?: SinglePrecision
  /**
   * Which time a day click preselects when there is no previous value to
   * re-anchor. Default `'current-time'`. See {@link DefaultTime}.
   */
  defaultTime?: DefaultTime
  /** Fixed trip start: value becomes a trip END validated against it. */
  rangeAnchor?: Instant
  value?: Instant | null
  defaultValue?: Instant | null
  onChange?: (value: Instant | null, meta: { verdict: Verdict | null }) => void
  onBlockedAttempt?: (info: DayInfo) => void
}

export interface UseSinglePickerReturn {
  engine: ReturnType<typeof createAvailabilityEngine>
  value: Instant | null
  verdict: Verdict | null
  /**
   * Commit a calendar day. Returns whether it produced a selection — blocked
   * days stay clickable (anti-wipe), so a click is not a selection, and a
   * caller advancing a wizard step must react to this rather than to the
   * click.
   */
  selectDay: (date: Date) => boolean
  setTime: (instant: Instant) => void
  clear: () => void
  isDayDisabled: (date: Date) => boolean
  dayStatus: (date: Date) => DayStatus
  dayKeyOf: (date: Date) => DayKey
  slotsFor: (day: DayKey) => Slot[]
}

const EMPTY_BLOCKS: RawBlockInput[] = []

export function useSinglePicker(
  options: UseSinglePickerOptions,
): UseSinglePickerReturn {
  const {
    blocks = EMPTY_BLOCKS,
    config,
    precision = 'slots',
    defaultTime = 'current-time',
    rangeAnchor,
    value: controlledValue,
    defaultValue = null,
    onChange,
    onBlockedAttempt,
  } = options

  const engine = useMemo(
    () => createAvailabilityEngine(blocks, config),
    [blocks, config],
  )
  const timeZone = engine.config.timeZone

  const [internalValue, setInternalValue] = useState<Instant | null>(
    defaultValue,
  )
  const value = controlledValue !== undefined ? controlledValue : internalValue

  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const onBlockedAttemptRef = useRef(onBlockedAttempt)
  onBlockedAttemptRef.current = onBlockedAttempt

  const validate = useCallback(
    (instant: Instant): Verdict =>
      rangeAnchor !== undefined
        ? engine.validateRange(rangeAnchor, instant)
        : engine.validateInstant(instant),
    [engine, rangeAnchor],
  )

  const verdict = useMemo<Verdict | null>(
    () => (value !== null ? validate(value) : null),
    [validate, value],
  )

  const commit = useCallback(
    (next: Instant | null) => {
      setInternalValue(next)
      onChangeRef.current?.(next, {
        verdict: next !== null ? validate(next) : null,
      })
    },
    [validate],
  )

  const slotsFor = useCallback(
    (day: DayKey): Slot[] =>
      rangeAnchor !== undefined
        ? engine.returnSlots(day, rangeAnchor)
        : engine.pickupSlots(day),
    [engine, rangeAnchor],
  )

  const isDayDisabled = useCallback(
    (date: Date): boolean => {
      const day = dayKeyFromCalendarDate(date)
      return rangeAnchor !== undefined
        ? engine.isReturnDayDisabled(day, rangeAnchor)
        : engine.isPickupDayDisabled(day)
    },
    [engine, rangeAnchor],
  )

  const selectDay = useCallback(
    (date: Date): boolean => {
      const day = dayKeyFromCalendarDate(date)
      if (isDayDisabled(date)) {
        onBlockedAttemptRef.current?.(engine.dayInfo(day))
        return false
      }

      if (precision === 'minute' && value !== null) {
        // Keep the chosen wall-clock time, re-anchored to the new day,
        // clamped into the selectable window.
        const { hours, minutes } = wallTimeParts(value, timeZone)
        let candidate = wallTimeToInstant(day, hours, minutes, timeZone)
        if (!validate(candidate).ok) {
          const firstSlot = slotsFor(day).find(s => !s.disabled)
          candidate = firstSlot ? firstSlot.instant : candidate
        }
        commit(candidate)
        return true
      }

      const seeded = seedInstantForDay(
        slotsFor(day),
        day,
        defaultTime,
        timeZone,
        engine.config.now,
        engine.config.slotIntervalMinutes,
      )
      if (seeded === null) {
        onBlockedAttemptRef.current?.(engine.dayInfo(day))
        return false
      }
      commit(seeded)
      return true
    },
    [
      engine,
      precision,
      value,
      timeZone,
      defaultTime,
      validate,
      slotsFor,
      isDayDisabled,
      commit,
    ],
  )

  const setTime = useCallback((instant: Instant) => commit(instant), [commit])

  const clear = useCallback(() => commit(null), [commit])

  const dayStatus = useCallback(
    (date: Date): DayStatus =>
      engine.dayInfo(dayKeyFromCalendarDate(date)).status,
    [engine],
  )

  // Memoized so consumers can depend on the returned object identity.
  return useMemo(
    () => ({
      engine,
      value,
      verdict,
      selectDay,
      setTime,
      clear,
      isDayDisabled,
      dayStatus,
      dayKeyOf: dayKeyFromCalendarDate,
      slotsFor,
    }),
    [
      engine,
      value,
      verdict,
      selectDay,
      setTime,
      clear,
      isDayDisabled,
      dayStatus,
      slotsFor,
    ],
  )
}
