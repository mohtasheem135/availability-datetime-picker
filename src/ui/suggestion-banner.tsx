'use client'

/**
 * "Nearest available window" banner (Turo-style): shown when the current
 * value is invalid — deep link into a block, availability changed under the
 * user, or a blocked attempt — instead of a dead error.
 */
import { BookingWindow } from '../core/types'
import { formatDayTimeLabel } from '../core/zoned-day'
import { cx } from './cx'
import { CalendarIcon } from './icons'

interface SuggestionBannerProps {
  suggestion: BookingWindow
  timeZone: string
  onApply: () => void
  message?: string
  className?: string
}

export function SuggestionBanner({
  suggestion,
  timeZone,
  onApply,
  message = "These dates aren't available.",
  className,
}: SuggestionBannerProps) {
  return (
    <div
      role='status'
      className={cx(
        // 'bdp' scopes the package element reset — this banner is exported
        // standalone and can render outside a PickerShell root.
        'bdp flex flex-col gap-2 rounded-bdp-sm bg-bdp-primary-pale px-3 py-2.5 text-xs',
        className,
      )}
    >
      <div className='flex items-start gap-2'>
        <CalendarIcon size={14} className='mt-0.5 shrink-0 text-bdp-primary' />
        <span className='text-bdp-foreground'>
          {message} Next available:{' '}
          <span className='font-semibold'>
            {formatDayTimeLabel(suggestion.pickup, timeZone)} →{' '}
            {formatDayTimeLabel(suggestion.ret, timeZone)}
          </span>
        </span>
      </div>
      <button
        type='button'
        onClick={onApply}
        className='self-start rounded-bdp-xs px-1 text-xs font-semibold text-bdp-primary hover:underline'
      >
        Use these dates
      </button>
    </div>
  )
}
