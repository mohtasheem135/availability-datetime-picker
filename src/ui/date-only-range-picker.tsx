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
import { cx } from './cx'
import { DayReasonHint } from './day-reason-hint'
import { CalendarPickerAdapter, RangeCalendar } from './range-calendar'
import { PickerShell } from './picker-shell'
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
  mobileBreakpointPx?: number
  tabletBreakpointPx?: number
  className?: string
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
  mobileBreakpointPx = 768,
  tabletBreakpointPx = 1024,
  className,
}: DateOnlyRangePickerProps<F>) {
  const timeZone = resolveTimeZone(timeZoneProp)
  const [open, setOpen] = React.useState(false)
  const [blockedInfo, setBlockedInfo] = React.useState<DayInfo | null>(null)
  const isMobile = useIsBelowBreakpoint(mobileBreakpointPx)
  const isNarrow = useIsBelowBreakpoint(tabletBreakpointPx)

  // Internals always run on DayKey strings; the codec sits at the boundary.
  const rangeValue: DayRangeValue = {
    from: value.from !== null ? decodeDay(value.from, valueFormat, timeZone) : null,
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
          to: next.to !== null ? encodeDay(next.to, valueFormat, timeZone) : null,
        },
        meta,
      )
    },
    onBlockedAttempt: setBlockedInfo,
  })

  const { engine } = picker

  // Individual callbacks, not the `picker` object — see the note in
  // booking-date-time-picker.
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
    [engine, selectDay, isDayDisabled, dayStatus, rangeValue.from, rangeValue.to],
  )

  const trigger = (
    <div className={cx('flex flex-col gap-1', className)}>
      <div className='grid grid-cols-2 gap-2'>
        <TriggerField
          label={labels?.from ?? 'From'}
          instant={
            rangeValue.from !== null ? dayStart(rangeValue.from, timeZone) : null
          }
          timeZone={timeZone}
          displayMode='date'
          active={open && rangeValue.from === null}
          disabled={disabled}
          disabledReason={disabledReason}
          placeholder='Start date'
          onClick={() => !disabled && setOpen(true)}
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
        />
      </div>
      {disabled && disabledReason && (
        <p className='text-xs text-bdp-muted-foreground'>{disabledReason}</p>
      )}
    </div>
  )

  const footer = showFooter ? (
    <div className='flex items-center justify-between bdp-bw-hairline-t border-bdp-border-muted px-4 py-3'>
      <p className='text-xs font-semibold text-bdp-foreground'>
        {rangeValue.from === null
          ? 'Select a start date'
          : rangeValue.to === null
            ? 'Select an end date'
            : `${rangeValue.from} → ${rangeValue.to}`}
      </p>
      <div className='flex items-center gap-2'>
        <button
          type='button'
          onClick={picker.clear}
          className='rounded-bdp-sm px-3 py-1.5 text-xs font-semibold text-bdp-muted-foreground hover:text-bdp-foreground'
        >
          Clear
        </button>
        <button
          type='button'
          onClick={() => setOpen(false)}
          className='rounded-bdp-sm bg-bdp-primary px-4 py-1.5 text-xs font-bold text-white hover:bg-bdp-primary-dark'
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
      trigger={trigger}
      contentClassName={isMobile ? undefined : 'p-4'}
    >
      {isMobile ? (
        <>
          <div className='flex-1 overflow-y-auto px-4 pb-2 pt-3'>
            <RangeCalendar adapter={calendarAdapter} numberOfMonths={1} />
            {blockedInfo && (
              <DayReasonHint
                info={blockedInfo}
                timeZone={timeZone}
                onDismiss={() => setBlockedInfo(null)}
                className='mt-2'
              />
            )}
          </div>
          {footer}
        </>
      ) : (
        <div className='flex flex-col gap-3'>
          <RangeCalendar
            adapter={calendarAdapter}
            numberOfMonths={isNarrow ? 1 : 2}
          />
          {blockedInfo && (
            <DayReasonHint
              info={blockedInfo}
              timeZone={timeZone}
              onDismiss={() => setBlockedInfo(null)}
            />
          )}
          {footer}
        </div>
      )}
    </PickerShell>
  )
}
