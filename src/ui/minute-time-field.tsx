'use client'

/**
 * Exact-minute time entry for `precision='minute'` single pickers:
 * hour/minute native selects + AM/PM segmented buttons. Native selects keep
 * the package dependency-free (no Radix Select) and behave best on mobile.
 */
import * as React from 'react'

import { DayKey, Instant } from '../core/types'
import { wallTimeParts, wallTimeToInstant } from '../core/zoned-day'
import { cx } from './cx'
import { ClockIcon } from './icons'

interface MinuteTimeFieldProps {
  /** Day the time applies to; disabled until a day is chosen. */
  day: DayKey | null
  value: Instant | null
  timeZone: string
  onChange: (instant: Instant) => void
  className?: string
}

const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
const MINUTES = Array.from({ length: 60 }, (_, i) => i)

const selectClass = cx(
  'h-9 rounded-bdp-sm border bdp-bw-hairline border-bdp-border-muted bg-bdp-card px-2 font-mono text-sm text-bdp-foreground',
  'focus:border-bdp-primary focus:outline-none disabled:cursor-not-allowed disabled:opacity-50',
)

export function MinuteTimeField({
  day,
  value,
  timeZone,
  onChange,
  className,
}: MinuteTimeFieldProps) {
  // Ids must be instance-scoped: two pickers on one page would otherwise
  // emit duplicate ids and every <label> would bind to whichever mounted
  // first.
  const fieldId = React.useId()
  const hourId = `${fieldId}-hour`
  const minuteId = `${fieldId}-minute`

  const parts = value !== null ? wallTimeParts(value, timeZone) : null
  const hours24 = parts?.hours ?? 10
  const minutes = parts?.minutes ?? 0
  const isPm = hours24 >= 12
  const hour12 = hours24 % 12 === 0 ? 12 : hours24 % 12

  const emit = (nextHour12: number, nextMinutes: number, nextPm: boolean) => {
    if (!day) return
    const h24 = (nextHour12 % 12) + (nextPm ? 12 : 0)
    onChange(wallTimeToInstant(day, h24, nextMinutes, timeZone))
  }

  const disabled = day === null

  return (
    <div className={cx('flex items-center gap-2', className)}>
      <ClockIcon size={14} className='shrink-0 text-bdp-muted-foreground' />
      <label className='sr-only' htmlFor={hourId}>
        Hour
      </label>
      <select
        id={hourId}
        className={selectClass}
        disabled={disabled}
        value={hour12}
        onChange={e => emit(Number(e.target.value), minutes, isPm)}
      >
        {HOURS_12.map(h => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
      <span className='text-sm text-bdp-muted-foreground'>:</span>
      <label className='sr-only' htmlFor={minuteId}>
        Minute
      </label>
      <select
        id={minuteId}
        className={selectClass}
        disabled={disabled}
        value={minutes}
        onChange={e => emit(hour12, Number(e.target.value), isPm)}
      >
        {MINUTES.map(m => (
          <option key={m} value={m}>
            {m.toString().padStart(2, '0')}
          </option>
        ))}
      </select>
      <div
        role='group'
        aria-label='AM or PM'
        className='flex overflow-hidden rounded-bdp-sm border bdp-bw-hairline border-bdp-border-muted'
      >
        {(['AM', 'PM'] as const).map(period => {
          const selected = period === 'PM' ? isPm : !isPm
          return (
            <button
              key={period}
              type='button'
              disabled={disabled}
              aria-pressed={selected}
              onClick={() => emit(hour12, minutes, period === 'PM')}
              className={cx(
                'px-2.5 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50',
                selected
                  ? 'bg-bdp-primary text-white'
                  : 'bg-bdp-card text-bdp-muted-foreground hover:text-bdp-foreground',
              )}
            >
              {period}
            </button>
          )
        })}
      </div>
    </div>
  )
}
