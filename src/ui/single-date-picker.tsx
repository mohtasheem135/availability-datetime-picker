'use client'

/**
 * One date, no time (e.g. a maintenance date). Values are `DayKey` strings
 * by default; `valueFormat` switches the wire format (epoch ms/seconds,
 * ISO) — internals stay day-key/instant either way. Past/future bounds
 * come from `window` (see `SelectionWindow`).
 */
import * as React from 'react'

import { DayInfo, Instant, RawBlockInput, SelectionWindow } from '../core/types'
import {
  DayValueFormat,
  FormattedDay,
  decodeDay,
  encodeDay,
} from '../core/value-format'
import { dayStart, formatDayLabel, resolveTimeZone } from '../core/zoned-day'
import { useSingleDateSelect } from '../react/use-date-select'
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

export interface SingleDatePickerProps<F extends DayValueFormat = 'day-key'> {
  /** IANA display zone; omit to use the viewer's browser zone. */
  timeZone?: string
  value: FormattedDay<F> | null
  onChange: (value: FormattedDay<F> | null) => void
  /**
   * Wire format of `value`/`onChange`: 'day-key' ('yyyy-MM-dd', default),
   * 'epoch-ms', 'epoch-seconds', or 'iso'. Instant formats encode the
   * day's start in `timeZone`.
   */
  valueFormat?: F
  /** Selectable bounds — e.g. `{ max: endOfDay(todayKey, zone) }`. */
  window?: SelectionWindow
  blocks?: RawBlockInput[]
  now?: Instant
  label?: string
  placeholder?: string
  disabled?: boolean
  disabledReason?: string
  /** Form-level error line under the trigger. */
  error?: string
  /** Footer bar (selected-date summary + Clear). Default true. */
  showFooter?: boolean
  /** Mobile sheet presentation — see `MobileDatePresentation`. */
  mobile?: MobileDatePresentation
  mobileBreakpointPx?: number
  className?: string
  /**
   * Per-part class overrides. Tailwind utilities passed here need the `!`
   * modifier to win — see docs/styling-api.md.
   */
  classNames?: PickerClassNames
}

export function SingleDatePicker<F extends DayValueFormat = 'day-key'>({
  timeZone: timeZoneProp,
  value,
  onChange,
  valueFormat = 'day-key' as F,
  window: selectionWindow,
  blocks,
  now,
  label = 'Date',
  placeholder = 'Select date',
  disabled = false,
  disabledReason,
  error,
  showFooter = true,
  mobile,
  mobileBreakpointPx = 768,
  className,
  classNames: classNamesProp,
}: SingleDatePickerProps<F>) {
  // Identity-stabilized before it reaches RangeCalendar — an inline object
  // literal would otherwise remount every day cell on each render.
  const classNames = useStableClassNames(classNamesProp)
  const timeZone = resolveTimeZone(timeZoneProp)
  const [open, setOpen] = React.useState(false)
  const [blockedInfo, setBlockedInfo] = React.useState<DayInfo | null>(null)
  const isMobile = useIsBelowBreakpoint(mobileBreakpointPx)

  // Internals always run on DayKey strings; the codec sits at the boundary.
  const dayValue =
    value !== null ? decodeDay(value, valueFormat, timeZone) : null

  const picker = useSingleDateSelect({
    timeZone,
    blocks,
    window: selectionWindow,
    now,
    value: dayValue,
    onChange: next => {
      setBlockedInfo(null)
      onChange(next !== null ? encodeDay(next, valueFormat, timeZone) : null)
      setOpen(false)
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
      startDay: dayValue,
      endDay: dayValue,
    }),
    [engine, selectDay, isDayDisabled, dayStatus, dayValue],
  )

  const trigger = (
    <div className={cx('adp:flex adp:flex-col adp:gap-1', className)}>
      <TriggerField
        label={label}
        instant={dayValue !== null ? dayStart(dayValue, timeZone) : null}
        timeZone={timeZone}
        displayMode='date'
        active={open}
        invalid={!!error}
        disabled={disabled}
        disabledReason={disabledReason}
        placeholder={placeholder}
        onClick={() => !disabled && setOpen(true)}
        field='date'
        classNames={classNames}
      />
      {error && <p className='adp:text-xs adp:text-bdp-destructive'>{error}</p>}
      {disabled && disabledReason && (
        <p className='adp:text-xs adp:text-bdp-muted-foreground'>
          {disabledReason}
        </p>
      )}
    </div>
  )

  // Calendar + notices. The footer is deliberately NOT part of this: on mobile
  // it is pinned below the scroll region, and living inside it meant Clear sat
  // ~300px below the fold, reachable only after scrolling past every month.
  const body = (
    <>
      {/* One shared inset for every band in the sheet — `sheet-gutter` yields
          to the calendar on a 320px phone so the day cells keep their 44px
          hit area (styles/theme.css). */}
      <div className={cx(isMobile && 'adp:sheet-gutter')}>
        <RangeCalendar
          adapter={calendarAdapter}
          numberOfMonths={1}
          layout={isMobile ? 'continuous' : 'paged'}
          monthsPerPage={mobile?.months}
          classNames={classNames}
        />
      </div>
      {blockedInfo && (
        <div className={cx(isMobile ? 'adp:sheet-gutter' : 'adp:mt-2')}>
          <DayReasonHint
            info={blockedInfo}
            timeZone={timeZone}
            onDismiss={() => setBlockedInfo(null)}
            className={classNames?.hint}
          />
        </div>
      )}
    </>
  )

  const footer = showFooter ? (
    <div className={cx(!isMobile && 'adp:mt-2')}>
      <div
        className={cx(
          PART.footer,
          'adp:flex adp:shrink-0 adp:items-center adp:justify-between adp:bw-hairline-t adp:border-bdp-border-muted',
          isMobile ? 'adp:sheet-gutter adp:py-3' : 'adp:pt-2',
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
          {dayValue !== null
            ? formatDayLabel(dayStart(dayValue, timeZone), timeZone)
            : 'Select a date'}
        </p>
        <button
          type='button'
          onClick={() => {
            picker.clear()
            setOpen(false)
          }}
          className={cx(
            PART.clearButton,
            'adp:rounded-bdp-sm adp:px-2 adp:py-1 adp:text-xs adp:font-semibold adp:text-bdp-muted-foreground adp:hover:text-bdp-foreground',
            classNames?.clearButton,
          )}
        >
          Clear
        </button>
      </div>
    </div>
  ) : null

  return (
    <PickerShell
      open={open}
      onOpenChange={setOpen}
      isMobile={isMobile}
      title={label}
      trigger={trigger}
      presentation={resolveSheetPresentation(mobile?.fullScreen, mobile?.date)}
      contentClassName={isMobile ? undefined : 'adp:p-4'}
      classNames={classNames}
    >
      {isMobile ? (
        <>
          {/* Pinned above the scroll region, not repeated inside every
              month — see CalendarWeekdayHeader. */}
          <CalendarWeekdayHeader classNames={classNames} />
          {/* The single scroll region of this sheet — see picker-shell. The
              footer sits outside it, pinned. */}
          <div className='adp:flex adp:min-h-0 adp:flex-1 adp:flex-col adp:gap-3 adp:overflow-y-auto adp:overscroll-contain adp:pb-3'>
            {body}
          </div>
          {footer}
        </>
      ) : (
        <>
          {body}
          {footer}
        </>
      )}
    </PickerShell>
  )
}
