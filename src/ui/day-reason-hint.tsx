'use client'

/**
 * Transient callout explaining why a tapped day is unavailable (case 14/15).
 * Rendered inside the popover/drawer above the footer.
 */
import { DayInfo } from '../core/types'
import { formatDayTimeLabel } from '../core/zoned-day'
import { PART } from './class-names'
import { cx } from './cx'
import { CloseIcon, InfoIcon } from './icons'

interface DayReasonHintProps {
  info: DayInfo
  timeZone: string
  onDismiss: () => void
  className?: string
}

function reasonText(info: DayInfo, timeZone: string): string {
  if (info.status === 'past') return 'This date is in the past.'
  if (info.blocks.length === 0) {
    return 'No trip can start or end on this date.'
  }
  const spans = info.blocks
    .map(
      b =>
        `${b.label ?? 'Unavailable'} until ${formatDayTimeLabel(b.end, timeZone)}`,
    )
    .join(' · ')
  return spans
}

export function DayReasonHint({
  info,
  timeZone,
  onDismiss,
  className,
}: DayReasonHintProps) {
  return (
    <div
      role='status'
      // data-status lets a consumer distinguish a past-date callout from a
      // blocked-date one without inspecting the copy.
      data-status={info.status}
      className={cx(
        PART.hint,
        'adp:flex adp:items-start adp:gap-2 adp:rounded-bdp-sm adp:bg-bdp-primary-pale adp:px-3 adp:py-2 adp:text-xs adp:text-bdp-foreground',
        className,
      )}
    >
      <InfoIcon
        size={14}
        className='adp:mt-0.5 adp:shrink-0 adp:text-bdp-primary'
      />
      <span className='adp:flex-1'>{reasonText(info, timeZone)}</span>
      <button
        type='button'
        aria-label='Dismiss'
        onClick={onDismiss}
        className='adp:shrink-0 adp:rounded-bdp-xs adp:p-0.5 adp:text-bdp-muted-foreground adp:hover:text-bdp-foreground'
      >
        <CloseIcon size={12} />
      </button>
    </div>
  )
}
