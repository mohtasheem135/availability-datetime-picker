'use client'

/**
 * Headless selection state machine over the availability engine.
 *
 * The anti-wipe contract: an invalid range can never come into existence
 * through this hook. Days that would span a block are disabled before the
 * user can click them; editing one endpoint re-clamps and auto-adjusts the
 * other instead of clearing the selection; a click on a disabled day is a
 * no-op that surfaces the reason via `onBlockedAttempt`.
 */
import { useCallback, useMemo, useRef, useState } from 'react'

import { createAvailabilityEngine, instantToDayKey } from '../core/engine'
import {
  BookingWindow,
  DayInfo,
  DayKey,
  DayStatus,
  EngineConfig,
  Instant,
  RawBlockInput,
  Slot,
  Verdict,
} from '../core/types'

export interface BookingValue {
  pickup: Instant | null
  ret: Instant | null
}

export type PickerPhase = 'pick-start' | 'pick-end' | 'complete'
export type PickerField = 'pickup' | 'return'

export interface UseBookingPickerOptions {
  blocks: RawBlockInput[]
  config: EngineConfig
  /** Controlled value; omit to let the hook own the state. */
  value?: BookingValue
  defaultValue?: BookingValue
  onChange?: (
    value: BookingValue,
    meta: { complete: boolean; verdict: Verdict | null },
  ) => void
  /** Fired when the user taps a day that cannot serve the active field. */
  onBlockedAttempt?: (info: DayInfo) => void
}

export interface UseBookingPickerReturn {
  engine: ReturnType<typeof createAvailabilityEngine>
  value: BookingValue
  phase: PickerPhase
  editing: PickerField
  /** Null while the range is incomplete. */
  verdict: Verdict | null
  /** Nearest valid alternative when the current value is invalid. */
  suggestion: BookingWindow | null
  selectDay: (date: Date) => void
  setEditing: (field: PickerField) => void
  setPickupTime: (instant: Instant) => void
  setReturnTime: (instant: Instant) => void
  applySuggestion: () => void
  clear: () => void
  isDayDisabled: (date: Date) => boolean
  dayStatus: (date: Date) => DayStatus
  dayKeyOf: (date: Date) => DayKey
  slotsForActiveField: (date: Date) => Slot[]
}

/**
 * The calendar's day cells carry their displayed calendar date in their own
 * getters (TZDate when react-day-picker runs with a `timeZone`), so reading
 * the parts directly always yields the visible day — no zone conversion.
 */
export function dayKeyFromCalendarDate(date: Date): DayKey {
  const y = date.getFullYear().toString().padStart(4, '0')
  const m = (date.getMonth() + 1).toString().padStart(2, '0')
  const d = date.getDate().toString().padStart(2, '0')
  return `${y}-${m}-${d}`
}

const firstEnabledSlot = (slots: Slot[]): Instant | null =>
  slots.find(s => !s.disabled)?.instant ?? null

export function useBookingPicker(
  options: UseBookingPickerOptions,
): UseBookingPickerReturn {
  const {
    blocks,
    config,
    value: controlledValue,
    defaultValue,
    onChange,
    onBlockedAttempt,
  } = options

  const engine = useMemo(
    () => createAvailabilityEngine(blocks, config),
    [blocks, config],
  )

  const [internalValue, setInternalValue] = useState<BookingValue>(
    defaultValue ?? { pickup: null, ret: null },
  )
  const value = controlledValue ?? internalValue
  const [editing, setEditing] = useState<PickerField>(
    value.pickup === null ? 'pickup' : 'return',
  )

  // Keep the latest callbacks without re-creating handlers.
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const onBlockedAttemptRef = useRef(onBlockedAttempt)
  onBlockedAttemptRef.current = onBlockedAttempt

  const phase: PickerPhase =
    value.pickup === null
      ? 'pick-start'
      : value.ret === null
        ? 'pick-end'
        : 'complete'

  const verdict = useMemo<Verdict | null>(
    () =>
      value.pickup !== null && value.ret !== null
        ? engine.validateRange(value.pickup, value.ret)
        : null,
    [engine, value.pickup, value.ret],
  )

  const suggestion = useMemo<BookingWindow | null>(() => {
    if (value.pickup === null || value.ret === null) return null
    if (verdict === null || verdict.ok) return null
    return engine.suggestNearestWindow({
      pickup: value.pickup,
      ret: value.ret,
    })
  }, [engine, value.pickup, value.ret, verdict])

  const commit = useCallback(
    (next: BookingValue) => {
      setInternalValue(next)
      const complete = next.pickup !== null && next.ret !== null
      const nextVerdict = complete
        ? engine.validateRange(next.pickup!, next.ret!)
        : null
      onChangeRef.current?.(next, { complete, verdict: nextVerdict })
    },
    [engine],
  )

  const selectPickupDay = useCallback(
    (day: DayKey) => {
      const pickup = firstEnabledSlot(engine.pickupSlots(day))
      if (pickup === null) {
        onBlockedAttemptRef.current?.(engine.dayInfo(day))
        return
      }
      // Re-clamp the existing return instead of clearing it (case 8).
      let ret = value.ret
      if (ret !== null && !engine.validateRange(pickup, ret).ok) {
        ret = engine.minValidReturn(pickup)
      }
      commit({ pickup, ret })
      setEditing('return')
    },
    [engine, value.ret, commit],
  )

  const selectReturnDay = useCallback(
    (day: DayKey, pickup: Instant) => {
      const ret = firstEnabledSlot(engine.returnSlots(day, pickup))
      if (ret === null) {
        onBlockedAttemptRef.current?.(engine.dayInfo(day))
        return
      }
      commit({ pickup, ret })
    },
    [engine, commit],
  )

  const selectDay = useCallback(
    (date: Date) => {
      const day = dayKeyFromCalendarDate(date)
      if (editing === 'pickup' || value.pickup === null) {
        selectPickupDay(day)
        return
      }
      // Clicking before the current pickup restarts the range from there.
      const pickupDay = instantToDayKey(value.pickup, engine.config.timeZone)
      if (day < pickupDay) {
        selectPickupDay(day)
        return
      }
      selectReturnDay(day, value.pickup)
    },
    [editing, value.pickup, engine, selectPickupDay, selectReturnDay],
  )

  const setPickupTime = useCallback(
    (instant: Instant) => {
      // Auto-adjust the return if the new pickup pushes it out (case 8/17).
      let ret = value.ret
      if (ret !== null && !engine.validateRange(instant, ret).ok) {
        ret = engine.minValidReturn(instant)
      }
      commit({ pickup: instant, ret })
    },
    [engine, value.ret, commit],
  )

  const setReturnTime = useCallback(
    (instant: Instant) => {
      commit({ pickup: value.pickup, ret: instant })
    },
    [value.pickup, commit],
  )

  const applySuggestion = useCallback(() => {
    if (suggestion) {
      commit({ pickup: suggestion.pickup, ret: suggestion.ret })
      setEditing('return')
    }
  }, [suggestion, commit])

  const clear = useCallback(() => {
    commit({ pickup: null, ret: null })
    setEditing('pickup')
  }, [commit])

  const isDayDisabled = useCallback(
    (date: Date): boolean => {
      const day = dayKeyFromCalendarDate(date)
      if (editing === 'return' && value.pickup !== null) {
        return engine.isReturnDayDisabled(day, value.pickup)
      }
      return engine.isPickupDayDisabled(day)
    },
    [engine, editing, value.pickup],
  )

  const dayStatus = useCallback(
    (date: Date): DayStatus =>
      engine.dayInfo(dayKeyFromCalendarDate(date)).status,
    [engine],
  )

  const slotsForActiveField = useCallback(
    (date: Date): Slot[] => {
      const day = dayKeyFromCalendarDate(date)
      if (editing === 'return' && value.pickup !== null) {
        return engine.returnSlots(day, value.pickup)
      }
      return engine.pickupSlots(day)
    },
    [engine, editing, value.pickup],
  )

  // Memoized so the returned object is a stable value consumers can depend
  // on (dep arrays, memo'd children) — every field below is already either
  // stable or a tracked dependency.
  return useMemo(
    () => ({
      engine,
      value,
      phase,
      editing,
      verdict,
      suggestion,
      selectDay,
      setEditing,
      setPickupTime,
      setReturnTime,
      applySuggestion,
      clear,
      isDayDisabled,
      dayStatus,
      dayKeyOf: dayKeyFromCalendarDate,
      slotsForActiveField,
    }),
    [
      engine,
      value,
      phase,
      editing,
      verdict,
      suggestion,
      selectDay,
      setPickupTime,
      setReturnTime,
      applySuggestion,
      clear,
      isDayDisabled,
      dayStatus,
      slotsForActiveField,
    ],
  )
}
