'use client'

import { useState } from 'react'

import {
  DateTimeRangePicker,
  type BookingValue,
  type RawBlockInput,
} from 'availability-datetime-picker'

const ZONE = 'UTC'
const HOUR = 3_600_000
const DAY = 86_400_000

/** Fixed clock so the rendered output is identical on server and client. */
const NOW = Date.UTC(2026, 8, 1, 12, 0)

const BLOCKS: RawBlockInput[] = [
  {
    id: 'trip-1',
    startMs: NOW + 5 * DAY,
    endMs: NOW + 7 * DAY,
    kind: 'booking',
    label: 'Booked by another guest',
  },
]

export function Pickers() {
  // Pre-selected so the selected-day fill and the range band are exercised the
  // moment the picker is opened — this is the styling the cascade bug hid.
  const [range, setRange] = useState<BookingValue>({
    pickup: NOW + 1 * DAY + 10 * HOUR,
    ret: NOW + 3 * DAY + 10 * HOUR,
  })

  return (
    <DateTimeRangePicker
      blocks={BLOCKS}
      timeZone={ZONE}
      value={range}
      onChange={setRange}
      config={{ now: NOW }}
      // Exercises the styling API from a real Tailwind consumer, in the
      // hostile import order. `!` is REQUIRED here and is the whole point of
      // the assertion in scripts/assert-cascade.mjs: the consumer's utilities
      // are layered and the package's are not, so an unmodified utility loses
      // no matter its specificity. If this ever starts working without `!`,
      // the package has gone back to shipping layered utilities.
      classNames={{
        daySelected: '!bg-fuchsia-600',
        footer: '!bg-slate-50',
      }}
    />
  )
}
