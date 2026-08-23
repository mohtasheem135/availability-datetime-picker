'use client'

/**
 * Styled entry point: trigger fields + responsive shell (popover / drawer)
 * + zone-anchored range calendar + time slots + reason/suggestion surfaces.
 *
 * Desktop (≥ tablet breakpoint): two-month popover with a slot column.
 * Tablet: one-month popover, slots below.
 * Mobile (< mobile breakpoint): a date sheet holding one continuously
 * scrolling month list, then a time sheet stacked over it.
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
import { DefaultTime } from '../react/default-time'
import { BookingValue, useBookingPicker } from '../react/use-booking-picker'
import { useIsBelowBreakpoint } from '../react/use-media-breakpoint'
import { PART, PickerClassNames, useStableClassNames } from './class-names'
import { cx } from './cx'
import { DayReasonHint } from './day-reason-hint'
import {
  CalendarPickerAdapter,
  CalendarWeekdayHeader,
  RangeCalendar,
} from './range-calendar'
import { SearchBarTrigger } from './search-bar-trigger'
import { SheetSummary, SummaryEndpoint } from './sheet-summary'
import { SuggestionBanner } from './suggestion-banner'
import {
  MobilePresentation,
  PickerShell,
  SheetStep,
  resolveSheetPresentation,
} from './picker-shell'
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
  /**
   * Which time a day click preselects. Default `'current-time'` — the next
   * slot from the clock, on the chosen day (10:15 with a 30-minute grid gives
   * 10:30). `'day-start'` restores the pre-1.4 behaviour, and a literal
   * `'HH:mm'` pins a fixed time.
   */
  defaultTime?: DefaultTime
  /**
   * When the picker moves from the start of the range to the end.
   *
   * - `'date'` (default) — as soon as a start date is picked.
   * - `'time'` — not until a start TIME is picked, so the user finishes one
   *   endpoint before being moved to the next. While the start is unfinished,
   *   clicking another day changes the START date rather than setting the end.
   */
  advanceOn?: 'date' | 'time'
  /** Mobile sheet presentation — see `MobilePresentation`. */
  mobile?: MobilePresentation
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
  defaultTime = 'current-time',
  advanceOn = 'date',
  mobile,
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
    defaultTime,
    advanceOn,
  })

  const { engine, editing, verdict, suggestion } = picker

  const isMobile = useIsBelowBreakpoint(mobileBreakpointPx)
  const isNarrow = useIsBelowBreakpoint(tabletBreakpointPx)

  // The time step is its own sheet unless the consumer opts back into the
  // single-sheet layout.
  const timeStep = mobile?.time ?? 'sheet'
  const separateTimeStep = isMobile && timeStep !== 'inline'
  // Which endpoint the open time sheet is editing. Null = closed. It is the
  // endpoint the day click actually COMMITTED, which is not the same as
  // `editing`: committing a pickup day immediately advances `editing` to
  // 'return', so reading `editing` here offered return times to someone who
  // had just chosen a pickup date.
  const [timeStepField, setTimeStepField] = React.useState<
    'pickup' | 'return' | null
  >(null)

  const issuesRef = React.useRef(onIssues)
  issuesRef.current = onIssues
  React.useEffect(() => {
    if (engine.issues.length > 0) issuesRef.current?.(engine.issues)
  }, [engine])

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    if (!next) {
      setBlockedInfo(null)
      // Otherwise the next open would restore the time step over a date sheet
      // the user has not revisited.
      setTimeStepField(null)
    }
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

  // `selectDay` reports the endpoint it committed, or null when the click was
  // rejected (blocked days stay clickable so a tap can explain itself). That
  // return value is the only reliable trigger for the step: it accounts for
  // the machine restarting the range from a day before the current pickup.
  const selectDayAndAdvance = React.useCallback(
    (date: Date) => {
      const committed = selectDay(date)
      if (committed !== null && separateTimeStep) setTimeStepField(committed)
    },
    [selectDay, separateTimeStep],
  )

  const calendarAdapter = React.useMemo<CalendarPickerAdapter>(
    () => ({
      engine,
      selectDay: selectDayAndAdvance,
      isDayDisabled,
      dayStatus,
      startDay,
      endDay,
    }),
    [engine, selectDayAndAdvance, isDayDisabled, dayStatus, startDay, endDay],
  )

  // The slot panel mirrors the field being edited, so it never contradicts the
  // phase: while "Select a return date" is shown, the times must be RETURN
  // times (gated by pickup + minRental), not pickup times. When editing the
  // return before one is chosen, preview the return slots for the earliest
  // valid return day — so nothing inside the minimum-rental gap ever looks
  // selectable, and the first legal return is what the user sees.
  const slotsField: 'pickup' | 'return' | null =
    // An open time sheet pins the field to the endpoint whose date was just
    // committed; otherwise the panel follows the phase, as on desktop.
    timeStepField ??
    (editing === 'return' && instantValue.pickup !== null
      ? 'return'
      : instantValue.pickup !== null
        ? 'pickup'
        : instantValue.ret !== null
          ? 'return'
          : null)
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

  const pickupLabel = labels?.pickup ?? 'Pickup'
  const returnLabel = labels?.return ?? 'Return'

  // Under `advanceOn: 'time'` the phase stays 'pick-start' after the date is
  // committed, until the time confirms it — so the copy has to distinguish
  // "no date yet" from "date chosen, waiting on the time".
  const awaitingPickupTime =
    picker.phase === 'pick-start' && instantValue.pickup !== null
  const phaseText =
    picker.phase === 'pick-start'
      ? awaitingPickupTime
        ? `Select a ${pickupLabel.toLowerCase()} time`
        : `Select a ${pickupLabel.toLowerCase()} date`
      : picker.phase === 'pick-end'
        ? `Select a ${returnLabel.toLowerCase()} date`
        : durationMs !== null
          ? formatDuration(durationMs)
          : ''

  const invalid = verdict !== null && !verdict.ok

  // Sheet headers name the STEP; the footer keeps the phase/duration summary.
  // Saying the same sentence in both is what made the old mobile sheet spend
  // two rows on one message.
  const dateStepTitle =
    picker.phase === 'pick-start'
      ? `${pickupLabel} ${awaitingPickupTime ? 'time' : 'date'}`
      : picker.phase === 'pick-end'
        ? `${returnLabel} date`
        : 'Trip dates'
  const timeStepTitle = `${slotsField === 'return' ? returnLabel : pickupLabel} time`

  // The sheet covers the trigger fields, so the summary bar is the only way
  // to re-target an endpoint or jump straight to a time. Editing a date
  // returns to the date step; editing a time opens the time step directly —
  // which is the whole point: changing just the time should not require
  // re-picking the date.
  const editDate = (field: 'pickup' | 'return') => {
    setTimeStepField(null)
    picker.setEditing(
      field === 'return' && instantValue.pickup ? 'return' : 'pickup',
    )
  }
  const summaryEndpoints: SummaryEndpoint[] = [
    {
      label: pickupLabel,
      instant: instantValue.pickup,
      active:
        timeStepField === 'pickup'
          ? 'time'
          : timeStepField === null && editing === 'pickup'
            ? 'date'
            : null,
      onEditDate: () => editDate('pickup'),
      onEditTime: () => setTimeStepField('pickup'),
    },
    {
      label: returnLabel,
      instant: instantValue.ret,
      active:
        timeStepField === 'return'
          ? 'time'
          : timeStepField === null && editing === 'return'
            ? 'date'
            : null,
      onEditDate: () => editDate('return'),
      onEditTime: () => setTimeStepField('return'),
      timeUnavailableReason:
        instantValue.pickup === null
          ? `Choose a ${pickupLabel.toLowerCase()} date first`
          : undefined,
    },
  ]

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
  // The full sentence does not survive a phone footer: beside Clear and Done
  // it truncated to "Times are in the resource's local time (G…", which tells
  // the reader nothing. The abbreviation is the part that carries the meaning,
  // so mobile keeps that and drops the prose.
  const zoneAbbreviation = showZone
    ? formatZoneAbbreviation(engine.config.now, timeZone)
    : null
  const zoneNote =
    zoneAbbreviation === null
      ? null
      : isMobile
        ? `Times in ${zoneAbbreviation}`
        : `Times are in the resource's local time (${zoneAbbreviation})`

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
            /* Two side-by-side fields hold "Add date" but not a real value:
             at 390px each is 146px, and a formatted instant plus its zone
             abbreviation does not fit. Stacking below `mobileBreakpointPx`
             is the shell deciding layout for the viewport (design-principles
             §8), so `layout='row'` stays the desktop arrangement it names. */
            layout === 'column' || isMobile
              ? 'adp:flex adp:flex-col adp:gap-2'
              : 'adp:grid adp:grid-cols-2 adp:gap-2',
            className,
          )}
        >
          <TriggerField
            label={pickupLabel}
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
            label={returnLabel}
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
        'adp:flex adp:shrink-0 adp:items-center adp:justify-between adp:gap-3 adp:bw-hairline-t adp:border-bdp-border-muted adp:sheet-gutter adp:py-3',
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

  // One description of the active slot list, rendered two ways: as a labelled
  // panel beside/below the calendar, and as the whole body of the time sheet.
  const slotListProps = activeSlots && {
    slots: activeSlots,
    dayKey: activeDay,
    selected: slotsField === 'pickup' ? instantValue.pickup : instantValue.ret,
    onSelect:
      slotsField === 'pickup' ? picker.setPickupTime : picker.setReturnTime,
    showHints: showSlotHints,
    hintLabels: slotHintLabels,
    classNames,
  }

  const slotsPanel = slotListProps && (
    <div className={cx(isMobile || isNarrow ? '' : 'adp:w-44 adp:shrink-0')}>
      <p className='adp:mb-1.5 adp:text-xs adp:font-semibold adp:text-bdp-muted-foreground'>
        {timeStepTitle}
      </p>
      <TimeSlotList
        {...slotListProps}
        className={isMobile ? 'adp:max-h-48' : undefined}
      />
    </div>
  )

  // The time sheet bounds the list itself, so it fills rather than capping —
  // that keeps it the only scroller in the sheet.
  const timeStepConfig: SheetStep | undefined =
    separateTimeStep && slotListProps
      ? {
          title: timeStepTitle,
          open: timeStepField !== null,
          onOpenChange: next => {
            if (!next) setTimeStepField(null)
          },
          presentation: resolveSheetPresentation(
            mobile?.fullScreen,
            timeStep === 'full' ? 'full' : 'sheet',
          ),
          children: (
            <>
              <div className='adp:flex adp:min-h-0 adp:flex-1 adp:flex-col adp:sheet-gutter adp:pb-2'>
                <TimeSlotList {...slotListProps} fill />
              </div>
              {footer}
            </>
          ),
        }
      : undefined

  return (
    <PickerShell
      open={open}
      onOpenChange={handleOpenChange}
      isMobile={isMobile}
      title={dateStepTitle}
      trigger={trigger}
      presentation={resolveSheetPresentation(mobile?.fullScreen, mobile?.date)}
      timeStep={timeStepConfig}
      summary={
        isMobile ? (
          <SheetSummary
            endpoints={summaryEndpoints}
            timeZone={timeZone}
            classNames={classNames}
          />
        ) : undefined
      }
      contentClassName={isMobile ? undefined : 'adp:p-4'}
      classNames={classNames}
      phase={picker.phase}
    >
      {isMobile ? (
        <>
          {/* Pinned above the scroll region, not repeated inside every
              month — see CalendarWeekdayHeader. */}
          <CalendarWeekdayHeader classNames={classNames} />
          {/* The single scroll region of this sheet. Nesting a second one
              inside it is what let a downward swipe dismiss the sheet. */}
          <div className='adp:flex adp:min-h-0 adp:flex-1 adp:flex-col adp:gap-3 adp:overflow-y-auto adp:overscroll-contain adp:pb-3'>
            {/* One shared inset for every band in the sheet — `sheet-gutter`
                yields to the calendar on a 320px phone so the day cells keep
                their 44px hit area (styles/theme.css). */}
            <div className='adp:sheet-gutter'>
              <RangeCalendar
                adapter={calendarAdapter}
                numberOfMonths={1}
                layout='continuous'
                monthsPerPage={mobile?.months}
                classNames={classNames}
              />
            </div>
            <div className='adp:flex adp:flex-col adp:gap-3 adp:sheet-gutter adp:empty:hidden'>
              {notices}
              {!separateTimeStep && slotsPanel}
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
