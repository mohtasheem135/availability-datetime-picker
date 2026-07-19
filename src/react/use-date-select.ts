'use client'

/**
 * Headless state for DATE-ONLY selection (no times). Values are `DayKey`
 * strings (`yyyy-MM-dd`) — zone-unambiguous; convert to `Date`/epoch only
 * at app boundaries (`dayKeyToLocalDate`, `dayStart`).
 */
import { useCallback, useMemo, useRef, useState } from 'react'

import { AvailabilityEngine, createAvailabilityEngine } from '../core/engine'
import {
  DayInfo,
  DayKey,
  DayStatus,
  Instant,
  RawBlockInput,
  SelectionWindow,
  dateOnlyConfig,
} from '../core/types'
import { dayKeyFromCalendarDate } from './use-booking-picker'

export type DayValue = DayKey | null

export interface DayRangeValue {
  from: DayKey | null
  to: DayKey | null
}

interface CommonOptions {
  /** IANA display zone; omit to use the runtime's own zone. */
  timeZone?: string
  blocks?: RawBlockInput[]
  window?: SelectionWindow
  now?: Instant
  onBlockedAttempt?: (info: DayInfo) => void
}

const EMPTY_BLOCKS: RawBlockInput[] = []

function useDateEngine({
  timeZone,
  blocks = EMPTY_BLOCKS,
  window,
  now,
}: CommonOptions) {
  const config = useMemo(
    () => dateOnlyConfig({ timeZone, window, now }),
    [timeZone, window, now],
  )
  return useMemo(
    () => createAvailabilityEngine(blocks, config),
    [blocks, config],
  )
}

export interface UseSingleDateSelectOptions extends CommonOptions {
  value?: DayValue
  defaultValue?: DayValue
  onChange?: (value: DayValue) => void
}

export interface UseSingleDateSelectReturn {
  engine: AvailabilityEngine
  value: DayValue
  selectDay: (date: Date) => void
  clear: () => void
  isDayDisabled: (date: Date) => boolean
  dayStatus: (date: Date) => DayStatus
  dayKeyOf: (date: Date) => DayKey
}

export function useSingleDateSelect(
  options: UseSingleDateSelectOptions,
): UseSingleDateSelectReturn {
  const engine = useDateEngine(options)
  const [internal, setInternal] = useState<DayValue>(
    options.defaultValue ?? null,
  )
  const value = options.value !== undefined ? options.value : internal

  const onChangeRef = useRef(options.onChange)
  onChangeRef.current = options.onChange
  const attemptRef = useRef(options.onBlockedAttempt)
  attemptRef.current = options.onBlockedAttempt

  const selectDay = useCallback(
    (date: Date) => {
      const day = dayKeyFromCalendarDate(date)
      if (!engine.isDaySelectable(day)) {
        attemptRef.current?.(engine.dayInfo(day))
        return
      }
      setInternal(day)
      onChangeRef.current?.(day)
    },
    [engine],
  )

  const clear = useCallback(() => {
    setInternal(null)
    onChangeRef.current?.(null)
  }, [])

  const isDayDisabled = useCallback(
    (date: Date) => !engine.isDaySelectable(dayKeyFromCalendarDate(date)),
    [engine],
  )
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
      selectDay,
      clear,
      isDayDisabled,
      dayStatus,
      dayKeyOf: dayKeyFromCalendarDate,
    }),
    [engine, value, selectDay, clear, isDayDisabled, dayStatus],
  )
}

export interface UseDateRangeSelectOptions extends CommonOptions {
  value?: DayRangeValue
  defaultValue?: DayRangeValue
  onChange?: (value: DayRangeValue, meta: { complete: boolean }) => void
}

export interface UseDateRangeSelectReturn {
  engine: AvailabilityEngine
  value: DayRangeValue
  selectDay: (date: Date) => void
  clear: () => void
  isDayDisabled: (date: Date) => boolean
  dayStatus: (date: Date) => DayStatus
  dayKeyOf: (date: Date) => DayKey
}

export function useDateRangeSelect(
  options: UseDateRangeSelectOptions,
): UseDateRangeSelectReturn {
  const engine = useDateEngine(options)
  const [internal, setInternal] = useState<DayRangeValue>(
    options.defaultValue ?? { from: null, to: null },
  )
  const value = options.value !== undefined ? options.value : internal

  const onChangeRef = useRef(options.onChange)
  onChangeRef.current = options.onChange
  const attemptRef = useRef(options.onBlockedAttempt)
  attemptRef.current = options.onBlockedAttempt

  const commit = useCallback((next: DayRangeValue) => {
    setInternal(next)
    onChangeRef.current?.(next, {
      complete: next.from !== null && next.to !== null,
    })
  }, [])

  const selectDay = useCallback(
    (date: Date) => {
      const day = dayKeyFromCalendarDate(date)
      if (!engine.isDaySelectable(day)) {
        attemptRef.current?.(engine.dayInfo(day))
        return
      }
      const { from, to } = value
      // Fresh start, restart-before-start, or complete-restarts — the same
      // anti-wipe rules as the booking range.
      if (from === null || (from !== null && to !== null) || day < from) {
        commit({ from: day, to: null })
        return
      }
      commit({ from, to: day })
    },
    [engine, value, commit],
  )

  const clear = useCallback(() => commit({ from: null, to: null }), [commit])

  const isDayDisabled = useCallback(
    (date: Date) => !engine.isDaySelectable(dayKeyFromCalendarDate(date)),
    [engine],
  )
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
      selectDay,
      clear,
      isDayDisabled,
      dayStatus,
      dayKeyOf: dayKeyFromCalendarDate,
    }),
    [engine, value, selectDay, clear, isDayDisabled, dayStatus],
  )
}
