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
import { DefaultTime, seedInstantForDay } from './default-time'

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
  /**
   * Which time a day click preselects. Default `'current-time'` — the next
   * slot from the clock, on the chosen day. See {@link DefaultTime}.
   */
  defaultTime?: DefaultTime
  /**
   * When the edit target moves from the start to the end of the range.
   *
   * - `'date'` (default) — as soon as a start DAY is picked.
   * - `'time'` — not until a start TIME is picked, so the user finishes one
   *   endpoint before being moved to the next.
   */
  advanceOn?: 'date' | 'time'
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
  /**
   * Commit a calendar day to whichever endpoint the state machine is on.
   *
   * Returns the endpoint it set, or `null` when the click produced nothing —
   * blocked days stay clickable (anti-wipe), so a click is not a selection.
   * Callers that need to react to the *result* (advance a wizard step, show
   * the matching time list) must read this rather than re-deriving it from
   * `editing`: the machine also restarts the range from a day before the
   * current pickup, which no caller-side rule would predict.
   */
  selectDay: (date: Date) => PickerField | null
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
    defaultTime = 'current-time',
    advanceOn = 'date',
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

  // Normally value-derived. Under `advanceOn: 'time'` the seeded instant is
  // committed on the day click — it has to be, since a day alone is not a
  // value and the slot list needs an anchor — so a purely value-derived phase
  // would jump to 'pick-end' and the footer would ask for a return date while
  // the user is still choosing a start TIME. Holding it at 'pick-start' until
  // the edit target actually moves keeps the copy honest. Published as
  // `data-phase`, so this is public surface.
  const phase: PickerPhase =
    value.pickup === null
      ? 'pick-start'
      : advanceOn === 'time' && editing === 'pickup' && value.ret === null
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

  /**
   * Anti-wipe: a pickup change repairs the return rather than clearing it.
   *
   * WHICH direction it repairs in matters. Clamping to the earliest valid
   * return is right when the range became too SHORT, but flings the end date
   * backwards when the range merely became too LONG — the user moved the
   * start a day later and their end date jumps from next month to tomorrow.
   * Clamp toward the bound that actually broke.
   */
  const reclampReturn = useCallback(
    (pickup: Instant, ret: Instant | null): Instant | null => {
      if (ret === null) return null
      const verdict = engine.validateRange(pickup, ret)
      if (verdict.ok) return ret
      if (verdict.violations.some(v => v.code === 'TOO_LONG')) {
        const latest = engine.maxValidReturn(pickup)
        // A near block can pull the cap below the minimum trip; only take it
        // if it is actually valid, otherwise fall through to the floor.
        if (engine.validateRange(pickup, latest).ok) return latest
      }
      return engine.minValidReturn(pickup)
    },
    [engine],
  )

  const selectPickupDay = useCallback(
    (day: DayKey): PickerField | null => {
      const pickup = seedInstantForDay(
        engine.pickupSlots(day),
        day,
        defaultTime,
        engine.config.timeZone,
        engine.config.now,
        engine.config.slotIntervalMinutes,
      )
      if (pickup === null) {
        onBlockedAttemptRef.current?.(engine.dayInfo(day))
        return null
      }
      // Re-clamp the existing return instead of clearing it (case 8).
      const ret = reclampReturn(pickup, value.ret)
      commit({ pickup, ret })
      if (advanceOn === 'date') setEditing('return')
      return 'pickup'
    },
    [engine, value.ret, commit, defaultTime, advanceOn, reclampReturn],
  )

  const selectReturnDay = useCallback(
    (day: DayKey, pickup: Instant): PickerField | null => {
      const ret = seedInstantForDay(
        engine.returnSlots(day, pickup),
        day,
        defaultTime,
        engine.config.timeZone,
        engine.config.now,
        engine.config.slotIntervalMinutes,
      )
      if (ret === null) {
        onBlockedAttemptRef.current?.(engine.dayInfo(day))
        return null
      }
      commit({ pickup, ret })
      return 'return'
    },
    [engine, commit, defaultTime],
  )

  const selectDay = useCallback(
    (date: Date): PickerField | null => {
      const day = dayKeyFromCalendarDate(date)
      if (editing === 'pickup' || value.pickup === null) {
        return selectPickupDay(day)
      }
      // Clicking before the current pickup restarts the range from there.
      const pickupDay = instantToDayKey(value.pickup, engine.config.timeZone)
      if (day < pickupDay) {
        return selectPickupDay(day)
      }
      return selectReturnDay(day, value.pickup)
    },
    [editing, value.pickup, engine, selectPickupDay, selectReturnDay],
  )

  const setPickupTime = useCallback(
    (instant: Instant) => {
      // Auto-adjust the return if the new pickup pushes it out (case 8/17).
      const ret = reclampReturn(instant, value.ret)
      commit({ pickup: instant, ret })
      // Under `advanceOn: 'time'` this is where the edit target moves. Guarded
      // on `ret === null` because this same setter backs the desktop slot
      // column: without it, someone who deliberately went back to adjust the
      // start time of a COMPLETE range would be yanked forward again.
      if (advanceOn === 'time' && editing === 'pickup' && value.ret === null) {
        setEditing('return')
      }
    },
    [value.ret, commit, advanceOn, editing, reclampReturn],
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
