/**
 * Core types for the booking date-time picker availability engine.
 *
 * All engine math operates on UTC epoch milliseconds (`Instant`). The resource's
 * IANA time zone is used only to compute day boundaries and render labels —
 * never for interval arithmetic.
 */

/** Epoch milliseconds, UTC. */
export type Instant = number

/** Calendar day key, `yyyy-MM-dd`, in the resource's time zone. */
export type DayKey = string

export type BlockKind =
  'booking' | 'host' | 'maintenance' | 'snooze' | 'external' | 'unknown'

/** Untrusted block input as mapped from an API payload. */
export interface RawBlockInput {
  id: string
  startMs: number
  endMs: number
  kind: BlockKind
  /** Human-readable reason, e.g. "Booked by another guest". */
  label?: string
}

/**
 * A validated block. Intervals are half-open `[start, end)`:
 * `end` is the first instant the resource is free again.
 */
export interface AvailabilityBlock {
  id: string
  start: Instant
  end: Instant
  kind: BlockKind
  label?: string
}

/**
 * Something the engine could not take at face value in what it was given.
 * Mostly malformed blocks, hence the name — but `config-conflict` reports a
 * self-contradictory `EngineConfig` through the same channel, since the
 * package never drops bad input silently (design-decisions.md §6).
 */
export interface BlockParseIssue {
  /** The offending block's id, or `null` for issues with no block. */
  id: string | null
  problem: 'inverted' | 'non-finite' | 'missing-field' | 'config-conflict'
  raw: unknown
}

/** Overlapping/adjacent blocks merged into one interval, sources retained. */
export interface MergedInterval {
  start: Instant
  end: Instant
  blocks: AvailabilityBlock[]
}

/**
 * Explicit selectable-instant window. Each provided side REPLACES the
 * corresponding now-derived bound (`min` overrides `now + leadTimeMinutes`,
 * `max` overrides `now + maxAdvanceDays`). This is how non-booking modes
 * express "past allowed" (`min` far in the past) or "future disabled"
 * (`max` = end of today). Bounds are inclusive instants.
 */
export interface SelectionWindow {
  min?: Instant
  max?: Instant
}

export interface EngineConfig {
  /**
   * IANA display zone (day boundaries + labels only — never conversion).
   * Optional: when omitted, the engine falls back to the runtime's own zone
   * (the browser's on the client, the host's on a server) via
   * {@link resolveTimeZone}.
   */
  timeZone?: string
  /** Injectable clock for tests; defaults to `Date.now()` at creation. */
  now?: Instant
  /** Minimum trip duration. Default 420 (7 h). */
  minRentalMinutes?: number
  /**
   * Maximum trip duration — the distance between the two endpoints, NOT a
   * calendar bound. `null` (the default) means uncapped.
   *
   * Distinct from {@link EngineConfig.maxAdvanceDays}, which caps how far
   * ahead a trip may be booked. A 30-day cap here means "a trip may not run
   * longer than 30 days", whichever month it starts in.
   */
  maxRentalMinutes?: number | null
  /** Selectable tick size. Default 30. */
  slotIntervalMinutes?: number
  /** Earliest pickup is `now + leadTimeMinutes`. Default 60. */
  leadTimeMinutes?: number
  /** Gap required between a trip and any block, both sides. Default 0. */
  turnaroundMinutes?: number
  /** Booking horizon from `now`. Default 365. */
  maxAdvanceDays?: number
  /** Explicit selectable window — see {@link SelectionWindow}. */
  window?: SelectionWindow
}

export type ResolvedEngineConfig = Required<
  Omit<EngineConfig, 'now' | 'window'>
> & {
  now: Instant
  window?: SelectionWindow
}

export type DayStatus =
  'past' | 'available' | 'partial' | 'checkout-only' | 'blocked'

export interface FreeWindow {
  start: Instant
  end: Instant
}

export interface DayInfo {
  day: DayKey
  status: DayStatus
  /** Original blocks touching this day (for reason display). */
  blocks: AvailabilityBlock[]
  /** Unblocked sub-intervals of the day, half-open. */
  freeWindows: FreeWindow[]
}

export type SlotDisabledReason =
  | 'past'
  | 'lead-time'
  | 'blocked'
  | 'min-duration'
  /** Later than `pickup + maxRentalMinutes`. */
  | 'max-duration'
  | 'beyond-clamp'
  /** Outside an explicit `EngineConfig.window` bound. */
  | 'outside-window'

export interface Slot {
  instant: Instant
  /** Wall-clock label in the resource zone, e.g. "10:30 AM". */
  label: string
  disabled: boolean
  reason?: SlotDisabledReason
}

export type ViolationCode =
  | 'OVERLAPS_BLOCKS'
  | 'TOO_SHORT'
  | 'TOO_LONG'
  | 'START_IN_PAST'
  | 'LEAD_TIME'
  | 'INVERTED'
  | 'BEYOND_MAX_ADVANCE'
  /** Outside an explicit `EngineConfig.window` bound. */
  | 'OUTSIDE_WINDOW'

export interface Violation {
  code: ViolationCode
  message: string
  /** For OVERLAPS_BLOCKS: every offending block, not just the first. */
  blocks?: AvailabilityBlock[]
}

export type Verdict = { ok: true } | { ok: false; violations: Violation[] }

export interface BookingWindow {
  pickup: Instant
  ret: Instant
}

/**
 * Product defaults applied when `EngineConfig` omits a field. The package
 * has no settings source of its own — override any of them per engine via
 * the config object.
 */
export const ENGINE_DEFAULTS = {
  /**
   * Shortest allowed trip: 420 min = 7 hours. A return earlier than
   * pickup + 7 h is rejected (`TOO_SHORT`), return slots under it are
   * disabled (`min-duration`), and a pickup slot is disabled up front if
   * no 7-hour trip fits before the next blocked period.
   */
  minRentalMinutes: 420,
  /**
   * No ceiling on trip length by default — a booking may run to the horizon.
   * Set a number of minutes to cap it: returns past `pickup + this` are
   * disabled (`max-duration`) and longer ranges fail with `TOO_LONG`.
   */
  maxRentalMinutes: null,
  /**
   * Granularity of selectable times: pickup/return land on :00 / :30
   * wall-clock ticks, and the nearest-window suggestion searches on this
   * grid.
   */
  slotIntervalMinutes: 30,
  /**
   * Advance notice: earliest pickup is `now + 60 min`, giving the host
   * time to prepare. Earlier slots are disabled with reason `lead-time`;
   * earlier ranges fail validation with `LEAD_TIME`.
   */
  leadTimeMinutes: 60,
  /**
   * Cleaning/turnaround gap required between a trip and any blocked
   * period, on both sides. 0 = back-to-back allowed: a trip may end at
   * the exact instant a block starts and begin at the exact instant one
   * ends (half-open interval semantics).
   */
  turnaroundMinutes: 0,
  /**
   * Booking horizon: trips must end within 365 days of `now`. Later
   * calendar days are disabled; later ranges fail with
   * `BEYOND_MAX_ADVANCE`.
   */
  maxAdvanceDays: 365,
} as const

/** Milliseconds per minute — the base unit for all duration math. */
export const MINUTE_MS = 60_000

/**
 * Preset for date-only selection (filters, maintenance dates): trip rules
 * zeroed so only the window and blocked periods gate selection. The engine
 * stays mandatory even without times — one availability truth.
 */
export function dateOnlyConfig(opts: {
  timeZone?: string
  now?: Instant
  window?: SelectionWindow
}): EngineConfig {
  return {
    timeZone: opts.timeZone,
    now: opts.now,
    window: opts.window,
    minRentalMinutes: 0,
    maxRentalMinutes: null,
    leadTimeMinutes: 0,
    turnaroundMinutes: 0,
  }
}

/**
 * Preset for single-instant selection (one date + time): no minimum-trip
 * lookahead; the window and blocks gate the instant.
 */
export function singleInstantConfig(opts: {
  timeZone?: string
  now?: Instant
  window?: SelectionWindow
  slotIntervalMinutes?: number
}): EngineConfig {
  return {
    timeZone: opts.timeZone,
    now: opts.now,
    window: opts.window,
    slotIntervalMinutes: opts.slotIntervalMinutes,
    minRentalMinutes: 0,
    maxRentalMinutes: null,
    leadTimeMinutes: 0,
    turnaroundMinutes: 0,
  }
}
