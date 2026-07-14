'use client'

/**
 * Transient callout explaining why a tapped day is unavailable (case 14/15).
 * Rendered inside the popover/drawer above the footer.
 */
import { DayInfo } from '../core/types'
import { formatDayTimeLabel } from '../core/zoned-day'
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
      className={cx(
        'flex items-start gap-2 rounded-bdp-sm bg-bdp-primary-pale px-3 py-2 text-xs text-bdp-foreground',
        className,
      )}
    >
      <InfoIcon size={14} className='mt-0.5 shrink-0 text-bdp-primary' />
      <span className='flex-1'>{reasonText(info, timeZone)}</span>
      <button
        type='button'
        aria-label='Dismiss'
        onClick={onDismiss}
        className='shrink-0 rounded-bdp-xs p-0.5 text-bdp-muted-foreground hover:text-bdp-foreground'
      >
        <CloseIcon size={12} />
      </button>
    </div>
  )
}
