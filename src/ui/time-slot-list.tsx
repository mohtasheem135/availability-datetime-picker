'use client'

/**
 * Scrollable slot column. Disabled slots stay visible — struck through,
 * with an info hint on the right explaining *why* the time is unavailable:
 * tooltip on hover for pointer devices, tap-to-open popover on touch.
 */
import * as PopoverPrimitive from '@radix-ui/react-popover'
import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import * as React from 'react'

import { DayKey, Instant, Slot, SlotDisabledReason } from '../core/types'
import { useCanHover } from '../react/use-media-breakpoint'
import { PART, PickerClassNames } from './class-names'
import { cx } from './cx'
import { InfoIcon } from './icons'

/** Default hint text per disabled reason — override via `slotHintLabels`. */
export const SLOT_REASON_LABELS: Record<SlotDisabledReason, string> = {
  past: 'Already passed',
  'lead-time': 'Too soon',
  blocked: 'Unavailable',
  'min-duration': 'Trip too short',
  'max-duration': 'Trip too long',
  'beyond-clamp': 'Conflicts with the next booking',
  'outside-window': 'Outside the allowed period',
}

const HINT_CONTENT_CLASS =
  // 'bdp' scopes the package element reset — hint content portals to body.
  'bdp adp:z-[60] adp:max-w-56 adp:rounded-bdp-sm adp:border adp:bw-hairline adp:border-bdp-border-muted adp:bg-bdp-card adp:px-2.5 adp:py-1.5 adp:text-[11px] adp:text-bdp-foreground adp:shadow-bdp-elevated'

function SlotReasonHint({
  text,
  canHover,
}: {
  text: string
  /** Resolved once by the list — one media subscription, not one per slot. */
  canHover: boolean
}) {
  const trigger = (
    <button
      type='button'
      aria-label={text}
      className='adp:shrink-0 adp:rounded-bdp-xs adp:p-1 adp:text-bdp-muted-foreground/60 adp:hover:text-bdp-foreground'
    >
      <InfoIcon size={13} />
    </button>
  )

  // The Provider is hoisted to TimeSlotList — it is meant to be a single
  // ancestor that coordinates delay/skip across every tooltip beneath it.
  if (canHover) {
    return (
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
  /** The day these slots belong to — the list auto-scrolls when it changes. */
  dayKey: DayKey | null
  /**
   * The list owns its container's full height (it is the only scroller in a
   * mobile sheet) rather than capping itself. Set by the shell, never by a
   * consumer — a capped list nested inside another scroller is the exact
   * arrangement that let a downward swipe dismiss the sheet.
   */
  fill?: boolean
  /** Show the ⓘ hint next to disabled slots. Default true. */
  showHints?: boolean
  /** Override the hint text per reason; unset reasons keep the default. */
  hintLabels?: Partial<Record<SlotDisabledReason, string>>
  className?: string
  classNames?: PickerClassNames
}

export function TimeSlotList({
  slots,
  selected,
  onSelect,
  dayKey,
  fill = false,
  showHints = true,
  hintLabels,
  className,
  classNames,
}: TimeSlotListProps) {
  const labels = React.useMemo(
    () => ({ ...SLOT_REASON_LABELS, ...hintLabels }),
    [hintLabels],
  )
  const canHover = useCanHover()
  const listRef = React.useRef<HTMLDivElement>(null)

  // Bring the selected (or first enabled) slot into view. Runs on day AND
  // selection changes so it also fires when the list swaps fields on the same
  // day (pickup → return) or the selection jumps far down the list. The
  // visibility guard is what keeps it from jerking the list on a normal click:
  // a slot the user clicks is already on screen, so no scroll happens. Scrolls
  // the list itself (not `scrollIntoView`, which would also move the popover).
  React.useEffect(() => {
    const listEl = listRef.current
    if (!listEl) return
    const target =
      listEl.querySelector<HTMLElement>('[data-selected="true"]') ??
      listEl.querySelector<HTMLElement>(
        '[data-enabled="true"]:not([data-selected])',
      )
    if (!target) return
    const listRect = listEl.getBoundingClientRect()
    const targetRect = target.getBoundingClientRect()
    const fullyVisible =
      targetRect.top >= listRect.top && targetRect.bottom <= listRect.bottom
    if (!fullyVisible) {
      listEl.scrollTop +=
        targetRect.top -
        listRect.top -
        listEl.clientHeight / 2 +
        targetRect.height / 2
    }
  }, [dayKey, selected])

  const list = (
    <div
      ref={listRef}
      role='listbox'
      aria-label='Time'
      className={cx(
        PART.slotList,
        'adp:scrollbar adp:flex adp:flex-col adp:gap-1 adp:overflow-y-auto adp:pr-1',
        // Stops a scroll that runs off the end of this list from chaining to
        // whatever is behind the sheet.
        'adp:overscroll-contain',
        fill ? 'adp:min-h-0 adp:flex-1' : 'adp:max-h-72',
        className,
        classNames?.slotList,
      )}
    >
      {slots.map(slot => {
        const isSelected = selected === slot.instant
        return (
          <div
            key={slot.instant}
            className='adp:flex adp:shrink-0 adp:items-center'
          >
            <button
              type='button'
              role='option'
              aria-selected={isSelected}
              aria-disabled={slot.disabled || undefined}
              data-selected={isSelected || undefined}
              data-enabled={!slot.disabled || undefined}
              // Why this slot is unselectable, for consumers who want to style
              // (or hide) a specific reason.
              data-reason={slot.disabled ? slot.reason : undefined}
              disabled={slot.disabled}
              onClick={() => onSelect(slot.instant)}
              className={cx(
                PART.slot,
                'adp:flex adp:min-h-bdp-control adp:flex-1 adp:items-center adp:rounded-bdp-sm adp:px-3 adp:py-2 adp:text-left adp:text-sm',
                isSelected
                  ? 'adp:bg-bdp-primary adp:font-semibold adp:text-white'
                  : slot.disabled
                    ? 'adp:cursor-not-allowed adp:text-bdp-muted-foreground/40'
                    : 'adp:text-bdp-foreground adp:hover:bg-bdp-accent',
                classNames?.slot,
                isSelected && classNames?.slotSelected,
                slot.disabled && classNames?.slotDisabled,
              )}
            >
              <span
                className={cx(
                  'adp:font-mono',
                  slot.disabled && 'adp:line-through',
                )}
              >
                {slot.label}
              </span>
            </button>
            {showHints && slot.disabled && slot.reason && (
              <SlotReasonHint text={labels[slot.reason]} canHover={canHover} />
            )}
          </div>
        )
      })}
    </div>
  )

  // One Provider for the whole list rather than one per hint: it is the
  // ancestor Radix expects, and it lets the tooltips share delay/skip state.
  return canHover ? (
    <TooltipPrimitive.Provider delayDuration={100}>
      {list}
    </TooltipPrimitive.Provider>
  ) : (
    list
  )
}
