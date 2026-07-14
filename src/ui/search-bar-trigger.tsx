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
}: SearchBarSegmentProps) {
  return (
    <button
      type='button'
      onClick={onClick}
      className={cx(
        'min-w-0 flex-1 rounded-bdp-md px-4 py-2.5 text-left transition-colors',
        'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-bdp-ring/50',
        active ? 'bg-bdp-primary-pale' : 'hover:bg-bdp-accent',
        dimmed && 'opacity-60',
      )}
    >
      <span className='mb-0.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.8px] text-bdp-muted-foreground'>
        {icon}
        {label}
      </span>
      {dateText ? (
        <span className='flex items-baseline gap-2 text-sm text-bdp-foreground'>
          <span className='truncate font-medium'>{dateText}</span>
          {timeText && (
            <span className='shrink-0 font-mono text-xs text-bdp-muted-foreground'>
              {timeText}
            </span>
          )}
        </span>
      ) : (
        <span className='text-sm text-bdp-muted-foreground'>{placeholder}</span>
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
}: SearchBarTriggerProps) {
  return (
    <div className={cx('flex min-w-0 flex-1 items-stretch', className)}>
      <SearchBarSegment
        label={labels?.pickup ?? 'Pickup'}
        icon={<CalendarIcon size={11} />}
        dateText={pickup !== null ? shortDate(pickup, timeZone) : null}
        timeText={pickup !== null ? formatTimeLabel(pickup, timeZone) : null}
        placeholder='Add date'
        active={activeField === 'pickup'}
        onClick={() => onOpenField('pickup')}
      />
      <div className='my-2 w-px shrink-0 bg-bdp-border-muted' />
      <SearchBarSegment
        label={labels?.return ?? 'Return'}
        icon={<ClockIcon size={11} />}
        dateText={ret !== null ? shortDate(ret, timeZone) : null}
        timeText={ret !== null ? formatTimeLabel(ret, timeZone) : null}
        placeholder='Add date'
        active={activeField === 'return'}
        dimmed={pickup === null}
        onClick={() => onOpenField('return')}
      />
    </div>
  )
}
