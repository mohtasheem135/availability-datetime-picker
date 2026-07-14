'use client'

/**
 * Styled entry point: trigger fields + responsive shell (popover / drawer)
 * + zone-anchored range calendar + time slots + reason/suggestion surfaces.
 *
 * Desktop (≥ tablet breakpoint): two-month popover with a slot column.
 * Tablet: one-month popover, slots below.
 * Mobile (< mobile breakpoint): bottom-sheet drawer, stacked sections.
 */
import * as React from 'react'

import { instantToDayKey } from '../core/engine'
import {
  BlockParseIssue,
  DayInfo,
  EngineConfig,
  Instant,
  RawBlockInput,
  Verdict,
} from '../core/types'
import { formatZoneAbbreviation } from '../core/zoned-day'
import { BookingValue, useBookingPicker } from '../react/use-booking-picker'
import { useIsBelowBreakpoint } from '../react/use-media-breakpoint'
import { cx } from './cx'
import { DayReasonHint } from './day-reason-hint'
import { CalendarPickerAdapter, RangeCalendar } from './range-calendar'
import { SearchBarTrigger } from './search-bar-trigger'
import { SuggestionBanner } from './suggestion-banner'
import { PickerShell } from './picker-shell'
import { TimeSlotList } from './time-slot-list'
import { TriggerField } from './trigger-field'

export interface BookingDateTimePickerProps {
  blocks: RawBlockInput[]
  /** IANA zone of the vehicle's location. */
  timeZone: string
  value: BookingValue
  onChange: (
    value: BookingValue,
    meta: { complete: boolean; verdict: Verdict | null },
  ) => void
  config?: Partial<Omit<EngineConfig, 'timeZone'>>
  /** Malformed block reports — wire to error monitoring. */
  onIssues?: (issues: BlockParseIssue[]) => void
  /** Fires on open/close — use to refresh availability on open. */
  onOpenChange?: (open: boolean) => void
  labels?: { pickup?: string; return?: string }
  /**
   * Trigger style: 'fields' (default, bordered field rows) or 'search-bar'
   * (inline segments for a white search pill).
   */
  trigger?: 'fields' | 'search-bar'
  /** Disable the whole picker (trigger won't open). */
  disabled?: boolean
  /** Why it's disabled — tooltip + muted line under the trigger. */
  disabledReason?: string
  /**
   * Trigger-field arrangement: 'row' = one row, two columns;
   * 'column' = two stacked rows. Default 'row'.
   */
  layout?: 'row' | 'column'
  /**
   * When to show the zone abbreviation (CDT, PST, …) in the trigger fields:
   * 'auto' = only when the viewer's zone differs from the car's zone
   * (default), 'always', or 'never'. The picker footer always states the
   * zone in full.
   */
  showZoneAbbreviation?: 'auto' | 'always' | 'never'
  /** Drawer below this width. Default 768. */
  mobileBreakpointPx?: number
  /** One calendar month below this width. Default 1024. */
  tabletBreakpointPx?: number
  className?: string
}

function formatDuration(ms: number): string {
  const totalHours = Math.round(ms / 3_600_000)
  const days = Math.floor(totalHours / 24)
  const hours = totalHours % 24
  const parts: string[] = []
  if (days > 0) parts.push(`${days} day${days === 1 ? '' : 's'}`)
  if (hours > 0) parts.push(`${hours} hour${hours === 1 ? '' : 's'}`)
  return parts.join(', ') || 'Less than an hour'
}

export function BookingDateTimePicker({
  blocks,
  timeZone,
  value,
  onChange,
  config,
  onIssues,
  onOpenChange,
  labels,
  trigger: triggerVariant = 'fields',
  disabled = false,
  disabledReason,
  layout = 'row',
  showZoneAbbreviation = 'auto',
  mobileBreakpointPx = 768,
  tabletBreakpointPx = 1024,
  className,
}: BookingDateTimePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [blockedInfo, setBlockedInfo] = React.useState<DayInfo | null>(null)

  const engineConfig = React.useMemo<EngineConfig>(
    () => ({ timeZone, ...config }),
    [timeZone, config],
  )

  const picker = useBookingPicker({
    blocks,
    config: engineConfig,
    value,
    onChange: (next, meta) => {
      setBlockedInfo(null)
      onChange(next, meta)
    },
    onBlockedAttempt: setBlockedInfo,
  })

  const { engine, editing, verdict, suggestion } = picker

  const isMobile = useIsBelowBreakpoint(mobileBreakpointPx)
  const isNarrow = useIsBelowBreakpoint(tabletBreakpointPx)

  const issuesRef = React.useRef(onIssues)
  issuesRef.current = onIssues
  React.useEffect(() => {
    if (engine.issues.length > 0) issuesRef.current?.(engine.issues)
  }, [engine])

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    if (!next) setBlockedInfo(null)
    onOpenChange?.(next)
  }

  const openOn = (field: 'pickup' | 'return') => {
    if (disabled) return
    picker.setEditing(field === 'return' && value.pickup ? 'return' : 'pickup')
    // Already open = re-targeting only; don't re-fire onOpenChange (refetch).
    if (!open) handleOpenChange(true)
  }

  const calendarAdapter = React.useMemo<CalendarPickerAdapter>(
    () => ({
      engine,
      selectDay: picker.selectDay,
      isDayDisabled: picker.isDayDisabled,
      dayStatus: picker.dayStatus,
      startDay:
        value.pickup !== null ? instantToDayKey(value.pickup, timeZone) : null,
      endDay: value.ret !== null ? instantToDayKey(value.ret, timeZone) : null,
    }),
    [engine, picker, value.pickup, value.ret, timeZone],
  )

  // Slot panel for the endpoint being edited.
  const activeInstant = editing === 'pickup' ? value.pickup : value.ret
  const activeDay =
    activeInstant !== null ? instantToDayKey(activeInstant, timeZone) : null
  const activeSlots = React.useMemo(() => {
    if (activeDay === null) return null
    return editing === 'pickup'
      ? engine.pickupSlots(activeDay)
      : value.pickup !== null
        ? engine.returnSlots(activeDay, value.pickup)
        : null
  }, [engine, editing, activeDay, value.pickup])

  const durationMs =
    value.pickup !== null && value.ret !== null
      ? value.ret - value.pickup
      : null

  const phaseText =
    picker.phase === 'pick-start'
      ? 'Select a pickup date'
      : picker.phase === 'pick-end'
        ? 'Select a return date'
        : durationMs !== null
          ? formatDuration(durationMs)
          : ''

  const invalid = verdict !== null && !verdict.ok

  // Zone hints only matter when the display zone disagrees with the
  // viewer's clock (e.g. a consumer passes the vehicle's zone). Resolved
  // after mount so server and client render alike.
  const [viewerZone, setViewerZone] = React.useState<string | null>(null)
  React.useEffect(() => {
    setViewerZone(Intl.DateTimeFormat().resolvedOptions().timeZone)
  }, [])
  const showZone =
    showZoneAbbreviation === 'always' ||
    (showZoneAbbreviation === 'auto' &&
      viewerZone !== null &&
      viewerZone !== timeZone)
  const zoneNote = showZone
    ? `Times are in the car's local time (${formatZoneAbbreviation(engine.config.now, timeZone)})`
    : null

  const trigger =
    triggerVariant === 'search-bar' ? (
      <SearchBarTrigger
        pickup={value.pickup}
        ret={value.ret}
        timeZone={timeZone}
        activeField={open ? editing : null}
        onOpenField={openOn}
        labels={labels}
        className={className}
      />
    ) : (
      <div className='flex flex-col gap-1'>
        <div
          className={cx(
            layout === 'column'
              ? 'flex flex-col gap-2'
              : 'grid grid-cols-2 gap-2',
            className,
          )}
        >
          <TriggerField
            label={labels?.pickup ?? 'Pickup'}
            instant={value.pickup}
            timeZone={timeZone}
            showZone={showZone}
            active={open && editing === 'pickup'}
            invalid={invalid}
            disabled={disabled}
            disabledReason={disabledReason}
            onClick={() => openOn('pickup')}
          />
          <TriggerField
            label={labels?.return ?? 'Return'}
            instant={value.ret}
            timeZone={timeZone}
            showZone={showZone}
            active={open && editing === 'return'}
            invalid={invalid}
            disabled={disabled}
            disabledReason={disabledReason}
            onClick={() => openOn('return')}
          />
        </div>
        {disabled && disabledReason && (
          <p className='text-xs text-bdp-muted-foreground'>{disabledReason}</p>
        )}
      </div>
    )

  const notices = (
    <>
      {blockedInfo && (
        <DayReasonHint
          info={blockedInfo}
          timeZone={timeZone}
          onDismiss={() => setBlockedInfo(null)}
        />
      )}
      {invalid && suggestion && (
        <SuggestionBanner
          suggestion={suggestion}
          timeZone={timeZone}
          onApply={picker.applySuggestion}
        />
      )}
    </>
  )

  const footer = (
    <div className='flex items-center justify-between gap-3 border-t bdp-bw-hairline border-bdp-border-muted px-4 py-3'>
      <div className='min-w-0'>
        <p className='truncate text-xs font-semibold text-bdp-foreground'>
          {phaseText}
        </p>
        {zoneNote && (
          <p className='truncate text-[10px] text-bdp-muted-foreground'>
            {zoneNote}
          </p>
        )}
      </div>
      <div className='flex shrink-0 items-center gap-2'>
        <button
          type='button'
          onClick={picker.clear}
          className='rounded-bdp-sm px-3 py-1.5 text-xs font-semibold text-bdp-muted-foreground hover:text-bdp-foreground'
        >
          Clear
        </button>
        <button
          type='button'
          onClick={() => handleOpenChange(false)}
          className='rounded-bdp-sm bg-bdp-primary px-4 py-1.5 text-xs font-bold text-white hover:bg-bdp-primary-dark'
        >
          Done
        </button>
      </div>
    </div>
  )

  const slotsPanel = activeSlots && (
    <div className={cx(isMobile || isNarrow ? '' : 'w-44 shrink-0')}>
      <p className='mb-1.5 text-xs font-semibold text-bdp-muted-foreground'>
        {editing === 'pickup' ? 'Pickup time' : 'Return time'}
      </p>
      <TimeSlotList
        slots={activeSlots}
        selected={editing === 'pickup' ? value.pickup : value.ret}
        onSelect={
          editing === 'pickup' ? picker.setPickupTime : picker.setReturnTime
        }
        className={isMobile ? 'max-h-48' : undefined}
      />
    </div>
  )

  return (
    <PickerShell
      open={open}
      onOpenChange={handleOpenChange}
      isMobile={isMobile}
      trigger={trigger}
      contentClassName={isMobile ? undefined : 'p-4'}
    >
      {isMobile ? (
        <>
          <div className='px-4 pb-2 pt-3'>
            <p className='text-sm font-bold text-bdp-foreground'>{phaseText}</p>
          </div>
          <div className='flex-1 overflow-y-auto px-4 pb-2'>
            <RangeCalendar adapter={calendarAdapter} numberOfMonths={1} />
            <div className='mt-3 flex flex-col gap-2'>
              {notices}
              {slotsPanel}
            </div>
          </div>
          {footer}
        </>
      ) : (
        <div className='flex flex-col gap-3'>
          <div className={cx('flex gap-5', isNarrow && 'flex-col')}>
            <RangeCalendar
              adapter={calendarAdapter}
              numberOfMonths={isNarrow ? 1 : 2}
            />
            {slotsPanel}
          </div>
          {notices}
          {footer}
        </div>
      )}
    </PickerShell>
  )
}

export type { BookingValue, Instant, RawBlockInput }
