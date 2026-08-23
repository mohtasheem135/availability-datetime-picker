'use client'

/**
 * The mobile sheet's summary bar: one row per endpoint, each showing the
 * chosen date and time as two separate controls.
 *
 * It exists because the sheet covers the trigger fields. Without it the only
 * way to reach a time was to re-pick its date, and the only way to re-target
 * an endpoint was to clear the whole selection. Splitting each row into a
 * date control and a time control makes "just change the time" one tap —
 * which is the thing the two-step flow otherwise made harder, not easier.
 *
 * Only the pickers that HAVE a time step render one. A date-only picker has
 * nothing here that its footer does not already say, and two summaries of the
 * same selection is the duplication design-principles.md §9 exists to stop.
 */
import * as React from 'react'

import { Instant } from '../core/types'
import { formatTimeLabel } from '../core/zoned-day'
import { PART, PickerClassNames } from './class-names'
import { cx } from './cx'

/** Compact date for a narrow control — "Mon, Aug 24". */
const shortDateFormatters = new Map<string, Intl.DateTimeFormat>()
function shortDate(instant: Instant, timeZone: string): string {
  let f = shortDateFormatters.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    })
    shortDateFormatters.set(timeZone, f)
  }
  return f.format(instant)
}

export interface SummaryEndpoint {
  /**
   * Uppercase caption — "Pickup", "Return". Omit on single-value pickers,
   * where there is only one row and a caption for it says nothing; the
   * controls then take the full width.
   */
  label?: string
  /** Null until this endpoint has a value. */
  instant: Instant | null
  /** Which control is being edited right now, for the active highlight. */
  active: 'date' | 'time' | null
  onEditDate: () => void
  /**
   * Omitted by the date-only pickers, which have no time to edit — the row
   * then renders the date control alone rather than a dead second button.
   */
  onEditTime?: () => void
  /**
   * Why the time cannot be chosen yet (e.g. no pickup date). Renders the
   * control disabled with this as its title.
   */
  timeUnavailableReason?: string
}

interface SheetSummaryProps {
  endpoints: SummaryEndpoint[]
  timeZone: string
  classNames?: PickerClassNames
}

function Control({
  children,
  placeholder,
  active,
  disabled,
  title,
  onClick,
  part,
  className,
}: {
  children: string | null
  placeholder: string
  active: boolean
  disabled?: boolean
  title?: string
  onClick: () => void
  part: 'date' | 'time'
  className?: string
}) {
  return (
    <button
      type='button'
      onClick={onClick}
      disabled={disabled}
      title={title}
      data-part={part}
      data-active={active || undefined}
      aria-current={active || undefined}
      className={cx(
        PART.summaryControl,
        'adp:flex adp:min-h-bdp-control adp:min-w-0 adp:flex-1 adp:items-center adp:justify-center adp:rounded-bdp-sm adp:px-2 adp:text-center adp:text-xs adp:font-semibold adp:bw-hairline',
        active
          ? 'adp:border-bdp-primary adp:bg-bdp-primary-pale adp:text-bdp-primary'
          : 'adp:border-bdp-border-muted adp:text-bdp-foreground',
        disabled &&
          'adp:cursor-not-allowed adp:text-bdp-muted-foreground/50 adp:opacity-60',
        className,
      )}
    >
      <span className='adp:truncate'>
        {children ?? (
          <span className='adp:font-medium adp:text-bdp-muted-foreground'>
            {placeholder}
          </span>
        )}
      </span>
    </button>
  )
}

export function SheetSummary({
  endpoints,
  timeZone,
  classNames,
}: SheetSummaryProps) {
  return (
    <div
      className={cx(
        PART.summary,
        'adp:flex adp:shrink-0 adp:flex-col adp:gap-1 adp:sheet-gutter adp:pb-2',
        classNames?.summary,
      )}
    >
      {endpoints.map((ep, i) => (
        <div
          key={ep.label ?? i}
          className='adp:flex adp:items-center adp:gap-2'
        >
          {ep.label !== undefined && (
            <span
              className={cx(
                PART.summaryLabel,
                // Fixed width so both rows' controls line up in a column even
                // though "Pickup" and "Return" are different lengths.
                'adp:w-14 adp:shrink-0 adp:text-[10px] adp:font-bold adp:uppercase adp:tracking-[0.6px] adp:text-bdp-muted-foreground',
                classNames?.summaryLabel,
              )}
            >
              {ep.label}
            </span>
          )}
          <Control
            part='date'
            active={ep.active === 'date'}
            onClick={ep.onEditDate}
            placeholder='Add date'
          >
            {ep.instant !== null ? shortDate(ep.instant, timeZone) : null}
          </Control>
          {ep.onEditTime && (
            <Control
              part='time'
              active={ep.active === 'time'}
              disabled={
                ep.instant === null || ep.timeUnavailableReason !== undefined
              }
              title={ep.timeUnavailableReason}
              onClick={ep.onEditTime}
              placeholder='Time'
            >
              {ep.instant !== null
                ? formatTimeLabel(ep.instant, timeZone)
                : null}
            </Control>
          )}
        </div>
      ))}
    </div>
  )
}
