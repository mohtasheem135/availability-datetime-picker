'use client'

/**
 * Default trigger row: shows the selected value in the resource's local
 * time and opens the picker on the matching endpoint. `displayMode='date'`
 * renders a day label for the date-only modes.
 */
import * as React from 'react'

import { Instant } from '../core/types'
import {
  formatDayLabel,
  formatDayTimeLabel,
  formatZoneAbbreviation,
} from '../core/zoned-day'
import { cx } from './cx'
import { CalendarIcon } from './icons'

interface TriggerFieldProps extends React.ComponentProps<'button'> {
  label: string
  instant: Instant | null
  timeZone: string
  /** 'datetime' (default) or 'date' for date-only modes. */
  displayMode?: 'datetime' | 'date'
  /** Render the zone abbreviation next to the time (shown when the viewer
   *  is in a different zone than the resource). */
  showZone?: boolean
  active?: boolean
  invalid?: boolean
  disabled?: boolean
  /** Why the field is disabled — shown as a native tooltip. */
  disabledReason?: string
  placeholder?: string
}

export const TriggerField = React.forwardRef<
  HTMLButtonElement,
  TriggerFieldProps
>(function TriggerField(
  {
    label,
    instant,
    timeZone,
    displayMode = 'datetime',
    showZone = false,
    active,
    invalid,
    disabled,
    disabledReason,
    placeholder = 'Add date',
    className,
    ...props
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type='button'
      disabled={disabled}
      title={disabled ? disabledReason : undefined}
      className={cx(
        'flex w-full flex-col items-start gap-0.5 rounded-bdp-md border bg-bdp-card px-3 py-2 text-left transition-colors',
        disabled
          ? 'cursor-not-allowed border-bdp-border-muted opacity-50'
          : invalid
            ? 'border-bdp-destructive'
            : active
              ? 'border-bdp-primary shadow-focus-v2'
              : 'border-bdp-border-muted hover:border-bdp-border-muted-strong',
        className,
      )}
      aria-invalid={invalid || undefined}
      aria-disabled={disabled || undefined}
      {...props}
    >
      <span className='text-[11px] font-semibold uppercase tracking-wide text-bdp-muted-foreground'>
        {label}
      </span>
      {instant !== null ? (
        <span className='flex items-baseline gap-1.5 text-sm text-bdp-foreground'>
          <span className='font-medium'>
            {displayMode === 'date'
              ? formatDayLabel(instant, timeZone)
              : formatDayTimeLabel(instant, timeZone)}
          </span>
          {showZone && (
            <span
              className='text-[10px] text-bdp-muted-foreground'
              title={`Times are shown in the resource's local time zone (${timeZone})`}
            >
              {formatZoneAbbreviation(instant, timeZone)}
            </span>
          )}
        </span>
      ) : (
        <span className='flex items-center gap-1.5 text-sm text-bdp-muted-foreground'>
          <CalendarIcon size={14} />
          {placeholder}
        </span>
      )}
    </button>
  )
})
