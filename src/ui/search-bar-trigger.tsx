'use client'

/**
 * Search-pill trigger variant: two inline segments (Pickup / Return) with a
 * tiny uppercase icon+label row over the value, per-segment focus ring —
 * designed to sit inside a white search bar (find-cars hero). Clicking a
 * segment opens the unified picker anchored on that endpoint.
 */
import * as React from 'react'

import { Instant } from '../core/types'
import { formatTimeLabel } from '../core/zoned-day'
import { PART, PickerClassNames } from './class-names'
import { cx } from './cx'
import { CalendarIcon, ClockIcon } from './icons'

interface SearchBarSegmentProps {
  label: string
  icon: React.ReactNode
  dateText: string | null
  timeText: string | null
  placeholder: string
  active?: boolean
  dimmed?: boolean
  onClick: () => void
  /** Which endpoint this segment edits — published as `data-field`. */
  field: string
  classNames?: PickerClassNames
}

function SearchBarSegment({
  label,
  icon,
  dateText,
  timeText,
  placeholder,
  active,
  dimmed,
  onClick,
  field,
  classNames,
}: SearchBarSegmentProps) {
  return (
    <button
      type='button'
      onClick={onClick}
      data-field={field}
      data-active={active || undefined}
      className={cx(
        PART.trigger,
        'adp:min-w-0 adp:flex-1 adp:rounded-bdp-md adp:px-4 adp:py-2.5 adp:text-left adp:transition-colors',
        'adp:focus-visible:outline-none adp:focus-visible:ring-[3px] adp:focus-visible:ring-bdp-ring/50',
        active ? 'adp:bg-bdp-primary-pale' : 'adp:hover:bg-bdp-accent',
        dimmed && 'adp:opacity-60',
        classNames?.trigger,
      )}
    >
      <span
        className={cx(
          PART.triggerLabel,
          'adp:mb-0.5 adp:flex adp:items-center adp:gap-1.5 adp:text-[10px] adp:font-bold adp:uppercase adp:tracking-[0.8px] adp:text-bdp-muted-foreground',
          classNames?.triggerLabel,
        )}
      >
        {icon}
        {label}
      </span>
      {dateText ? (
        <span
          className={cx(
            PART.triggerValue,
            'adp:flex adp:items-baseline adp:gap-2 adp:text-sm adp:text-bdp-foreground',
            classNames?.triggerValue,
          )}
        >
          <span className='adp:truncate adp:font-medium'>{dateText}</span>
          {timeText && (
            <span className='adp:shrink-0 adp:font-mono adp:text-xs adp:text-bdp-muted-foreground'>
              {timeText}
            </span>
          )}
        </span>
      ) : (
        <span
          className={cx(
            PART.triggerValue,
            'adp:text-sm adp:text-bdp-muted-foreground',
            classNames?.triggerValue,
          )}
        >
          {placeholder}
        </span>
      )}
    </button>
  )
}

interface SearchBarTriggerProps {
  pickup: Instant | null
  ret: Instant | null
  timeZone: string
  activeField: 'pickup' | 'return' | null
  onOpenField: (field: 'pickup' | 'return') => void
  labels?: { pickup?: string; return?: string }
  className?: string
  classNames?: PickerClassNames
}

const dateFormatters = new Map<string, Intl.DateTimeFormat>()

function shortDate(instant: Instant, timeZone: string): string {
  let f = dateFormatters.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      month: 'short',
      day: 'numeric',
    })
    dateFormatters.set(timeZone, f)
  }
  return f.format(instant)
}

export function SearchBarTrigger({
  pickup,
  ret,
  timeZone,
  activeField,
  onOpenField,
  labels,
  className,
  classNames,
}: SearchBarTriggerProps) {
  return (
    <div
      className={cx(
        'adp:flex adp:min-w-0 adp:flex-1 adp:items-stretch',
        className,
      )}
    >
      <SearchBarSegment
        label={labels?.pickup ?? 'Pickup'}
        icon={<CalendarIcon size={11} />}
        dateText={pickup !== null ? shortDate(pickup, timeZone) : null}
        timeText={pickup !== null ? formatTimeLabel(pickup, timeZone) : null}
        placeholder='Add date'
        active={activeField === 'pickup'}
        onClick={() => onOpenField('pickup')}
        field='pickup'
        classNames={classNames}
      />
      <div className='adp:my-2 adp:w-px adp:shrink-0 adp:bg-bdp-border-muted' />
      <SearchBarSegment
        label={labels?.return ?? 'Return'}
        icon={<ClockIcon size={11} />}
        dateText={ret !== null ? shortDate(ret, timeZone) : null}
        timeText={ret !== null ? formatTimeLabel(ret, timeZone) : null}
        placeholder='Add date'
        active={activeField === 'return'}
        dimmed={pickup === null}
        onClick={() => onOpenField('return')}
        field='return'
        classNames={classNames}
      />
    </div>
  )
}
