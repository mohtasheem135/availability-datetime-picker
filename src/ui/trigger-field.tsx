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
import { PART, PickerClassNames } from './class-names'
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
  /** Which endpoint this field edits — published as `data-field`. */
  field?: string
  classNames?: PickerClassNames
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
    field,
    classNames,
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
      data-field={field}
      data-active={active || undefined}
      data-invalid={invalid || undefined}
      data-disabled={disabled || undefined}
      className={cx(
        PART.trigger,
        'adp:flex adp:w-full adp:flex-col adp:items-start adp:gap-0.5 adp:rounded-bdp-md adp:border adp:bg-bdp-card adp:px-3 adp:py-2 adp:text-left adp:transition-colors',
        disabled
          ? 'adp:cursor-not-allowed adp:border-bdp-border-muted adp:opacity-50'
          : invalid
            ? 'adp:border-bdp-destructive'
            : active
              ? 'adp:border-bdp-primary shadow-focus-v2'
              : 'adp:border-bdp-border-muted adp:hover:border-bdp-border-muted-strong',
        className,
        classNames?.trigger,
      )}
      aria-invalid={invalid || undefined}
      aria-disabled={disabled || undefined}
      {...props}
    >
      <span
        className={cx(
          PART.triggerLabel,
          'adp:text-[11px] adp:font-semibold adp:uppercase adp:tracking-wide adp:text-bdp-muted-foreground',
          classNames?.triggerLabel,
        )}
      >
        {label}
      </span>
      {instant !== null ? (
        /* `min-w-0` + `truncate` on the date, `shrink-0` on the zone. Without
           them a narrow field shrinks the date to its min-content width and
           "Wed, Aug 26, 12:00 AM" stacks four words deep beside the zone
           abbreviation — a 98px-tall trigger on a 390px phone. One clipped
           line is the better failure. */
        <span
          className={cx(
            PART.triggerValue,
            'adp:flex adp:w-full adp:min-w-0 adp:items-baseline adp:gap-1.5 adp:text-sm adp:text-bdp-foreground',
            classNames?.triggerValue,
          )}
        >
          <span className='adp:min-w-0 adp:truncate adp:font-medium'>
            {displayMode === 'date'
              ? formatDayLabel(instant, timeZone)
              : formatDayTimeLabel(instant, timeZone)}
          </span>
          {showZone && (
            <span
              className='adp:shrink-0 adp:text-[10px] adp:text-bdp-muted-foreground'
              title={`Times are shown in the resource's local time zone (${timeZone})`}
            >
              {formatZoneAbbreviation(instant, timeZone)}
            </span>
          )}
        </span>
      ) : (
        <span
          className={cx(
            PART.triggerValue,
            'adp:flex adp:items-center adp:gap-1.5 adp:text-sm adp:text-bdp-muted-foreground',
            classNames?.triggerValue,
          )}
        >
          <CalendarIcon size={14} />
          {placeholder}
        </span>
      )}
    </button>
  )
})
