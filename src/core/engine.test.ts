/**
 * Engine test matrix. "Case N" names reference the 22-scenario booking
 * availability inventory this engine was designed against (block overlap,
 * clamping, lead time, horizon, DST, half-open boundaries, defaults,
 * suggestions, …). Cases 9/10 (one source of truth, staleness) are
 * consumer-adapter behaviors; cases 14/15 (reason display, click feedback)
 * are UI behaviors — the engine-side data they rely on (DayInfo
 * blocks/labels) is covered here.
 *
 * Run with TZ overrides to prove zone independence:
 *   TZ=UTC npx vitest run && TZ=Pacific/Kiritimati npx vitest run
 */
import { TZDate } from '@date-fns/tz'
import { describe, expect, it } from 'vitest'

import { createAvailabilityEngine } from './engine'
import { RawBlockInput, dateOnlyConfig, singleInstantConfig } from './types'
import {
  endOfDay,
  enumerateDaySlots,
  resolveTimeZone,
  roundUpToSlotGrid,
} from './zoned-day'

const LA = 'America/Los_Angeles'

/** Wall-clock instant in the vehicle zone (LA unless stated). */
function la(
  y: number,
  m: number,
  d: number,
  h = 0,
  min = 0,
  zone: string = LA,
): number {
  return new TZDate(y, m - 1, d, h, min, zone).getTime()
}

// Fixed clock: Mon 2026-01-05 10:00 AM in LA.
const NOW = la(2026, 1, 5, 10, 0)

function block(
  id: string,
  start: number,
  end: number,
  label = 'Unavailable',
): RawBlockInput {
  return { id, startMs: start, endMs: end, kind: 'host', label }
}

function engineWith(
  blocks: RawBlockInput[],
  overrides: Partial<Parameters<typeof createAvailabilityEngine>[1]> = {},
) {
  return createAvailabilityEngine(blocks, {
    timeZone: LA,
    now: NOW,
    ...overrides,
  })
}

const enabled = (slots: { label: string; disabled: boolean }[]) =>
  slots.filter(s => !s.disabled).map(s => s.label)

describe('case 1 — full-day block classification is distinct from past', () => {
  // Host blocks Jan 10–12 (block ends at midnight into Jan 13).
  const eng = engineWith([block('b1', la(2026, 1, 10), la(2026, 1, 13))])

  it('marks the blocked days as blocked, not past', () => {
    expect(eng.dayInfo('2026-01-10').status).toBe('checkout-only')
    expect(eng.dayInfo('2026-01-11').status).toBe('blocked')
    expect(eng.dayInfo('2026-01-12').status).toBe('blocked')
    expect(eng.dayInfo('2026-01-04').status).toBe('past')
  })

  it('frees the day the block ends at midnight', () => {
    expect(eng.dayInfo('2026-01-13').status).toBe('available')
  })

  it('exposes the source block for reason display (case 14 data)', () => {
    expect(eng.dayInfo('2026-01-11').blocks).toHaveLength(1)
    expect(eng.dayInfo('2026-01-11').blocks[0].label).toBe('Unavailable')
  })
})

describe('case 2/8 — checkout clamp makes spanning a block unselectable', () => {
  const eng = engineWith([block('b1', la(2026, 1, 10), la(2026, 1, 13))])
  const pickup = la(2026, 1, 8, 10, 0)

  it('clamps max checkout to the block start', () => {
    expect(eng.maxCheckout(pickup)).toBe(la(2026, 1, 10))
  })

  it('disables every return day beyond the clamp', () => {
    expect(eng.isReturnDayDisabled('2026-01-11', pickup)).toBe(true)
    expect(eng.isReturnDayDisabled('2026-01-15', pickup)).toBe(true)
  })

  it('keeps valid return days enabled', () => {
    expect(eng.isReturnDayDisabled('2026-01-09', pickup)).toBe(false)
  })

  it('allows return exactly at the block boundary (midnight slot only)', () => {
    expect(eng.isReturnDayDisabled('2026-01-10', pickup)).toBe(false)
    expect(enabled(eng.returnSlots('2026-01-10', pickup))).toEqual(['12:00 AM'])
  })
})

describe('case 3 — pickup on the day a block releases', () => {
  const eng = engineWith([block('b1', la(2026, 1, 10), la(2026, 1, 12, 10, 0))])

  it('classifies the release day as partial', () => {
    expect(eng.dayInfo('2026-01-12').status).toBe('partial')
  })

  it('disables pickup slots before the release instant, enables after', () => {
    const slots = eng.pickupSlots('2026-01-12')
    const nineAm = slots.find(s => s.label === '9:00 AM')
    const tenAm = slots.find(s => s.label === '10:00 AM')
    expect(nineAm?.reason).toBe('blocked')
    expect(tenAm?.disabled).toBe(false)
  })
})

describe('case 4 — block starting mid-day keeps the free morning', () => {
  const eng = engineWith([block('b1', la(2026, 1, 12, 18, 0), la(2026, 1, 15))])

  it('classifies the day as partial, not blocked', () => {
    expect(eng.dayInfo('2026-01-12').status).toBe('partial')
    expect(eng.isPickupDayDisabled('2026-01-12')).toBe(false)
  })

  it('enables morning pickups that still fit the minimum rental', () => {
    const slots = eng.pickupSlots('2026-01-12')
    // 11:00 AM + 7h = 6:00 PM — exactly reaches the block start: allowed.
    expect(slots.find(s => s.label === '11:00 AM')?.disabled).toBe(false)
    // 11:30 AM + 7h = 6:30 PM — would cross the block: dead-end prevented.
    expect(slots.find(s => s.label === '11:30 AM')?.reason).toBe('min-duration')
    // Inside the block itself.
    expect(slots.find(s => s.label === '7:00 PM')?.reason).toBe('blocked')
  })
})

describe('case 5 — block ending mid-day frees the rest of the day', () => {
  const eng = engineWith([block('b1', la(2026, 1, 13), la(2026, 1, 15, 10, 0))])

  it('disables pickups before the release, enables after', () => {
    const slots = eng.pickupSlots('2026-01-15')
    expect(slots.find(s => s.label === '9:30 AM')?.reason).toBe('blocked')
    expect(slots.find(s => s.label === '10:00 AM')?.disabled).toBe(false)
  })
})

describe('case 6 — intra-day block marks the day and both sides of the window', () => {
  const eng = engineWith([
    block('b1', la(2026, 1, 12, 9, 0), la(2026, 1, 12, 18, 0)),
  ])

  it('classifies the day as partial (previously not marked at all)', () => {
    const info = eng.dayInfo('2026-01-12')
    expect(info.status).toBe('partial')
    expect(info.freeWindows).toHaveLength(2)
  })

  it('handles the free morning: only pickups whose trip fits before the block', () => {
    const slots = eng.pickupSlots('2026-01-12')
    // 2:00 AM + 7h = 9:00 AM — exact touch, allowed.
    expect(slots.find(s => s.label === '2:00 AM')?.disabled).toBe(false)
    // 2:30 AM + 7h = 9:30 AM — crosses into the block.
    expect(slots.find(s => s.label === '2:30 AM')?.reason).toBe('min-duration')
    // Inside the block.
    expect(slots.find(s => s.label === '12:00 PM')?.reason).toBe('blocked')
    // After the block ends.
    expect(slots.find(s => s.label === '6:00 PM')?.disabled).toBe(false)
  })
})

describe('case 7 — turnaround buffer between trips', () => {
  const blocks = [block('b1', la(2026, 1, 10), la(2026, 1, 12))]

  it('allows an exact touch at the default turnaround of 0', () => {
    const eng = engineWith(blocks)
    expect(eng.validateRange(la(2026, 1, 8, 10, 0), la(2026, 1, 10)).ok).toBe(
      true,
    )
  })

  it('rejects the exact touch once a turnaround gap is configured', () => {
    const eng = engineWith(blocks, { turnaroundMinutes: 60 })
    const verdict = eng.validateRange(la(2026, 1, 8, 10, 0), la(2026, 1, 10))
    expect(verdict.ok).toBe(false)
    expect(eng.maxCheckout(la(2026, 1, 8, 10, 0))).toBe(la(2026, 1, 9, 23, 0))
  })
})

describe('case 13 — multiple blocks on one day are all considered', () => {
  const eng = engineWith([
    block('a', la(2026, 1, 12, 6, 0), la(2026, 1, 12, 9, 0), 'Trip A'),
    block('b', la(2026, 1, 12, 15, 0), la(2026, 1, 12, 18, 0), 'Trip B'),
  ])

  it('rejects a 7h trip in the 6h gap between the blocks', () => {
    const slots = eng.pickupSlots('2026-01-12')
    // 9:00 AM is free but 9:00 + 7h = 4:00 PM crosses block B.
    expect(slots.find(s => s.label === '9:00 AM')?.reason).toBe('min-duration')
    // After block B a trip fits.
    expect(slots.find(s => s.label === '6:00 PM')?.disabled).toBe(false)
  })

  it('exposes both blocks on the day for reason display', () => {
    expect(eng.dayInfo('2026-01-12').blocks.map(b => b.label)).toEqual([
      'Trip A',
      'Trip B',
    ])
  })
})

describe('case 16 — malformed blocks are surfaced, never silently dropped', () => {
  it('reports issues and still uses the valid remainder', () => {
    const eng = engineWith([
      block('good', la(2026, 1, 10), la(2026, 1, 12)),
      { id: 'nan', startMs: NaN, endMs: la(2026, 1, 20), kind: 'host' },
      {
        id: 'missing',
        startMs: la(2026, 1, 22),
        endMs: undefined as unknown as number,
        kind: 'host',
      },
      {
        id: 'inverted',
        startMs: la(2026, 1, 26),
        endMs: la(2026, 1, 24),
        kind: 'host',
      },
    ])
    expect(eng.issues.map(i => i.problem).sort()).toEqual([
      'inverted',
      'missing-field',
      'non-finite',
    ])
    // Inverted range was swapped, not dropped: Jan 24–26 is blocked.
    expect(eng.dayInfo('2026-01-25').status).toBe('blocked')
    expect(eng.dayInfo('2026-01-11').status).toBe('blocked')
  })
})

describe('case 17 — minimum-duration auto-end can never land inside a block', () => {
  const eng = engineWith([block('b1', la(2026, 1, 10, 2, 0), la(2026, 1, 11))])

  it('returns null when the minimum trip cannot fit before the block', () => {
    expect(eng.minValidReturn(la(2026, 1, 9, 20, 0))).toBeNull()
  })

  it('disables that pickup slot up front instead of wiping later', () => {
    const slots = eng.pickupSlots('2026-01-09')
    expect(slots.find(s => s.label === '8:00 PM')?.reason).toBe('min-duration')
    expect(slots.find(s => s.label === '7:00 PM')?.disabled).toBe(false)
  })
})

describe('case 18 — default range is computed against blocks', () => {
  it('lands in free space when the naive default would be blocked', () => {
    // Block covers the next three days from before now.
    const eng = engineWith([block('b1', la(2026, 1, 5), la(2026, 1, 8, 12, 0))])
    const range = eng.defaultRange()
    expect(range).not.toBeNull()
    expect(range!.pickup).toBe(la(2026, 1, 8, 12, 0))
    expect(range!.ret).toBe(la(2026, 1, 10, 12, 0))
    expect(eng.validateRange(range!.pickup, range!.ret).ok).toBe(true)
  })

  it('honors lead time when nothing is blocked', () => {
    const eng = engineWith([])
    const range = eng.defaultRange()
    // now 10:00 + 60 min lead = 11:00, already on the grid.
    expect(range!.pickup).toBe(la(2026, 1, 5, 11, 0))
    expect(range!.ret).toBe(la(2026, 1, 7, 11, 0))
  })

  it('shrinks to the available gap when the full duration does not fit', () => {
    const eng = engineWith([block('b1', la(2026, 1, 6), la(2026, 1, 20))])
    const range = eng.defaultRange()
    // 11:00 AM → midnight Jan 6 is 13h: enough for the 7h minimum.
    expect(range!.pickup).toBe(la(2026, 1, 5, 11, 0))
    expect(range!.ret).toBe(la(2026, 1, 6))
  })
})

describe('case 19 — deep-linked ranges are validated, with reasons', () => {
  const eng = engineWith([block('b1', la(2026, 1, 10), la(2026, 1, 12))])

  it('accepts a valid deep link', () => {
    expect(
      eng.validateRange(la(2026, 1, 7, 10, 0), la(2026, 1, 9, 10, 0)).ok,
    ).toBe(true)
  })

  it('flags every problem of an invalid deep link', () => {
    const verdict = eng.validateRange(la(2026, 1, 2), la(2026, 1, 2, 3, 0))
    expect(verdict.ok).toBe(false)
    if (!verdict.ok) {
      expect(verdict.violations.map(v => v.code)).toEqual([
        'START_IN_PAST',
        'TOO_SHORT',
      ])
    }
  })
})

describe('case 20 — a range spanning several blocks names all of them', () => {
  const eng = engineWith([
    block('a', la(2026, 1, 10), la(2026, 1, 11), 'Trip A'),
    block('b', la(2026, 1, 13), la(2026, 1, 14), 'Trip B'),
  ])

  it('lists every offending block in the violation', () => {
    const verdict = eng.validateRange(la(2026, 1, 9, 10, 0), la(2026, 1, 15))
    expect(verdict.ok).toBe(false)
    if (!verdict.ok) {
      const overlap = verdict.violations.find(v => v.code === 'OVERLAPS_BLOCKS')
      expect(overlap?.blocks?.map(b => b.id)).toEqual(['a', 'b'])
      expect(overlap?.message).toContain('Trip A')
      expect(overlap?.message).toContain('Trip B')
    }
  })
})

describe('case 21 — half-open boundary semantics', () => {
  const eng = engineWith([block('b1', la(2026, 1, 10), la(2026, 1, 12, 10, 0))])

  it('allows pickup exactly at the block end instant', () => {
    expect(eng.validateRange(la(2026, 1, 12, 10, 0), la(2026, 1, 14)).ok).toBe(
      true,
    )
  })

  it('allows return exactly at the block start instant', () => {
    expect(eng.validateRange(la(2026, 1, 8, 10, 0), la(2026, 1, 10)).ok).toBe(
      true,
    )
  })

  it('rejects one minute of overlap on either side', () => {
    expect(eng.validateRange(la(2026, 1, 12, 9, 59), la(2026, 1, 14)).ok).toBe(
      false,
    )
    expect(
      eng.validateRange(la(2026, 1, 8, 10, 0), la(2026, 1, 10, 0, 1)).ok,
    ).toBe(false)
  })
})

describe('cases 11/12 — vehicle-zone anchoring and DST', () => {
  it('keys blocked days to the vehicle zone, not the runtime zone', () => {
    // Block: Jan 10 00:00–24:00 LA time = Jan 10 08:00 → Jan 11 08:00 UTC.
    // A UTC-keyed renderer would bleed this block into Jan 11; the engine
    // must confine it to the LA calendar day.
    const eng = engineWith([block('b1', la(2026, 1, 10), la(2026, 1, 11))])
    expect(eng.dayInfo('2026-01-10').status).toBe('checkout-only')
    expect(eng.dayInfo('2026-01-11').status).toBe('available')
    expect(eng.dayInfo('2026-01-09').status).toBe('available')
  })

  it('spring-forward day has 46 slots, fall-back day has 50', () => {
    expect(enumerateDaySlots('2026-03-08', LA, 30)).toHaveLength(46)
    expect(enumerateDaySlots('2026-11-01', LA, 30)).toHaveLength(50)
    expect(enumerateDaySlots('2026-01-12', LA, 30)).toHaveLength(48)
  })

  it('a block spanning the spring-forward gap stays exactly one wall-hour tight', () => {
    // 23 real hours = midnight-to-midnight across spring forward.
    const eng = engineWith([block('b1', la(2026, 3, 8), la(2026, 3, 9))], {
      now: la(2026, 3, 1, 10, 0),
    })
    expect(eng.dayInfo('2026-03-08').status).toBe('checkout-only')
    expect(eng.dayInfo('2026-03-09').status).toBe('available')
    expect(la(2026, 3, 9) - la(2026, 3, 8)).toBe(23 * 60 * 60 * 1000)
  })

  it('trip duration across DST is measured in real time, not wall time', () => {
    const eng = engineWith([], { now: la(2026, 3, 7, 8, 0) })
    // 8:00 PM Mar 7 → 3:00 AM Mar 8 is 6 wall hours but only 6 real... no:
    // spring forward skips 2:00–3:00, so it is 6 real hours = under minimum.
    const verdict = eng.validateRange(
      la(2026, 3, 7, 20, 0),
      la(2026, 3, 8, 3, 0),
    )
    expect(verdict.ok).toBe(false)
    if (!verdict.ok) {
      expect(verdict.violations.map(v => v.code)).toContain('TOO_SHORT')
    }
    // One more wall hour makes it 7 real hours: valid.
    expect(
      eng.validateRange(la(2026, 3, 7, 20, 0), la(2026, 3, 8, 4, 0)).ok,
    ).toBe(true)
  })
})

describe('lead time and past slots', () => {
  const eng = engineWith([])

  it('disables past and lead-time slots today with distinct reasons', () => {
    const slots = eng.pickupSlots('2026-01-05')
    expect(slots.find(s => s.label === '9:00 AM')?.reason).toBe('past')
    expect(slots.find(s => s.label === '10:30 AM')?.reason).toBe('lead-time')
    expect(slots.find(s => s.label === '11:00 AM')?.disabled).toBe(false)
  })

  it('disables whole past days', () => {
    expect(eng.isPickupDayDisabled('2026-01-04')).toBe(true)
    expect(eng.isPickupDayDisabled('2026-01-05')).toBe(false)
  })
})

describe('nearest-valid-window suggestion', () => {
  const eng = engineWith([block('b1', la(2026, 1, 10), la(2026, 1, 14))])

  it('moves a blocked window to the nearest free one, preserving duration', () => {
    const desired = {
      pickup: la(2026, 1, 10, 10, 0),
      ret: la(2026, 1, 12, 10, 0),
    }
    const suggestion = eng.suggestNearestWindow(desired)
    expect(suggestion).not.toBeNull()
    expect(eng.validateRange(suggestion!.pickup, suggestion!.ret).ok).toBe(true)
    // Duration deviation is weighted heavier than start shift, so the full
    // 48h trip survives: latest 48h window ending at the block start.
    expect(suggestion!.ret - suggestion!.pickup).toBe(
      desired.ret - desired.pickup,
    )
    expect(suggestion!.pickup).toBe(la(2026, 1, 8))
  })

  it('clamps to lead time when the desired window is in the past', () => {
    const desired = { pickup: la(2026, 1, 5, 9, 0), ret: la(2026, 1, 7, 9, 0) }
    const suggestion = eng.suggestNearestWindow(desired)
    expect(suggestion!.pickup).toBe(la(2026, 1, 5, 11, 0))
  })

  it('returns null when nothing fits within the horizon', () => {
    const full = engineWith([block('b1', la(2026, 1, 1), la(2028, 1, 1))], {
      maxAdvanceDays: 30,
    })
    expect(
      full.suggestNearestWindow({
        pickup: la(2026, 1, 10, 10, 0),
        ret: la(2026, 1, 12, 10, 0),
      }),
    ).toBeNull()
  })
})

describe('slot grid rounding', () => {
  it('passes grid instants through and rounds odd instants up', () => {
    expect(roundUpToSlotGrid(la(2026, 1, 5, 10, 30), LA, 30)).toBe(
      la(2026, 1, 5, 10, 30),
    )
    expect(roundUpToSlotGrid(la(2026, 1, 5, 10, 40), LA, 30)).toBe(
      la(2026, 1, 5, 11, 0),
    )
  })
})

describe('explicit selection window — past allowed', () => {
  // Late-return style: window opens at the scheduled return, in the past.
  const scheduledReturn = la(2026, 1, 3, 10, 0)
  const eng = createAvailabilityEngine(
    [],
    singleInstantConfig({
      timeZone: LA,
      now: NOW,
      window: { min: scheduledReturn },
    }),
  )

  it('makes days back to window.min selectable, earlier days past', () => {
    expect(eng.dayInfo('2026-01-03').status).toBe('available')
    expect(eng.isPickupDayDisabled('2026-01-03')).toBe(false)
    expect(eng.dayInfo('2026-01-02').status).toBe('past')
    expect(eng.isPickupDayDisabled('2026-01-02')).toBe(true)
  })

  it('enables past slots after window.min with outside-window before it', () => {
    const slots = eng.pickupSlots('2026-01-03')
    expect(slots.find(s => s.label === '9:30 AM')?.reason).toBe(
      'outside-window',
    )
    expect(slots.find(s => s.label === '10:00 AM')?.disabled).toBe(false)
  })

  it('validates instants against the window, not now', () => {
    expect(eng.validateInstant(la(2026, 1, 4, 12, 0)).ok).toBe(true) // past vs now, OK
    const early = eng.validateInstant(la(2026, 1, 3, 9, 0))
    expect(early.ok).toBe(false)
    if (!early.ok) {
      expect(early.violations[0].code).toBe('OUTSIDE_WINDOW')
    }
  })
})

describe('explicit selection window — future disabled', () => {
  // Maintenance style: any past date, nothing after today.
  const eng = createAvailabilityEngine(
    [],
    dateOnlyConfig({
      timeZone: LA,
      now: NOW,
      window: { min: la(2020, 1, 1), max: endOfDay('2026-01-05', LA) },
    }),
  )

  it('keeps today selectable and disables tomorrow', () => {
    expect(eng.isDaySelectable('2026-01-05')).toBe(true)
    expect(eng.isDaySelectable('2026-01-06')).toBe(false)
    expect(eng.isDaySelectable('2025-06-15')).toBe(true)
    expect(eng.isDaySelectable('2019-12-31')).toBe(false)
  })

  it('flags instants beyond window.max as OUTSIDE_WINDOW', () => {
    const verdict = eng.validateInstant(la(2026, 1, 6, 9, 0))
    expect(verdict.ok).toBe(false)
    if (!verdict.ok) {
      expect(verdict.violations[0].code).toBe('OUTSIDE_WINDOW')
    }
  })
})

describe('date-only config with blocks', () => {
  const eng = createAvailabilityEngine(
    [block('b1', la(2026, 1, 10), la(2026, 1, 12))],
    dateOnlyConfig({ timeZone: LA, now: NOW }),
  )

  it('gates fully blocked days but keeps partial days selectable', () => {
    expect(eng.isDaySelectable('2026-01-10')).toBe(false) // checkout-only
    expect(eng.isDaySelectable('2026-01-11')).toBe(false) // blocked
    expect(eng.isDaySelectable('2026-01-12')).toBe(true) // frees at midnight
    expect(eng.isDaySelectable('2026-01-08')).toBe(true)
  })
})

describe('single-instant semantics', () => {
  const eng = createAvailabilityEngine(
    [block('b1', la(2026, 1, 10), la(2026, 1, 12, 10, 0))],
    singleInstantConfig({ timeZone: LA, now: NOW }),
  )

  it('rejects instants strictly inside a block, allows both boundaries', () => {
    expect(eng.validateInstant(la(2026, 1, 11, 12, 0)).ok).toBe(false)
    expect(eng.validateInstant(la(2026, 1, 10)).ok).toBe(true) // == start
    expect(eng.validateInstant(la(2026, 1, 12, 10, 0)).ok).toBe(true) // == end
  })

  it('accepts non-grid minute-precision instants', () => {
    expect(eng.validateInstant(la(2026, 1, 8, 14, 17)).ok).toBe(true)
  })

  it('zeroed min-rental removes the min-duration lookahead from slots', () => {
    // Slot right before the block would be 'min-duration' under booking
    // config; with minRentalMinutes 0 it is enabled.
    const slots = eng.pickupSlots('2026-01-09')
    expect(slots.find(s => s.label === '11:30 PM')?.disabled).toBe(false)
  })
})

describe('optional timeZone falls back to the runtime zone', () => {
  const runtimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone

  it('resolveTimeZone returns the given zone, or the runtime zone when absent', () => {
    expect(resolveTimeZone(LA)).toBe(LA)
    expect(resolveTimeZone(undefined)).toBe(runtimeZone)
    expect(resolveTimeZone('')).toBe(runtimeZone)
    expect(resolveTimeZone('   ')).toBe(runtimeZone)
  })

  it('engine resolves an omitted config.timeZone to the runtime zone', () => {
    const eng = createAvailabilityEngine([], { now: NOW })
    expect(eng.config.timeZone).toBe(runtimeZone)
  })
})

describe('window defaults remain unchanged for booking config', () => {
  it('keeps past/lead-time reasons and horizon violations without explicit window', () => {
    const eng = engineWith([])
    const slots = eng.pickupSlots('2026-01-05')
    expect(slots.find(s => s.label === '9:00 AM')?.reason).toBe('past')
    expect(slots.find(s => s.label === '10:30 AM')?.reason).toBe('lead-time')
    const far = eng.validateRange(la(2027, 6, 1, 10, 0), la(2027, 6, 3, 10, 0))
    expect(far.ok).toBe(false)
    if (!far.ok) {
      expect(far.violations.map(v => v.code)).toContain('BEYOND_MAX_ADVANCE')
    }
  })
})

describe('maximum trip length (maxRentalMinutes)', () => {
  const DAY_MIN = 24 * 60
  // Cap of 3 days against the default 7-hour floor. Pickup Tue 10:00 AM, so
  // the last permissible return is Fri 10:00 AM.
  const capped = engineWith([], { maxRentalMinutes: 3 * DAY_MIN })
  const pickup = la(2026, 1, 6, 10, 0)

  it('disables return slots past pickup + the cap, with reason max-duration', () => {
    const lastDay = capped.returnSlots('2026-01-09', pickup)
    expect(lastDay.find(s => s.label === '10:00 AM')?.disabled).toBe(false)
    expect(lastDay.find(s => s.label === '10:30 AM')?.reason).toBe(
      'max-duration',
    )
  })

  it('disables whole return days past the cap', () => {
    // Thu is reachable, Sat is three-and-a-bit days out — every tick fails.
    expect(capped.isReturnDayDisabled('2026-01-08', pickup)).toBe(false)
    expect(capped.isReturnDayDisabled('2026-01-10', pickup)).toBe(true)
  })

  it('validateRange reports TOO_LONG, ordered after TOO_SHORT', () => {
    const v = capped.validateRange(pickup, la(2026, 1, 20, 10, 0))
    expect(v.ok).toBe(false)
    if (!v.ok) {
      expect(v.violations.map(x => x.code)).toEqual(['TOO_LONG'])
      expect(v.violations[0].message).toBe('Trips can be at most 3 days long.')
    }
  })

  it('accepts a range exactly at the cap (inclusive bound)', () => {
    expect(capped.validateRange(pickup, la(2026, 1, 9, 10, 0)).ok).toBe(true)
  })

  it('maxValidReturn is the cap, floored to the slot grid', () => {
    expect(capped.maxValidReturn(pickup)).toBe(la(2026, 1, 9, 10, 0))
    // An off-grid pickup must floor DOWN, never up past the bound.
    const offGrid = la(2026, 1, 6, 10, 17)
    const latest = capped.maxValidReturn(offGrid)
    expect(latest).toBeLessThanOrEqual(offGrid + 3 * DAY_MIN * 60_000)
    expect(latest).toBe(la(2026, 1, 9, 10, 0))
  })

  it('maxValidReturn still yields to a nearer block', () => {
    const withBlock = engineWith(
      [block('b1', la(2026, 1, 7, 12, 0), la(2026, 1, 8, 12, 0))],
      { maxRentalMinutes: 30 * DAY_MIN },
    )
    // The block starts long before the 30-day cap, so it binds instead.
    expect(withBlock.maxValidReturn(pickup)).toBe(la(2026, 1, 7, 12, 0))
  })

  it('reports the tighter bound when a block and the cap both apply', () => {
    const withBlock = engineWith(
      [block('b1', la(2026, 1, 20, 12, 0), la(2026, 1, 21, 12, 0))],
      { maxRentalMinutes: 3 * DAY_MIN },
    )
    // Sat is past the 3-day cap but well before the block: max-duration wins.
    const slots = withBlock.returnSlots('2026-01-10', pickup)
    expect(slots.find(s => s.label === '10:00 AM')?.reason).toBe('max-duration')
  })

  it('defaultRange never proposes a trip longer than the cap', () => {
    // Ask for 10 days against a 2-day cap.
    const eng = engineWith([], { maxRentalMinutes: 2 * DAY_MIN })
    const range = eng.defaultRange(10 * DAY_MIN)
    expect(range).not.toBeNull()
    if (range) {
      expect(range.ret - range.pickup).toBeLessThanOrEqual(2 * DAY_MIN * 60_000)
      expect(eng.validateRange(range.pickup, range.ret).ok).toBe(true)
    }
  })

  it('suggestNearestWindow never proposes a trip longer than the cap', () => {
    const eng = engineWith([], { maxRentalMinutes: 2 * DAY_MIN })
    const suggestion = eng.suggestNearestWindow({
      pickup,
      ret: la(2026, 1, 20, 10, 0), // 14 days — far over
    })
    expect(suggestion).not.toBeNull()
    if (suggestion) {
      expect(suggestion.ret - suggestion.pickup).toBeLessThanOrEqual(
        2 * DAY_MIN * 60_000,
      )
      expect(eng.validateRange(suggestion.pickup, suggestion.ret).ok).toBe(true)
    }
  })

  it('reports a cap below the floor as a config-conflict issue', () => {
    const conflicted = engineWith([], {
      minRentalMinutes: 420,
      maxRentalMinutes: 60,
    })
    const conflict = conflicted.issues.find(
      i => i.problem === 'config-conflict',
    )
    expect(conflict).toBeDefined()
    expect(conflict?.raw).toEqual({
      minRentalMinutes: 420,
      maxRentalMinutes: 60,
    })
    // Both bounds still honoured literally — nothing is silently dropped.
    const v = conflicted.validateRange(pickup, la(2026, 1, 6, 13, 0))
    expect(v.ok).toBe(false)
    if (!v.ok) {
      expect(v.violations.map(x => x.code)).toEqual(['TOO_SHORT', 'TOO_LONG'])
    }
  })

  it('proposes nothing when the two bounds contradict each other', () => {
    const conflicted = engineWith([], {
      minRentalMinutes: 420, // 7 h floor
      maxRentalMinutes: 120, // 2 h cap — no window satisfies both
    })
    // Both proposal paths used to clamp the duration to the cap and hand back
    // a 2-hour window, which this same engine then rejected as TOO_SHORT — a
    // proposal its own validator refused. No valid window exists here, so the
    // only honest answer is none.
    expect(conflicted.defaultRange()).toBeNull()
    expect(
      conflicted.suggestNearestWindow({
        pickup,
        ret: la(2026, 1, 8, 10, 0),
      }),
    ).toBeNull()
  })

  it('still proposes a self-consistent window when the bounds agree', () => {
    // The guard above must not fire on an ordinary capped config: whatever
    // these return has to survive the validator that rejected the conflicted
    // pair. This is what keeps the null case from being a blanket opt-out.
    const range = capped.defaultRange()
    expect(range).not.toBeNull()
    if (range) {
      expect(capped.validateRange(range.pickup, range.ret).ok).toBe(true)
    }
    const near = capped.suggestNearestWindow({
      pickup,
      ret: la(2026, 1, 20, 10, 0),
    })
    expect(near).not.toBeNull()
    if (near) {
      expect(capped.validateRange(near.pickup, near.ret).ok).toBe(true)
    }
  })

  it('is a no-op when left uncapped', () => {
    const uncapped = engineWith([])
    expect(uncapped.config.maxRentalMinutes).toBeNull()
    expect(uncapped.isReturnDayDisabled('2026-06-01', pickup)).toBe(false)
    expect(uncapped.validateRange(pickup, la(2026, 6, 1, 10, 0)).ok).toBe(true)
    expect(uncapped.maxValidReturn(pickup)).toBe(uncapped.horizon)
  })
})
