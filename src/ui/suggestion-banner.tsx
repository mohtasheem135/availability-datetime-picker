'use client'

/**
 * "Nearest available window" banner (Turo-style): shown when the current
 * value is invalid — deep link into a block, availability changed under the
 * user, or a blocked attempt — instead of a dead error.
 */
import { BookingWindow } from '../core/types'
import { formatDayTimeLabel } from '../core/zoned-day'
import { PART, PickerClassNames } from './class-names'
import { cx } from './cx'
import { CalendarIcon } from './icons'

interface SuggestionBannerProps {
  suggestion: BookingWindow
  timeZone: string
  onApply: () => void
  message?: string
  className?: string
  classNames?: PickerClassNames
}

export function SuggestionBanner({
  suggestion,
  timeZone,
  onApply,
  message = "These dates aren't available.",
  className,
  classNames,
}: SuggestionBannerProps) {
  return (
    <div
      role='status'
      className={cx(
        // 'bdp' scopes the package element reset — this banner is exported
        // standalone and can render outside a PickerShell root.
        'bdp adp:flex adp:flex-col adp:gap-2 adp:rounded-bdp-sm adp:bg-bdp-primary-pale adp:px-3 adp:py-2.5 adp:text-xs',
        PART.banner,
        className,
        classNames?.banner,
      )}
    >
      <div className='adp:flex adp:items-start adp:gap-2'>
        <CalendarIcon
          size={14}
          className='adp:mt-0.5 adp:shrink-0 adp:text-bdp-primary'
        />
        <span className='adp:text-bdp-foreground'>
          {message} Next available:{' '}
          <span className='adp:font-semibold'>
            {formatDayTimeLabel(suggestion.pickup, timeZone)} →{' '}
            {formatDayTimeLabel(suggestion.ret, timeZone)}
          </span>
        </span>
      </div>
      <button
        type='button'
        onClick={onApply}
        className='adp:self-start adp:rounded-bdp-xs adp:px-1 adp:text-xs adp:font-semibold adp:text-bdp-primary adp:hover:underline'
      >
        Use these dates
      </button>
    </div>
  )
}
