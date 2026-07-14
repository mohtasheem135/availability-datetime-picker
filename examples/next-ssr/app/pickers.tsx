'use client'

import { useState } from 'react'

import {
  BookingDateTimePicker,
  BookingValue,
  DateOnlyRangePicker,
  DayRangeValue,
  Instant,
  SingleDatePicker,
  SingleDateTimePicker,
} from 'availability-datetime-picker'

const ZONE = 'UTC'

export function Pickers() {
  const [range, setRange] = useState<BookingValue>({ pickup: null, ret: null })
  const [single, setSingle] = useState<Instant | null>(null)
  const [day, setDay] = useState<string | null>(null)
  const [filter, setFilter] = useState<DayRangeValue>({ from: null, to: null })

  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <BookingDateTimePicker
        blocks={[]}
        timeZone={ZONE}
        value={range}
        onChange={setRange}
      />
      <SingleDateTimePicker
        timeZone={ZONE}
        value={single}
        onChange={setSingle}
        label='Return'
      />
      <SingleDatePicker
        timeZone={ZONE}
        value={day}
        onChange={setDay}
        label='Date'
      />
      <DateOnlyRangePicker
        timeZone={ZONE}
        value={filter}
        onChange={setFilter}
      />
    </div>
  )
}
