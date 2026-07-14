import { useMemo, useState } from 'react'

import {
  BookingDateTimePicker,
  BookingValue,
  DateOnlyRangePicker,
  DayRangeValue,
  Instant,
  RawBlockInput,
  SingleDatePicker,
  SingleDateTimePicker,
  endOfDay,
  localDateToDayKey,
} from 'availability-datetime-picker'

const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone
const DAY = 24 * 60 * 60 * 1000

function sampleBlocks(): RawBlockInput[] {
  const base = Date.now()
  return [
    {
      id: 'trip-1',
      kind: 'booking',
      start: base + 5 * DAY,
      end: base + 8 * DAY,
      label: 'Booked',
    },
    {
      id: 'maintenance-1',
      kind: 'maintenance',
      start: base + 12 * DAY,
      end: base + 13 * DAY,
      label: 'In service',
    },
  ]
}

export function App() {
  const blocks = useMemo(sampleBlocks, [])

  const [range, setRange] = useState<BookingValue>({ pickup: null, ret: null })
  const [searchRange, setSearchRange] = useState<BookingValue>({
    pickup: null,
    ret: null,
  })
  const [single, setSingle] = useState<Instant | null>(null)
  const [minute, setMinute] = useState<Instant | null>(null)
  const [day, setDay] = useState<string | null>(null)
  const [filter, setFilter] = useState<DayRangeValue>({ from: null, to: null })
  const [themed, setThemed] = useState<BookingValue>({
    pickup: null,
    ret: null,
  })
  const [purple, setPurple] = useState(false)

  // Theming is :root-level: the picker popover/drawer portals to
  // document.body, so --bdp-* variables must be set where portals inherit
  // from (html), not on a wrapper element.
  const togglePurple = () => {
    const root = document.documentElement.style
    if (purple) {
      root.removeProperty('--bdp-primary')
      root.removeProperty('--bdp-primary-dark')
      root.removeProperty('--bdp-primary-pale')
      root.removeProperty('--bdp-radius-sm')
    } else {
      root.setProperty('--bdp-primary', '#7c3aed')
      root.setProperty('--bdp-primary-dark', '#5b21b6')
      root.setProperty('--bdp-primary-pale', '#f3e8ff')
      root.setProperty('--bdp-radius-sm', '4px')
    }
    setPurple(!purple)
  }

  const todayCeiling = useMemo(
    () => endOfDay(localDateToDayKey(new Date()), ZONE),
    [],
  )

  return (
    <>
      <h1>availability-datetime-picker — playground (no Tailwind)</h1>

      <section>
        <h2>1 · BookingDateTimePicker — range + time, blocked dates</h2>
        <BookingDateTimePicker
          blocks={blocks}
          timeZone={ZONE}
          value={range}
          onChange={setRange}
          layout='column'
        />
      </section>

      <section>
        <h2>2 · BookingDateTimePicker — trigger=&quot;search-bar&quot;</h2>
        <div
          style={{
            background: '#fff',
            borderRadius: 14,
            border: '1px solid #e8e2da',
            padding: 4,
          }}
        >
          <BookingDateTimePicker
            blocks={[]}
            timeZone={ZONE}
            value={searchRange}
            onChange={setSearchRange}
            trigger='search-bar'
          />
        </div>
      </section>

      <section>
        <h2>3 · SingleDateTimePicker — 30-min slots</h2>
        <SingleDateTimePicker
          timeZone={ZONE}
          blocks={blocks}
          value={single}
          onChange={setSingle}
          label='Return'
        />
      </section>

      <section>
        <h2>4 · SingleDateTimePicker — exact minute, past allowed</h2>
        <SingleDateTimePicker
          timeZone={ZONE}
          precision='minute'
          value={minute}
          onChange={setMinute}
          config={{ window: { min: Date.now() - 30 * DAY } }}
          label='Actual return time'
        />
      </section>

      <section>
        <h2>5 · SingleDatePicker — date only, past only</h2>
        <SingleDatePicker
          timeZone={ZONE}
          value={day}
          onChange={setDay}
          window={{ min: 0, max: todayCeiling }}
          label='Date of maintenance'
        />
      </section>

      <section>
        <h2>6 · DateOnlyRangePicker — filter range</h2>
        <DateOnlyRangePicker
          timeZone={ZONE}
          value={filter}
          onChange={setFilter}
        />
      </section>

      <section>
        <h2>7 · Runtime retheme via :root --bdp-* variables</h2>
        <button type='button' onClick={togglePurple} data-testid='retheme'>
          {purple ? 'Reset theme' : 'Switch to purple theme'}
        </button>
        <div style={{ height: 12 }} />
        <BookingDateTimePicker
          blocks={[]}
          timeZone={ZONE}
          value={themed}
          onChange={setThemed}
        />
      </section>
    </>
  )
}
