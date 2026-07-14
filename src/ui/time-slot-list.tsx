'use client'

/**
 * Scrollable slot column. Disabled slots stay visible — struck through,
 * with an info hint on the right explaining *why* the time is unavailable:
 * tooltip on hover for pointer devices, tap-to-open popover on touch.
 */
import * as PopoverPrimitive from '@radix-ui/react-popover'
import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import * as React from 'react'

import { Instant, Slot, SlotDisabledReason } from '../core/types'
import { useCanHover } from '../react/use-media-breakpoint'
import { cx } from './cx'
import { InfoIcon } from './icons'

/** Default hint text per disabled reason — override via `slotHintLabels`. */
export const SLOT_REASON_LABELS: Record<SlotDisabledReason, string> = {
  past: 'Already passed',
  'lead-time': 'Too soon',
  blocked: 'Unavailable',
  'min-duration': 'Trip too short',
  'beyond-clamp': 'Conflicts with the next booking',
  'outside-window': 'Outside the allowed period',
}

const HINT_CONTENT_CLASS =
  // 'bdp' scopes the package element reset — hint content portals to body.
  'bdp z-[60] max-w-56 rounded-bdp-sm border bdp-bw-hairline border-bdp-border-muted bg-bdp-card px-2.5 py-1.5 text-[11px] text-bdp-foreground shadow-bdp-elevated'

function SlotReasonHint({ text }: { text: string }) {
  const canHover = useCanHover()

  const trigger = (
    <button
      type='button'
      aria-label={text}
      className='shrink-0 rounded-bdp-xs p-1 text-bdp-muted-foreground/60 hover:text-bdp-foreground'
    >
      <InfoIcon size={13} />
    </button>
  )

  if (canHover) {
    return (
      <TooltipPrimitive.Provider delayDuration={100}>
        <TooltipPrimitive.Root>
          <TooltipPrimitive.Trigger asChild>{trigger}</TooltipPrimitive.Trigger>
          <TooltipPrimitive.Portal>
            <TooltipPrimitive.Content
              side='top'
              sideOffset={4}
              className={HINT_CONTENT_CLASS}
            >
              {text}
            </TooltipPrimitive.Content>
          </TooltipPrimitive.Portal>
        </TooltipPrimitive.Root>
      </TooltipPrimitive.Provider>
    )
  }

  return (
    <PopoverPrimitive.Root>
      <PopoverPrimitive.Trigger asChild>{trigger}</PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side='top'
          sideOffset={4}
          collisionPadding={8}
          className={HINT_CONTENT_CLASS}
        >
          {text}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}

interface TimeSlotListProps {
  slots: Slot[]
  selected: Instant | null
  onSelect: (instant: Instant) => void
  /** Show the ⓘ hint next to disabled slots. Default true. */
  showHints?: boolean
  /** Override the hint text per reason; unset reasons keep the default. */
  hintLabels?: Partial<Record<SlotDisabledReason, string>>
  className?: string
}

export function TimeSlotList({
  slots,
  selected,
  onSelect,
  showHints = true,
  hintLabels,
  className,
}: TimeSlotListProps) {
  const labels = React.useMemo(
    () => ({ ...SLOT_REASON_LABELS, ...hintLabels }),
    [hintLabels],
  )
  const listRef = React.useRef<HTMLDivElement>(null)

  // Bring the selected (or first enabled) slot into view when the day changes.
  React.useEffect(() => {
    const target =
      listRef.current?.querySelector<HTMLElement>('[data-selected="true"]') ??
      listRef.current?.querySelector<HTMLElement>(
        '[data-enabled="true"]:not([data-selected])',
      )
    target?.scrollIntoView({ block: 'center' })
  }, [slots, selected])

  return (
    <div
      ref={listRef}
      role='listbox'
      aria-label='Time'
      className={cx(
        'bdp-scroll flex max-h-72 flex-col gap-1 overflow-y-auto pr-1',
        className,
      )}
    >
      {slots.map(slot => {
        const isSelected = selected === slot.instant
        return (
          <div key={slot.instant} className='flex shrink-0 items-center'>
            <button
              type='button'
              role='option'
              aria-selected={isSelected}
              aria-disabled={slot.disabled || undefined}
              data-selected={isSelected || undefined}
              data-enabled={!slot.disabled || undefined}
              disabled={slot.disabled}
              onClick={() => onSelect(slot.instant)}
              className={cx(
                'flex-1 rounded-bdp-sm px-3 py-2 text-left text-sm',
                isSelected
                  ? 'bg-bdp-primary font-semibold text-white'
                  : slot.disabled
                    ? 'cursor-not-allowed text-bdp-muted-foreground/40'
                    : 'text-bdp-foreground hover:bg-bdp-accent',
              )}
            >
              <span
                className={cx('font-mono', slot.disabled && 'line-through')}
              >
                {slot.label}
              </span>
            </button>
            {showHints && slot.disabled && slot.reason && (
              <SlotReasonHint text={labels[slot.reason]} />
            )}
          </div>
        )
      })}
    </div>
  )
}
