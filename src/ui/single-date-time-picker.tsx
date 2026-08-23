'use client'

/**
 * One date + one time. `precision='slots'` shows the 30-min slot column;
 * `precision='minute'` shows hour/minute selects (exact-minute entry).
 *
 * With `rangeAnchor` (a fixed trip start), the value is a trip END —
 * days/slots clamp to the availability after the anchor and the verdict is
 * full trip validity. Without it, the value is a standalone instant gated
 * by the window and blocks only.
 *
 * `valueFormat` selects the wire format of `value`/`onChange`/`rangeAnchor`
 * (epoch ms by default, epoch seconds, or ISO) — internals stay epoch ms.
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
  singleInstantConfig,
} from '../core/types'
import {
  FormattedInstant,
  InstantValueFormat,
  decodeInstant,
  encodeInstant,
} from '../core/value-format'
import { formatDayTimeLabel, resolveTimeZone } from '../core/zoned-day'
import { DefaultTime } from '../react/default-time'
import { SinglePrecision, useSinglePicker } from '../react/use-single-picker'
import { useIsBelowBreakpoint } from '../react/use-media-breakpoint'
import { PART, PickerClassNames, useStableClassNames } from './class-names'
import { cx } from './cx'
import { DayReasonHint } from './day-reason-hint'
import { MinuteTimeField } from './minute-time-field'
import {
  CalendarPickerAdapter,
  CalendarWeekdayHeader,
  RangeCalendar,
} from './range-calendar'
import { SheetSummary, SummaryEndpoint } from './sheet-summary'
import {
  MobilePresentation,
  PickerShell,
  SheetStep,
  resolveSheetPresentation,
} from './picker-shell'
import { TimeSlotList } from './time-slot-list'
import { TriggerField } from './trigger-field'

export interface SingleDateTimePickerProps<
  F extends InstantValueFormat = 'epoch-ms',
> {
  /** IANA display zone; omit to use the viewer's browser zone. */
  timeZone?: string
  value: FormattedInstant<F> | null
  onChange: (
    value: FormattedInstant<F> | null,
    meta: { verdict: Verdict | null },
  ) => void
  /**
   * Wire format of `value`/`onChange`/`rangeAnchor`: 'epoch-ms' (default),
   * 'epoch-seconds', or 'iso'. Engine math stays epoch ms internally.
   */
  valueFormat?: F
  blocks?: RawBlockInput[]
  precision?: SinglePrecision
  /**
   * Which time a day click preselects. Default `'current-time'` — the next
   * slot from the clock, on the chosen day. `'day-start'` restores the
   * pre-1.4 behaviour; a literal `'HH:mm'` pins a fixed time. With
   * `precision='minute'` an existing value's own time wins over this.
   */
  defaultTime?: DefaultTime
  /** Fixed trip start — value becomes the trip end (see module docs). */
  rangeAnchor?: FormattedInstant<F>
  config?: Partial<Omit<EngineConfig, 'timeZone'>>
  label?: string
  placeholder?: string
  disabled?: boolean
  disabledReason?: string
  /** Footer bar (selection summary + Clear + Done). Default true. */
  showFooter?: boolean
  /** ⓘ hint next to disabled time slots explaining why. Default true. */
  showSlotHints?: boolean
  /** Custom hint text per disabled reason; unset reasons keep the default. */
  slotHintLabels?: Partial<Record<SlotDisabledReason, string>>
  onIssues?: (issues: BlockParseIssue[]) => void
  onOpenChange?: (open: boolean) => void
  /** Mobile sheet presentation — see `MobilePresentation`. */
  mobile?: MobilePresentation
  mobileBreakpointPx?: number
  className?: string
  /**
   * Per-part class overrides. Tailwind utilities passed here need the `!`
   * modifier to win — see docs/styling-api.md.
   */
  classNames?: PickerClassNames
}

export function SingleDateTimePicker<
  F extends InstantValueFormat = 'epoch-ms',
>({
  timeZone: timeZoneProp,
  value,
  onChange,
  valueFormat = 'epoch-ms' as F,
  blocks,
  precision = 'slots',
  rangeAnchor,
  config,
  label = 'Date & time',
  placeholder = 'Add date & time',
  disabled = false,
  disabledReason,
  showFooter = true,
  showSlotHints = true,
  slotHintLabels,
  onIssues,
  onOpenChange,
  defaultTime = 'current-time',
  mobile,
  mobileBreakpointPx = 768,
  className,
  classNames: classNamesProp,
}: SingleDateTimePickerProps<F>) {
  // Identity-stabilized before it reaches RangeCalendar — an inline object
  // literal would otherwise remount every day cell on each render.
  const classNames = useStableClassNames(classNamesProp)
  const timeZone = resolveTimeZone(timeZoneProp)
  const [open, setOpen] = React.useState(false)
  const [blockedInfo, setBlockedInfo] = React.useState<DayInfo | null>(null)

  // Internals always run on epoch ms; the codec sits at the boundary.
  const instantValue: Instant | null =
    value !== null ? decodeInstant(value, valueFormat) : null
  const anchorInstant: Instant | undefined =
    rangeAnchor !== undefined
      ? decodeInstant(rangeAnchor, valueFormat)
      : undefined

  const engineConfig = React.useMemo<EngineConfig>(
    () => ({ ...singleInstantConfig({ timeZone }), ...config, timeZone }),
    [timeZone, config],
  )

  const picker = useSinglePicker({
    blocks,
    config: engineConfig,
    precision,
    defaultTime,
    rangeAnchor: anchorInstant,
    value: instantValue,
    onChange: (next, meta) => {
      setBlockedInfo(null)
      onChange(next !== null ? encodeInstant(next, valueFormat) : null, meta)
    },
    onBlockedAttempt: setBlockedInfo,
  })

  const { engine, verdict } = picker
  const isMobile = useIsBelowBreakpoint(mobileBreakpointPx)

  // Only the SLOT list earns its own sheet: it is a scroller, and a scroller
  // nested inside the sheet's own scroller is what let a downward swipe
  // dismiss the sheet. `precision='minute'` renders two selects and a toggle
  // — nothing scrolls, so it stays inline whatever `mobile.time` says.
  const timeStep = mobile?.time ?? 'sheet'
  const separateTimeStep =
    isMobile && timeStep !== 'inline' && precision === 'slots'
  const [timeStepOpen, setTimeStepOpen] = React.useState(false)

  const issuesRef = React.useRef(onIssues)
  issuesRef.current = onIssues
  React.useEffect(() => {
    if (engine.issues.length > 0) issuesRef.current?.(engine.issues)
  }, [engine])

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    if (!next) {
      setBlockedInfo(null)
      setTimeStepOpen(false)
    }
    onOpenChange?.(next)
  }

  const valueDay =
    instantValue !== null ? instantToDayKey(instantValue, timeZone) : null

  // Individual callbacks, not the `picker` object — see the note in
  // date-time-range-picker.
  const { selectDay, isDayDisabled, dayStatus, slotsFor } = picker

  // `selectDay` reports whether the click produced a selection — blocked days
  // stay clickable so a tap can explain itself (anti-wipe). Advancing on the
  // click alone would open a time sheet for a day that was never selected.
  const selectDayAndAdvance = React.useCallback(
    (date: Date) => {
      if (selectDay(date) && separateTimeStep) setTimeStepOpen(true)
    },
    [selectDay, separateTimeStep],
  )

  const calendarAdapter = React.useMemo<CalendarPickerAdapter>(
    () => ({
      engine,
      selectDay: selectDayAndAdvance,
      isDayDisabled,
      dayStatus,
      startDay: valueDay,
      endDay: valueDay,
    }),
    [engine, selectDayAndAdvance, isDayDisabled, dayStatus, valueDay],
  )

  // Enumerating a day's slots formats a label per tick; keep it off the
  // render path (the range picker memoizes the same work as `activeSlots`).
  const slots = React.useMemo(
    () => (valueDay !== null ? slotsFor(valueDay) : null),
    [slotsFor, valueDay],
  )

  const invalid = verdict !== null && !verdict.ok
  const violationText =
    verdict !== null && !verdict.ok ? verdict.violations[0]?.message : null

  const trigger = (
    <div className={cx('adp:flex adp:flex-col adp:gap-1', className)}>
      <TriggerField
        label={label}
        instant={instantValue}
        timeZone={timeZone}
        active={open}
        invalid={invalid}
        disabled={disabled}
        disabledReason={disabledReason}
        placeholder={placeholder}
        onClick={() => !disabled && !open && handleOpenChange(true)}
        field='date'
        classNames={classNames}
      />
      {disabled && disabledReason && (
        <p className='adp:text-xs adp:text-bdp-muted-foreground'>
          {disabledReason}
        </p>
      )}
    </div>
  )

  // One description of the slot list, rendered two ways: as a labelled panel
  // beside the calendar, and as the whole body of the time sheet.
  const slotListProps =
    valueDay !== null && slots !== null
      ? {
          slots,
          dayKey: valueDay,
          selected: instantValue,
          onSelect: picker.setTime,
          showHints: showSlotHints,
          hintLabels: slotHintLabels,
          classNames,
        }
      : null

  const timePanel =
    precision === 'minute' ? (
      <div>
        <p className='adp:mb-1.5 adp:text-xs adp:font-semibold adp:text-bdp-muted-foreground'>
          Time
        </p>
        <MinuteTimeField
          day={valueDay}
          value={instantValue}
          timeZone={timeZone}
          onChange={picker.setTime}
          classNames={classNames}
        />
      </div>
    ) : slotListProps ? (
      <div className={cx(!isMobile && 'adp:w-44 adp:shrink-0')}>
        <p className='adp:mb-1.5 adp:text-xs adp:font-semibold adp:text-bdp-muted-foreground'>
          Time
        </p>
        <TimeSlotList
          {...slotListProps}
          className={isMobile ? 'adp:max-h-48' : undefined}
        />
      </div>
    ) : null

  const footer = showFooter ? (
    <div
      className={cx(
        PART.footer,
        'adp:flex adp:shrink-0 adp:items-center adp:justify-between adp:gap-3 adp:bw-hairline-t adp:border-bdp-border-muted adp:sheet-gutter adp:py-3',
        classNames?.footer,
      )}
    >
      <p
        className={cx(
          PART.footerSummary,
          'adp:min-w-0 adp:truncate adp:text-xs adp:font-semibold adp:text-bdp-foreground',
          classNames?.footerSummary,
        )}
      >
        {instantValue !== null
          ? formatDayTimeLabel(instantValue, timeZone)
          : 'Select a date'}
      </p>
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

  // One row: the chosen date and, when the time is its own step, the time.
  // Tapping the time goes straight there — the reason the summary exists.
  const summaryEndpoints: SummaryEndpoint[] = [
    {
      instant: instantValue,
      active: timeStepOpen ? 'time' : 'date',
      onEditDate: () => setTimeStepOpen(false),
      onEditTime: separateTimeStep ? () => setTimeStepOpen(true) : undefined,
      timeUnavailableReason:
        valueDay === null ? 'Choose a date first' : undefined,
    },
  ]

  const timeStepConfig: SheetStep | undefined =
    separateTimeStep && slotListProps
      ? {
          title: 'Time',
          open: timeStepOpen,
          onOpenChange: setTimeStepOpen,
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
      {violationText && (
        <p className='adp:rounded-bdp-sm adp:bg-bdp-red-pale adp:px-3 adp:py-2 adp:text-xs adp:text-bdp-foreground'>
          {violationText}
        </p>
      )}
    </>
  )

  return (
    <PickerShell
      open={open}
      onOpenChange={handleOpenChange}
      isMobile={isMobile}
      title={label}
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
    >
      {isMobile ? (
        <>
          {/* Pinned above the scroll region, not repeated inside every
              month — see CalendarWeekdayHeader. */}
          <CalendarWeekdayHeader classNames={classNames} />
          {/* The single scroll region of this sheet — see picker-shell. */}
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
              {!separateTimeStep && timePanel}
            </div>
          </div>
          {footer}
        </>
      ) : (
        <div className='adp:flex adp:flex-col adp:gap-3'>
          <div className='adp:flex adp:gap-5'>
            <RangeCalendar
              adapter={calendarAdapter}
              numberOfMonths={1}
              classNames={classNames}
            />
            {timePanel}
          </div>
          {notices}
          {footer}
        </div>
      )}
    </PickerShell>
  )
}
