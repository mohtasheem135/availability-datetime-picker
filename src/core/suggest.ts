/**
 * Nearest-valid-window search (Turo-style): instead of a dead "unavailable"
 * error, find the bookable window closest to what the user asked for,
 * measured in Manhattan distance over slot ticks — |Δstart| + 2·|Δduration| —
 * so losing duration costs double: shifting a trip beats
 * shortening it.
 */
import { BookingWindow, Instant } from './types'

export interface SuggestContext {
  now: Instant
  horizon: Instant
  minRentalMs: number
  /** Trip-length cap in ms, or null when uncapped. */
  maxRentalMs: number | null
  tickMs: number
  earliestPickup: Instant
  /** True when a trip may start at this (grid) instant. */
  isPickupFree(pickup: Instant): boolean
  /** Latest permissible return for a trip starting at `pickup`. */
  maxCheckout(pickup: Instant): Instant
  /** Round an instant up to the wall-clock slot grid. */
  roundUpToGrid(instant: Instant): Instant
}

/** A tick of lost duration costs as much as two ticks of shifted start. */
const DURATION_WEIGHT = 2

export function suggestNearestWindow(
  ctx: SuggestContext,
  desired: BookingWindow,
): BookingWindow | null {
  // Never propose a window the caller's own rules would reject. Two ways that
  // could happen: a cap below the floor admits nothing at all, so the search
  // has no honest answer and says so; otherwise the cap bounds the desired
  // duration before the search starts, and the shrink branch below re-applies
  // it per candidate.
  if (ctx.maxRentalMs !== null && ctx.maxRentalMs < ctx.minRentalMs) return null
  const requested = Math.max(ctx.minRentalMs, desired.ret - desired.pickup)
  const desiredDuration =
    ctx.maxRentalMs === null ? requested : Math.min(requested, ctx.maxRentalMs)
  const lowerBound = ctx.roundUpToGrid(ctx.earliestPickup)
  const anchor = ctx.roundUpToGrid(Math.max(desired.pickup, ctx.earliestPickup))

  let best: BookingWindow | null = null
  let bestScore = Infinity

  const evaluate = (pickup: Instant): void => {
    if (!ctx.isPickupFree(pickup)) return
    const blockClamp = Math.min(ctx.maxCheckout(pickup), ctx.horizon)
    const clamp =
      ctx.maxRentalMs === null
        ? blockClamp
        : Math.min(blockClamp, pickup + ctx.maxRentalMs)
    let ret: Instant
    if (pickup + desiredDuration <= clamp) {
      ret = pickup + desiredDuration
    } else if (pickup + ctx.minRentalMs <= clamp) {
      ret = clamp
    } else {
      return
    }
    const score =
      Math.abs(pickup - desired.pickup) / ctx.tickMs +
      (DURATION_WEIGHT * Math.abs(ret - pickup - desiredDuration)) / ctx.tickMs
    if (score < bestScore) {
      bestScore = score
      best = { pickup, ret }
    }
  }

  // Walk outward from the anchor in both directions. Once a direction's
  // |Δstart| alone exceeds the best score it can never win — stop it.
  let forward: Instant | null = anchor
  let backward: Instant | null = anchor - ctx.tickMs

  while (forward !== null || backward !== null) {
    if (forward !== null) {
      if (
        forward > ctx.horizon ||
        Math.abs(forward - desired.pickup) / ctx.tickMs > bestScore
      ) {
        forward = null
      } else {
        evaluate(forward)
        forward += ctx.tickMs
      }
    }
    if (backward !== null) {
      if (
        backward < lowerBound ||
        Math.abs(backward - desired.pickup) / ctx.tickMs > bestScore
      ) {
        backward = null
      } else {
        evaluate(backward)
        backward -= ctx.tickMs
      }
    }
  }

  return best
}
