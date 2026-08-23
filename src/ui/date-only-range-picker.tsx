'use client'

/**
 * Date range without times (e.g. a list filter). Values are `DayKey`
 * strings by default; `valueFormat` switches the wire format. Interpret
 * the range as whole days at the boundary (`dayStart` / `endOfDay`).
 */
import * as React from 'react'

import { DayInfo, Instant, RawBlockInput, SelectionWindow } from '../core/types'
import {
  DayValueFormat,
  FormattedDay,
  decodeDay,
  encodeDay,
} from '../core/value-format'
import { dayStart, resolveTimeZone } from '../core/zoned-day'
import { DayRangeValue, useDateRangeSelect } from '../react/use-date-select'
import { useIsBelowBreakpoint } from '../react/use-media-breakpoint'
import { PART, PickerClassNames, useStableClassNames } from './class-names'
import { cx } from './cx'
import { DayReasonHint } from './day-reason-hint'
import {
  CalendarPickerAdapter,
  CalendarWeekdayHeader,
  RangeCalendar,
} from './range-calendar'
import {
  MobileDatePresentation,
  PickerShell,
  resolveSheetPresentation,
} from './picker-shell'
import { TriggerField } from './trigger-field'

/** `DayRangeValue` in the consumer's wire format. */
export interface DayRangeValueOf<F extends DayValueFormat> {
  from: FormattedDay<F> | null
  to: FormattedDay<F> | null
}

export interface DateOnlyRangePickerProps<
  F extends DayValueFormat = 'day-key',
> {
  /** IANA display zone; omit to use the viewer's browser zone. */
  timeZone?: string
  value: DayRangeValueOf<F>
  onChange: (value: DayRangeValueOf<F>, meta: { complete: boolean }) => void
  /**
   * Wire format of `value`/`onChange`: 'day-key' ('yyyy-MM-dd', default),
   * 'epoch-ms', 'epoch-seconds', or 'iso'. Instant formats encode each
   * day's start in `timeZone`.
   */
  valueFormat?: F
  window?: SelectionWindow
  blocks?: RawBlockInput[]
  now?: Instant
  labels?: { from?: string; to?: string }
  disabled?: boolean
  disabledReason?: string
  /** Footer bar (range summary + Clear + Done). Default true. */
  showFooter?: boolean
  /** Mobile sheet presentation — see `MobileDatePresentation`. */
  mobile?: MobileDatePresentation
  mobileBreakpointPx?: number
  tabletBreakpointPx?: number
  className?: string
  /**
   * Per-part class overrides. Tailwind utilities passed here need the `!`
   * modifier to win — see docs/styling-api.md.
   */
  classNames?: PickerClassNames
}

export function DateOnlyRangePicker<F extends DayValueFormat = 'day-key'>({
  timeZone: timeZoneProp,
  value,
  onChange,
  valueFormat = 'day-key' as F,
  window: selectionWindow,
  blocks,
  now,
  labels,
  disabled = false,
  disabledReason,
  showFooter = true,
  mobile,
  mobileBreakpointPx = 768,
  tabletBreakpointPx = 1024,
  className,
  classNames: classNamesProp,
}: DateOnlyRangePickerProps<F>) {
  // Identity-stabilized before it reaches RangeCalendar — an inline object
  // literal would otherwise remount every day cell on each render.
  const classNames = useStableClassNames(classNamesProp)
  const timeZone = resolveTimeZone(timeZoneProp)
  const [open, setOpen] = React.useState(false)
  const [blockedInfo, setBlockedInfo] = React.useState<DayInfo | null>(null)
  const isMobile = useIsBelowBreakpoint(mobileBreakpointPx)
  const isNarrow = useIsBelowBreakpoint(tabletBreakpointPx)

  // Internals always run on DayKey strings; the codec sits at the boundary.
  const rangeValue: DayRangeValue = {
    from:
      value.from !== null ? decodeDay(value.from, valueFormat, timeZone) : null,
    to: value.to !== null ? decodeDay(value.to, valueFormat, timeZone) : null,
  }

  const picker = useDateRangeSelect({
    timeZone,
    blocks,
    window: selectionWindow,
    now,
    value: rangeValue,
    onChange: (next, meta) => {
      setBlockedInfo(null)
      onChange(
        {
          from:
            next.from !== null
              ? encodeDay(next.from, valueFormat, timeZone)
              : null,
          to:
            next.to !== null ? encodeDay(next.to, valueFormat, timeZone) : null,
        },
        meta,
      )
    },
    onBlockedAttempt: setBlockedInfo,
  })

  const { engine } = picker

  // Individual callbacks, not the `picker` object — see the note in
  // date-time-range-picker.
  const { selectDay, isDayDisabled, dayStatus } = picker

  const calendarAdapter = React.useMemo<CalendarPickerAdapter>(
    () => ({
      engine,
      selectDay,
      isDayDisabled,
      dayStatus,
      startDay: rangeValue.from,
      endDay: rangeValue.to,
    }),
    [
      engine,
      selectDay,
      isDayDisabled,
      dayStatus,
      rangeValue.from,
      rangeValue.to,
    ],
  )

  const trigger = (
    <div className={cx('adp:flex adp:flex-col adp:gap-1', className)}>
      {/* Stacked below `mobileBreakpointPx` — see date-time-range-picker:
          two 146px fields cannot hold a formatted date. */}
      <div
        className={cx(
          isMobile
            ? 'adp:flex adp:flex-col adp:gap-2'
            : 'adp:grid adp:grid-cols-2 adp:gap-2',
        )}
      >
        <TriggerField
          label={labels?.from ?? 'From'}
          instant={
            rangeValue.from !== null
              ? dayStart(rangeValue.from, timeZone)
              : null
          }
          timeZone={timeZone}
          displayMode='date'
          active={open && rangeValue.from === null}
          disabled={disabled}
          disabledReason={disabledReason}
          placeholder='Start date'
          onClick={() => !disabled && setOpen(true)}
          field='from'
          classNames={classNames}
        />
        <TriggerField
          label={labels?.to ?? 'To'}
          instant={
            rangeValue.to !== null ? dayStart(rangeValue.to, timeZone) : null
          }
          timeZone={timeZone}
          displayMode='date'
          active={open && rangeValue.from !== null && rangeValue.to === null}
          disabled={disabled}
          disabledReason={disabledReason}
          placeholder='End date'
          onClick={() => !disabled && setOpen(true)}
          field='to'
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

  // One derivation feeds both the footer copy and `data-phase`. Computing them
  // separately is how the two drift apart. Vocabulary matches
  // DateTimeRangePicker's PickerPhase so a consumer can write one rule for
  // both range pickers.
  const phase =
    rangeValue.from === null
      ? 'pick-start'
      : rangeValue.to === null
        ? 'pick-end'
        : 'complete'

  const footer = showFooter ? (
    <div
      className={cx(
        PART.footer,
        'adp:flex adp:shrink-0 adp:items-center adp:justify-between adp:bw-hairline-t adp:border-bdp-border-muted adp:sheet-gutter adp:py-3',
        classNames?.footer,
      )}
    >
      <p
        className={cx(
          PART.footerSummary,
          'adp:text-xs adp:font-semibold adp:text-bdp-foreground',
          classNames?.footerSummary,
        )}
      >
        {phase === 'pick-start'
          ? 'Select a start date'
          : phase === 'pick-end'
            ? 'Select an end date'
            : `${rangeValue.from} → ${rangeValue.to}`}
      </p>
      <div className='adp:flex adp:items-center adp:gap-2'>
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
          onClick={() => setOpen(false)}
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

  return (
    <PickerShell
      open={open}
      onOpenChange={setOpen}
      isMobile={isMobile}
      title={
        phase === 'pick-start'
          ? `${labels?.from ?? 'From'} date`
          : phase === 'pick-end'
            ? `${labels?.to ?? 'To'} date`
            : 'Dates'
      }
      trigger={trigger}
      presentation={resolveSheetPresentation(mobile?.fullScreen, mobile?.date)}
      contentClassName={isMobile ? undefined : 'adp:p-4'}
      classNames={classNames}
      phase={phase}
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
            {blockedInfo && (
              /* The gutter insets the callout BOX, so it wraps the hint
                 rather than padding inside its own border. */
              <div className='adp:sheet-gutter'>
                <DayReasonHint
                  info={blockedInfo}
                  timeZone={timeZone}
                  onDismiss={() => setBlockedInfo(null)}
                  className={classNames?.hint}
                />
              </div>
            )}
          </div>
          {footer}
        </>
      ) : (
        <div className='adp:flex adp:flex-col adp:gap-3'>
          <RangeCalendar
            adapter={calendarAdapter}
            numberOfMonths={isNarrow ? 1 : 2}
            classNames={classNames}
          />
          {blockedInfo && (
            <DayReasonHint
              info={blockedInfo}
              timeZone={timeZone}
              onDismiss={() => setBlockedInfo(null)}
              className={classNames?.hint}
            />
          )}
          {footer}
        </div>
      )}
    </PickerShell>
  )
}
