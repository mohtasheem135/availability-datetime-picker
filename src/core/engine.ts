/**
 * Availability engine — the single computed truth for the picker.
 *
 * Every consumer (calendar day states, time slots, CTA verdict, defaults,
 * deep-link validation, suggestions) asks this one engine, so no two surfaces
 * can ever disagree about availability. All interval math is over UTC
 * instants; the resource zone shapes only day boundaries and labels.
 */
import { mergeBlocks, parseRawBlocks } from './blocks'
import { SuggestContext, suggestNearestWindow } from './suggest'
import {
  AvailabilityBlock,
  BlockParseIssue,
  BookingWindow,
  DayInfo,
  DayKey,
  ENGINE_DEFAULTS,
  EngineConfig,
  FreeWindow,
  Instant,
  MINUTE_MS,
  MergedInterval,
  RawBlockInput,
  ResolvedEngineConfig,
  Slot,
  SlotDisabledReason,
  Verdict,
  Violation,
} from './types'
import {
  addDaysToKey,
  dayStart,
  enumerateDaySlots,
  formatDayTimeLabel,
  formatTimeLabel,
  instantToDayKey,
  nextDayStart,
  resolveTimeZone,
  roundDownToSlotGrid,
  roundUpToSlotGrid,
} from './zoned-day'

export interface AvailabilityEngine {
  readonly config: ResolvedEngineConfig
  readonly blocks: AvailabilityBlock[]
  readonly issues: BlockParseIssue[]
  /** Day key of `now` in the display zone. */
  readonly todayKey: DayKey
  /** First selectable instant (window.min, or now + lead time). */
  readonly windowMin: Instant
  /** Last selectable instant (window.max, or now + maxAdvanceDays). */
  readonly horizon: Instant

  dayInfo(day: DayKey): DayInfo
  isPickupDayDisabled(day: DayKey): boolean
  isReturnDayDisabled(day: DayKey, pickup: Instant): boolean
  maxCheckout(pickup: Instant): Instant
  pickupSlots(day: DayKey): Slot[]
  returnSlots(day: DayKey, pickup: Instant): Slot[]
  minValidReturn(pickup: Instant): Instant | null
  /**
   * Latest return allowed for `pickup`: the trip-length cap and the next
   * block, whichever binds first, floored to the slot grid.
   */
  maxValidReturn(pickup: Instant): Instant
  validateRange(pickup: Instant, ret: Instant): Verdict
  /** Validate one standalone instant against window + blocks (single modes). */
  validateInstant(instant: Instant): Verdict
  /** Date-only selection gate: day intersects the window and isn't fully blocked. */
  isDaySelectable(day: DayKey): boolean
  defaultRange(durationMinutes?: number): BookingWindow | null
  suggestNearestWindow(desired: BookingWindow): BookingWindow | null
}

export function createAvailabilityEngine(
  raw: RawBlockInput[],
  config: EngineConfig,
): AvailabilityEngine {
  const resolved: ResolvedEngineConfig = {
    timeZone: resolveTimeZone(config.timeZone),
    now: config.now ?? Date.now(),
    minRentalMinutes:
      config.minRentalMinutes ?? ENGINE_DEFAULTS.minRentalMinutes,
    maxRentalMinutes:
      config.maxRentalMinutes ?? ENGINE_DEFAULTS.maxRentalMinutes,
    slotIntervalMinutes:
      config.slotIntervalMinutes ?? ENGINE_DEFAULTS.slotIntervalMinutes,
    leadTimeMinutes: config.leadTimeMinutes ?? ENGINE_DEFAULTS.leadTimeMinutes,
    turnaroundMinutes:
      config.turnaroundMinutes ?? ENGINE_DEFAULTS.turnaroundMinutes,
    maxAdvanceDays: config.maxAdvanceDays ?? ENGINE_DEFAULTS.maxAdvanceDays,
    window: config.window,
  }

  const { timeZone, now } = resolved
  const minRentalMs = resolved.minRentalMinutes * MINUTE_MS
  // null = uncapped. Kept nullable rather than defaulted to Infinity so every
  // read site has to say out loud that the cap is optional.
  const maxRentalMs =
    resolved.maxRentalMinutes === null
      ? null
      : resolved.maxRentalMinutes * MINUTE_MS
  const tickMs = resolved.slotIntervalMinutes * MINUTE_MS
  const leadMs = resolved.leadTimeMinutes * MINUTE_MS
  const turnaroundMs = resolved.turnaroundMinutes * MINUTE_MS

  // Selectable window: each explicit side replaces its now-derived bound.
  // Explicit bounds report 'outside-window'/OUTSIDE_WINDOW; the now-derived
  // defaults keep the finer-grained past/lead-time/horizon reasons.
  const hasExplicitMin = resolved.window?.min !== undefined
  const hasExplicitMax = resolved.window?.max !== undefined
  const windowMin = resolved.window?.min ?? now + leadMs
  const windowMax =
    resolved.window?.max ?? now + resolved.maxAdvanceDays * 24 * 60 * MINUTE_MS
  const horizon = windowMax
  const earliestPickup = windowMin

  const { blocks, issues } = parseRawBlocks(raw)

  // A cap below the floor leaves no valid trip at all. Both bounds are still
  // honoured literally — quietly dropping one would hide the mistake behind a
  // calendar that merely looks wrong — but the contradiction is reported so a
  // developer can see why everything is disabled (design-decisions.md §6).
  const configConflict = maxRentalMs !== null && maxRentalMs < minRentalMs
  if (configConflict) {
    issues.push({
      id: null,
      problem: 'config-conflict',
      raw: {
        minRentalMinutes: resolved.minRentalMinutes,
        maxRentalMinutes: resolved.maxRentalMinutes,
      },
    })
  }
  const merged: MergedInterval[] = mergeBlocks(blocks)
  const todayKey = instantToDayKey(now, timeZone)
  const windowMinDay = instantToDayKey(windowMin, timeZone)
  const windowMaxDay = instantToDayKey(windowMax, timeZone)

  const dayInfoCache = new Map<DayKey, DayInfo>()
  // Same lifecycle as dayInfoCache: per-engine, so they invalidate exactly
  // when the engine rebuilds. Day gating is asked once per calendar cell per
  // React render, and the answer only depends on the engine's own inputs.
  const daySlotInstantsCache = new Map<DayKey, Instant[]>()
  const pickupDayDisabledCache = new Map<DayKey, boolean>()
  const returnDayDisabledCache = new Map<string, boolean>()

  /** Trip-fit padding: a trip must clear every block by the turnaround gap. */
  const paddedStart = (m: MergedInterval): Instant => m.start - turnaroundMs
  const paddedEnd = (m: MergedInterval): Instant => m.end + turnaroundMs

  function isPickupFree(instant: Instant): boolean {
    return merged.every(
      m => instant < paddedStart(m) || instant >= paddedEnd(m),
    )
  }

  function maxCheckout(pickup: Instant): Instant {
    for (const m of merged) {
      if (paddedStart(m) >= pickup) return Math.min(paddedStart(m), horizon)
    }
    return horizon
  }

  function minValidReturn(pickup: Instant): Instant | null {
    const target = roundUpToSlotGrid(
      pickup + minRentalMs,
      timeZone,
      resolved.slotIntervalMinutes,
    )
    const clamp = maxCheckout(pickup)
    return target <= clamp ? target : null
  }

  /**
   * Deliberately NOT folded into `maxCheckout`: that bound means "the next
   * booking is in the way" and carries the 'beyond-clamp' vocabulary, and it
   * is also read by `minValidReturn`, `defaultRange` and the suggester — one
   * cap folded in there would quietly change four behaviours.
   */
  function maxValidReturn(pickup: Instant): Instant {
    const clamp = maxCheckout(pickup)
    const capped =
      maxRentalMs === null ? clamp : Math.min(clamp, pickup + maxRentalMs)
    // Floored, never rounded up: rounding up would step past the very bound
    // being enforced.
    return roundDownToSlotGrid(capped, timeZone, resolved.slotIntervalMinutes)
  }

  function dayInfo(day: DayKey): DayInfo {
    const cached = dayInfoCache.get(day)
    if (cached) return cached

    const start = dayStart(day, timeZone)
    const end = nextDayStart(day, timeZone)

    // Geometric truth: unpadded blocks vs the day window.
    const touching = merged.filter(m => m.start < end && m.end > start)
    const sourceBlocks = touching.flatMap(m => m.blocks)

    const freeWindows: FreeWindow[] = []
    let cursor = start
    for (const m of touching) {
      if (m.start > cursor) freeWindows.push({ start: cursor, end: m.start })
      cursor = Math.max(cursor, m.end)
    }
    if (cursor < end) freeWindows.push({ start: cursor, end })

    let status: DayInfo['status']
    if (day < windowMinDay) {
      // "Past" = entirely before the selectable window (which is
      // now-anchored unless an explicit window.min moved it).
      status = 'past'
    } else if (touching.length === 0) {
      status = 'available'
    } else if (freeWindows.length > 0) {
      status = 'partial'
    } else if (touching.some(m => m.start === start)) {
      // Fully blocked, but a block begins exactly at midnight: the instant
      // itself is still a valid trip end (half-open semantics).
      status = 'checkout-only'
    } else {
      status = 'blocked'
    }

    const info: DayInfo = { day, status, blocks: sourceBlocks, freeWindows }
    dayInfoCache.set(day, info)
    return info
  }

  /** Slot ticks of a day. Deterministic per day (zone and interval are fixed
   * per engine), so it is computed once and shared by the slot and gating
   * paths. Never handed out — callers map it into fresh arrays. */
  function daySlotInstants(day: DayKey): Instant[] {
    const cached = daySlotInstantsCache.get(day)
    if (cached) return cached
    const instants = enumerateDaySlots(
      day,
      timeZone,
      resolved.slotIntervalMinutes,
    )
    daySlotInstantsCache.set(day, instants)
    return instants
  }

  // The reason predicates are split out from the Slot builders so day gating
  // can ask "is every tick disabled?" without formatting ~48 labels it then
  // throws away.
  function pickupSlotReason(instant: Instant): SlotDisabledReason | undefined {
    if (instant < windowMin) {
      return hasExplicitMin
        ? 'outside-window'
        : instant < now
          ? 'past'
          : 'lead-time'
    }
    if (instant > windowMax) return 'outside-window'
    if (!isPickupFree(instant)) return 'blocked'
    if (minValidReturn(instant) === null) return 'min-duration'
    return undefined
  }

  function returnSlotReason(
    instant: Instant,
    pickup: Instant,
    clamp: Instant,
  ): SlotDisabledReason | undefined {
    if (instant < windowMin && hasExplicitMin) return 'outside-window'
    if (instant < now && !hasExplicitMin) return 'past'
    if (instant < pickup + minRentalMs) return 'min-duration'
    // Before 'beyond-clamp' deliberately: when a return is past both the cap
    // and the next block, first-match-wins reports whichever bound is
    // tighter, which is the one the user can do something about.
    if (maxRentalMs !== null && instant > pickup + maxRentalMs) {
      return 'max-duration'
    }
    if (instant > clamp) return 'beyond-clamp'
    return undefined
  }

  function pickupSlots(day: DayKey): Slot[] {
    return daySlotInstants(day).map(instant => {
      const reason = pickupSlotReason(instant)
      return {
        instant,
        label: formatTimeLabel(instant, timeZone),
        disabled: reason !== undefined,
        reason,
      }
    })
  }

  function returnSlots(day: DayKey, pickup: Instant): Slot[] {
    const clamp = maxCheckout(pickup)
    return daySlotInstants(day).map(instant => {
      const reason = returnSlotReason(instant, pickup, clamp)
      return {
        instant,
        label: formatTimeLabel(instant, timeZone),
        disabled: reason !== undefined,
        reason,
      }
    })
  }

  function isPickupDayDisabled(day: DayKey): boolean {
    const cached = pickupDayDisabledCache.get(day)
    if (cached !== undefined) return cached

    let result: boolean
    if (day < windowMinDay || day > windowMaxDay) {
      result = true
    } else {
      const status = dayInfo(day).status
      result =
        status === 'blocked' ||
        status === 'checkout-only' ||
        daySlotInstants(day).every(i => pickupSlotReason(i) !== undefined)
    }
    pickupDayDisabledCache.set(day, result)
    return result
  }

  function isDaySelectable(day: DayKey): boolean {
    if (day < windowMinDay || day > windowMaxDay) return false
    const status = dayInfo(day).status
    return status === 'available' || status === 'partial'
  }

  function isReturnDayDisabled(day: DayKey, pickup: Instant): boolean {
    const key = `${day}|${pickup}`
    const cached = returnDayDisabledCache.get(key)
    if (cached !== undefined) return cached

    let result: boolean
    if (day < instantToDayKey(pickup, timeZone)) {
      result = true
    } else {
      const clamp = maxCheckout(pickup)
      result = daySlotInstants(day).every(
        i => returnSlotReason(i, pickup, clamp) !== undefined,
      )
    }
    returnDayDisabledCache.set(key, result)
    return result
  }

  function validateRange(pickup: Instant, ret: Instant): Verdict {
    const violations: Violation[] = []

    if (!Number.isFinite(pickup) || !Number.isFinite(ret) || ret <= pickup) {
      violations.push({
        code: 'INVERTED',
        message: 'The return time must be after the pickup time.',
      })
      return { ok: false, violations }
    }

    if (pickup < windowMin) {
      if (hasExplicitMin) {
        violations.push({
          code: 'OUTSIDE_WINDOW',
          message: `The start must be on or after ${formatDayTimeLabel(windowMin, timeZone)}.`,
        })
      } else if (pickup < now) {
        violations.push({
          code: 'START_IN_PAST',
          message: 'The pickup time is in the past.',
        })
      } else {
        violations.push({
          code: 'LEAD_TIME',
          message: `Pickup must be at least ${resolved.leadTimeMinutes} minutes from now.`,
        })
      }
    }

    if (ret - pickup < minRentalMs) {
      const hours = Math.round((resolved.minRentalMinutes / 60) * 10) / 10
      violations.push({
        code: 'TOO_SHORT',
        message: `Trips must be at least ${hours} hours long.`,
      })
    }

    if (maxRentalMs !== null && ret - pickup > maxRentalMs) {
      const days = (resolved.maxRentalMinutes as number) / (24 * 60)
      const span =
        days >= 1 && Number.isInteger(days)
          ? `${days} day${days === 1 ? '' : 's'}`
          : `${Math.round(((resolved.maxRentalMinutes as number) / 60) * 10) / 10} hours`
      violations.push({
        code: 'TOO_LONG',
        message: `Trips can be at most ${span} long.`,
      })
    }

    if (ret > windowMax) {
      violations.push(
        hasExplicitMax
          ? {
              code: 'OUTSIDE_WINDOW',
              message: `The end must be on or before ${formatDayTimeLabel(windowMax, timeZone)}.`,
            }
          : {
              code: 'BEYOND_MAX_ADVANCE',
              message: `Trips can be booked up to ${resolved.maxAdvanceDays} days ahead.`,
            },
      )
    }

    // Every offending block, not just the first (case 20).
    const offenders = blocks.filter(
      b => pickup < b.end + turnaroundMs && ret > b.start - turnaroundMs,
    )
    if (offenders.length > 0) {
      const spans = offenders
        .map(
          b =>
            `${b.label ?? 'Unavailable'} (${formatDayTimeLabel(b.start, timeZone)} – ${formatDayTimeLabel(b.end, timeZone)})`,
        )
        .join('; ')
      violations.push({
        code: 'OVERLAPS_BLOCKS',
        message: `These dates overlap unavailable periods: ${spans}.`,
        blocks: offenders,
      })
    }

    return violations.length === 0 ? { ok: true } : { ok: false, violations }
  }

  /**
   * Validity of one standalone instant (single-date/time modes without a
   * trip anchor): inside the window and not strictly inside a blocked
   * period. Boundary instants are free — half-open semantics on both sides.
   */
  function validateInstant(instant: Instant): Verdict {
    const violations: Violation[] = []

    if (!Number.isFinite(instant)) {
      violations.push({ code: 'INVERTED', message: 'Invalid date or time.' })
      return { ok: false, violations }
    }

    if (instant < windowMin) {
      violations.push(
        hasExplicitMin
          ? {
              code: 'OUTSIDE_WINDOW',
              message: `Must be on or after ${formatDayTimeLabel(windowMin, timeZone)}.`,
            }
          : instant < now
            ? { code: 'START_IN_PAST', message: 'This time is in the past.' }
            : {
                code: 'LEAD_TIME',
                message: `Must be at least ${resolved.leadTimeMinutes} minutes from now.`,
              },
      )
    }
    if (instant > windowMax) {
      violations.push(
        hasExplicitMax
          ? {
              code: 'OUTSIDE_WINDOW',
              message: `Must be on or before ${formatDayTimeLabel(windowMax, timeZone)}.`,
            }
          : {
              code: 'BEYOND_MAX_ADVANCE',
              message: `Must be within ${resolved.maxAdvanceDays} days.`,
            },
      )
    }

    const offenders = blocks.filter(
      b => instant > b.start - turnaroundMs && instant < b.end + turnaroundMs,
    )
    if (offenders.length > 0) {
      violations.push({
        code: 'OVERLAPS_BLOCKS',
        message: `This time falls in an unavailable period: ${offenders
          .map(b => b.label ?? 'Unavailable')
          .join('; ')}.`,
        blocks: offenders,
      })
    }

    return violations.length === 0 ? { ok: true } : { ok: false, violations }
  }

  /**
   * First bookable window from now: earliest free pickup, at the desired
   * duration when it fits, otherwise clamped to the next block (never below
   * the minimum rental).
   */
  function defaultRange(durationMinutes = 2880): BookingWindow | null {
    // Contradictory bounds admit no valid window at all, so there is no
    // honest default to seed. Returning one anyway would open the picker onto
    // a range the user never chose and cannot repair — worse than opening
    // onto nothing. The contradiction is already on `issues`.
    if (configConflict) return null
    // Below here the cap is known to sit at or above the floor, so clamping
    // the requested duration to it can never fall through the floor.
    const requested = Math.max(durationMinutes * MINUTE_MS, minRentalMs)
    const durationMs =
      maxRentalMs === null ? requested : Math.min(requested, maxRentalMs)
    let pickup = roundUpToSlotGrid(
      earliestPickup,
      timeZone,
      resolved.slotIntervalMinutes,
    )

    while (pickup <= horizon) {
      if (isPickupFree(pickup)) {
        const clamp = Math.min(maxCheckout(pickup), horizon)
        if (pickup + durationMs <= clamp) {
          return { pickup, ret: pickup + durationMs }
        }
        // Shrink to fit the gap — but never past the cap.
        const shrunk =
          maxRentalMs === null ? clamp : Math.min(clamp, pickup + maxRentalMs)
        if (pickup + minRentalMs <= shrunk) {
          return { pickup, ret: shrunk }
        }
      }
      pickup += tickMs
    }
    return null
  }

  const suggestContext: SuggestContext = {
    now,
    horizon,
    minRentalMs,
    maxRentalMs,
    tickMs,
    earliestPickup,
    isPickupFree,
    maxCheckout,
    roundUpToGrid: instant =>
      roundUpToSlotGrid(instant, timeZone, resolved.slotIntervalMinutes),
  }

  return {
    config: resolved,
    blocks,
    issues,
    todayKey,
    windowMin,
    horizon,
    dayInfo,
    isPickupDayDisabled,
    isReturnDayDisabled,
    maxCheckout,
    pickupSlots,
    returnSlots,
    minValidReturn,
    maxValidReturn,
    validateRange,
    validateInstant,
    isDaySelectable,
    defaultRange,
    suggestNearestWindow: desired =>
      suggestNearestWindow(suggestContext, desired),
  }
}

export { addDaysToKey, instantToDayKey }
