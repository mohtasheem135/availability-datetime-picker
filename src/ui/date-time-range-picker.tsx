'use client'

/**
 * Styled entry point: trigger fields + responsive shell (popover / drawer)
 * + zone-anchored range calendar + time slots + reason/suggestion surfaces.
 *
 * Desktop (≥ tablet breakpoint): two-month popover with a slot column.
 * Tablet: one-month popover, slots below.
 * Mobile (< mobile breakpoint): bottom-sheet drawer, stacked sections.
 *
 * `valueFormat` selects the wire format of `value`/`onChange` (epoch ms by
 * default, epoch seconds, or ISO) — internals stay epoch ms.
 */
import * as React from 'react'

import { instantToDayKey } from '../core/engine'
import {
  BlockParseIssue,
  DayInfo,
  EngineConfig,
  Instant,
  RawBlockInput,
  SlotDisabledReason,
  Verdict,
} from '../core/types'
import {
  FormattedInstant,
  InstantValueFormat,
  decodeInstant,
  encodeInstant,
} from '../core/value-format'
import { formatZoneAbbreviation, resolveTimeZone } from '../core/zoned-day'
import { BookingValue, useBookingPicker } from '../react/use-booking-picker'
import { useIsBelowBreakpoint } from '../react/use-media-breakpoint'
import { PART, PickerClassNames, useStableClassNames } from './class-names'
import { cx } from './cx'
import { DayReasonHint } from './day-reason-hint'
import { CalendarPickerAdapter, RangeCalendar } from './range-calendar'
import { SearchBarTrigger } from './search-bar-trigger'
import { SuggestionBanner } from './suggestion-banner'
import { PickerShell } from './picker-shell'
import { TimeSlotList } from './time-slot-list'
import { TriggerField } from './trigger-field'

/** `BookingValue` in the consumer's wire format. */
export interface DateTimeRangeValueOf<F extends InstantValueFormat> {
  pickup: FormattedInstant<F> | null
  ret: FormattedInstant<F> | null
}

/**
 * Trigger style and the props that only apply to one of them.
 *
 * `layout` arranges the two bordered field rows, so it is meaningless for
 * the search-bar trigger, whose segments are always inline. Modelling that
 * as a union makes `trigger='search-bar' layout='column'` a compile error
 * instead of a prop that silently does nothing.
 *
 * `showZoneAbbreviation` is deliberately NOT part of this union: the
 * search-bar trigger never renders the abbreviation, but the prop still
 * governs the footer's zone note under both triggers.
 */
export type DateTimeRangeTriggerProps =
  | {
      /** Bordered field rows. Default. */
      trigger?: 'fields'
      /**
       * Trigger-field arrangement: 'row' = one row, two columns;
       * 'column' = two stacked rows. Default 'row'.
       */
      layout?: 'row' | 'column'
    }
  | {
      /** Inline segments for a white search pill. */
      trigger: 'search-bar'
      /** Not applicable — the search-bar trigger is always inline. */
      layout?: never
    }

export interface DateTimeRangePickerBaseProps<
  F extends InstantValueFormat = 'epoch-ms',
> {
  blocks: RawBlockInput[]
  /**
   * IANA zone of the resource's location. Omit to use the viewer's browser
   * zone — the picker then shows availability in the viewer's own time.
   */
  timeZone?: string
  value: DateTimeRangeValueOf<F>
  onChange: (
    value: DateTimeRangeValueOf<F>,
    meta: { complete: boolean; verdict: Verdict | null },
  ) => void
  /**
   * Wire format of `value`/`onChange`: 'epoch-ms' (default),
   * 'epoch-seconds', or 'iso'. Engine math stays epoch ms internally.
   */
  valueFormat?: F
  config?: Partial<Omit<EngineConfig, 'timeZone'>>
  /** Malformed block reports — wire to error monitoring. */
  onIssues?: (issues: BlockParseIssue[]) => void
  /** Fires on open/close — use to refresh availability on open. */
  onOpenChange?: (open: boolean) => void
  labels?: { pickup?: string; return?: string }
  /** Disable the whole picker (trigger won't open). */
  disabled?: boolean
  /** Why it's disabled — tooltip + muted line under the trigger. */
  disabledReason?: string
  /**
   * When to show the zone abbreviation (CDT, PST, …) in the trigger fields:
   * 'auto' = only when the viewer's zone differs from the resource's zone
   * (default), 'always', or 'never'. The picker footer always states the
   * zone in full.
   */
  showZoneAbbreviation?: 'auto' | 'always' | 'never'
  /** Footer bar (phase/duration summary + Clear + Done). Default true. */
  showFooter?: boolean
  /** ⓘ hint next to disabled time slots explaining why. Default true. */
  showSlotHints?: boolean
  /**
   * Custom hint text per disabled reason, e.g.
   * `{ 'min-duration': 'Trips need 24 hours minimum' }`. Unset reasons
   * keep the built-in text (see SLOT_REASON_LABELS).
   */
  slotHintLabels?: Partial<Record<SlotDisabledReason, string>>
  /** Drawer below this width. Default 768. */
  mobileBreakpointPx?: number
  /** One calendar month below this width. Default 1024. */
  tabletBreakpointPx?: number
  className?: string
  /**
   * Per-part class overrides. Tailwind utilities passed here need the `!`
   * modifier to win — see docs/styling-api.md.
   */
  classNames?: PickerClassNames
}

export type DateTimeRangePickerProps<
  F extends InstantValueFormat = 'epoch-ms',
> = DateTimeRangePickerBaseProps<F> & DateTimeRangeTriggerProps

function formatDuration(ms: number): string {
  const totalHours = Math.round(ms / 3_600_000)
  const days = Math.floor(totalHours / 24)
  const hours = totalHours % 24
  const parts: string[] = []
  if (days > 0) parts.push(`${days} day${days === 1 ? '' : 's'}`)
  if (hours > 0) parts.push(`${hours} hour${hours === 1 ? '' : 's'}`)
  return parts.join(', ') || 'Less than an hour'
}

export function DateTimeRangePicker<F extends InstantValueFormat = 'epoch-ms'>({
  blocks,
  timeZone: timeZoneProp,
  value,
  onChange,
  valueFormat = 'epoch-ms' as F,
  config,
  onIssues,
  onOpenChange,
  labels,
  trigger: triggerVariant = 'fields',
  disabled = false,
  disabledReason,
  layout = 'row',
  showZoneAbbreviation = 'auto',
  showFooter = true,
  showSlotHints = true,
  slotHintLabels,
  mobileBreakpointPx = 768,
  tabletBreakpointPx = 1024,
  className,
  classNames: classNamesProp,
}: DateTimeRangePickerProps<F>) {
  // Identity-stabilized before it reaches RangeCalendar — an inline object
  // literal would otherwise remount every day cell on each render.
  const classNames = useStableClassNames(classNamesProp)
  const timeZone = resolveTimeZone(timeZoneProp)
  const [open, setOpen] = React.useState(false)
  const [blockedInfo, setBlockedInfo] = React.useState<DayInfo | null>(null)

  // Internals always run on epoch ms; the codec sits at the boundary.
  const instantValue: BookingValue = {
    pickup:
      value.pickup !== null ? decodeInstant(value.pickup, valueFormat) : null,
    ret: value.ret !== null ? decodeInstant(value.ret, valueFormat) : null,
  }

  const engineConfig = React.useMemo<EngineConfig>(
    () => ({ timeZone, ...config }),
    [timeZone, config],
  )

  const picker = useBookingPicker({
    blocks,
    config: engineConfig,
    value: instantValue,
    onChange: (next, meta) => {
      setBlockedInfo(null)
      onChange(
        {
          pickup:
            next.pickup !== null
              ? encodeInstant(next.pickup, valueFormat)
              : null,
          ret: next.ret !== null ? encodeInstant(next.ret, valueFormat) : null,
        },
        meta,
      )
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
    picker.setEditing(
      field === 'return' && instantValue.pickup ? 'return' : 'pickup',
    )
    // Already open = re-targeting only; don't re-fire onOpenChange (refetch).
    if (!open) handleOpenChange(true)
  }

  // Depend on the individual callbacks, not the `picker` object: the hook's
  // return is memoized, but it still changes whenever `value` does, which
  // would rebuild the adapter on every selection.
  const { selectDay, isDayDisabled, dayStatus } = picker
  const startDay =
    instantValue.pickup !== null
      ? instantToDayKey(instantValue.pickup, timeZone)
      : null
  const endDay =
    instantValue.ret !== null
      ? instantToDayKey(instantValue.ret, timeZone)
      : null

  const calendarAdapter = React.useMemo<CalendarPickerAdapter>(
    () => ({ engine, selectDay, isDayDisabled, dayStatus, startDay, endDay }),
    [engine, selectDay, isDayDisabled, dayStatus, startDay, endDay],
  )

  // The slot panel mirrors the field being edited, so it never contradicts the
  // phase: while "Select a return date" is shown, the times must be RETURN
  // times (gated by pickup + minRental), not pickup times. When editing the
  // return before one is chosen, preview the return slots for the earliest
  // valid return day — so nothing inside the minimum-rental gap ever looks
  // selectable, and the first legal return is what the user sees.
  const slotsField: 'pickup' | 'return' | null =
    editing === 'return' && instantValue.pickup !== null
      ? 'return'
      : instantValue.pickup !== null
        ? 'pickup'
        : instantValue.ret !== null
          ? 'return'
          : null
  const slotDayInstant: Instant | null =
    slotsField === 'pickup'
      ? instantValue.pickup
      : slotsField === 'return'
        ? (instantValue.ret ??
          (instantValue.pickup !== null
            ? (engine.minValidReturn(instantValue.pickup) ??
              instantValue.pickup)
            : null))
        : null
  const activeDay =
    slotDayInstant !== null ? instantToDayKey(slotDayInstant, timeZone) : null
  const activeSlots = React.useMemo(() => {
    if (activeDay === null || slotsField === null) return null
    return slotsField === 'pickup'
      ? engine.pickupSlots(activeDay)
      : instantValue.pickup !== null
        ? engine.returnSlots(activeDay, instantValue.pickup)
        : null
  }, [engine, slotsField, activeDay, instantValue.pickup])

  const durationMs =
    instantValue.pickup !== null && instantValue.ret !== null
      ? instantValue.ret - instantValue.pickup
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
  // viewer's clock (e.g. a consumer passes the resource's zone). Resolved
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
    ? `Times are in the resource's local time (${formatZoneAbbreviation(engine.config.now, timeZone)})`
    : null

  const trigger =
    triggerVariant === 'search-bar' ? (
      <SearchBarTrigger
        pickup={instantValue.pickup}
        ret={instantValue.ret}
        timeZone={timeZone}
        activeField={open ? editing : null}
        onOpenField={openOn}
        labels={labels}
        className={className}
        classNames={classNames}
      />
    ) : (
      <div className='adp:flex adp:flex-col adp:gap-1'>
        <div
          className={cx(
            layout === 'column'
              ? 'adp:flex adp:flex-col adp:gap-2'
              : 'adp:grid adp:grid-cols-2 adp:gap-2',
            className,
          )}
        >
          <TriggerField
            label={labels?.pickup ?? 'Pickup'}
            instant={instantValue.pickup}
            timeZone={timeZone}
            showZone={showZone}
            active={open && editing === 'pickup'}
            invalid={invalid}
            disabled={disabled}
            disabledReason={disabledReason}
            onClick={() => openOn('pickup')}
            field='pickup'
            classNames={classNames}
          />
          <TriggerField
            label={labels?.return ?? 'Return'}
            instant={instantValue.ret}
            timeZone={timeZone}
            showZone={showZone}
            active={open && editing === 'return'}
            invalid={invalid}
            disabled={disabled}
            disabledReason={disabledReason}
            onClick={() => openOn('return')}
            field='return'
            classNames={classNames}
          />
        </div>
        {disabled && disabledReason && (
          <p className='adp:text-xs adp:text-bdp-muted-foreground'>
            {disabledReason}
          </p>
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
          className={classNames?.hint}
        />
      )}
      {invalid && suggestion && (
        <SuggestionBanner
          suggestion={suggestion}
          timeZone={timeZone}
          onApply={picker.applySuggestion}
          classNames={classNames}
        />
      )}
    </>
  )

  const footer = showFooter ? (
    <div
      className={cx(
        PART.footer,
        'adp:flex adp:items-center adp:justify-between adp:gap-3 adp:bw-hairline-t adp:border-bdp-border-muted adp:px-4 adp:py-3',
        classNames?.footer,
      )}
    >
      <div className='adp:min-w-0'>
        <p
          className={cx(
            PART.footerSummary,
            'adp:truncate adp:text-xs adp:font-semibold adp:text-bdp-foreground',
            classNames?.footerSummary,
          )}
        >
          {phaseText}
        </p>
        {zoneNote && (
          <p className='adp:truncate adp:text-[10px] adp:text-bdp-muted-foreground'>
            {zoneNote}
          </p>
        )}
      </div>
      <div className='adp:flex adp:shrink-0 adp:items-center adp:gap-2'>
        <button
          type='button'
          onClick={picker.clear}
          className={cx(
            PART.clearButton,
            'adp:rounded-bdp-sm adp:px-3 adp:py-1.5 adp:text-xs adp:font-semibold adp:text-bdp-muted-foreground adp:hover:text-bdp-foreground',
            classNames?.clearButton,
          )}
        >
          Clear
        </button>
        <button
          type='button'
          onClick={() => handleOpenChange(false)}
          className={cx(
            PART.doneButton,
            'adp:rounded-bdp-sm adp:bg-bdp-primary adp:px-4 adp:py-1.5 adp:text-xs adp:font-bold adp:text-white adp:hover:bg-bdp-primary-dark',
            classNames?.doneButton,
          )}
        >
          Done
        </button>
      </div>
    </div>
  ) : null

  const slotsPanel = activeSlots && (
    <div className={cx(isMobile || isNarrow ? '' : 'adp:w-44 adp:shrink-0')}>
      <p className='adp:mb-1.5 adp:text-xs adp:font-semibold adp:text-bdp-muted-foreground'>
        {slotsField === 'pickup' ? 'Pickup time' : 'Return time'}
      </p>
      <TimeSlotList
        slots={activeSlots}
        dayKey={activeDay}
        selected={
          slotsField === 'pickup' ? instantValue.pickup : instantValue.ret
        }
        onSelect={
          slotsField === 'pickup' ? picker.setPickupTime : picker.setReturnTime
        }
        showHints={showSlotHints}
        hintLabels={slotHintLabels}
        className={isMobile ? 'adp:max-h-48' : undefined}
        classNames={classNames}
      />
    </div>
  )

  return (
    <PickerShell
      open={open}
      onOpenChange={handleOpenChange}
      isMobile={isMobile}
      trigger={trigger}
      contentClassName={isMobile ? undefined : 'adp:p-4'}
      classNames={classNames}
      phase={picker.phase}
    >
      {isMobile ? (
        <>
          <div className='adp:px-4 adp:pb-2 adp:pt-3'>
            <p className='adp:text-sm adp:font-bold adp:text-bdp-foreground'>
              {phaseText}
            </p>
          </div>
          <div className='adp:flex-1 adp:overflow-y-auto adp:px-4 adp:pb-2'>
            <RangeCalendar
              adapter={calendarAdapter}
              numberOfMonths={1}
              classNames={classNames}
            />
            <div className='adp:mt-3 adp:flex adp:flex-col adp:gap-2'>
              {notices}
              {slotsPanel}
            </div>
          </div>
          {footer}
        </>
      ) : (
        <div className='adp:flex adp:flex-col adp:gap-3'>
          <div className={cx('adp:flex adp:gap-5', isNarrow && 'adp:flex-col')}>
            <RangeCalendar
              adapter={calendarAdapter}
              numberOfMonths={isNarrow ? 1 : 2}
              classNames={classNames}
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
