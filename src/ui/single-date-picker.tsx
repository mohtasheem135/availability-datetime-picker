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
import { cx } from './cx'
import { DayReasonHint } from './day-reason-hint'
import { CalendarPickerAdapter, RangeCalendar } from './range-calendar'
import { PickerShell } from './picker-shell'
import { TriggerField } from './trigger-field'

export interface SingleDatePickerProps<
  F extends DayValueFormat = 'day-key',
> {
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
  mobileBreakpointPx?: number
  className?: string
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
  mobileBreakpointPx = 768,
  className,
}: SingleDatePickerProps<F>) {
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
  // booking-date-time-picker.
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
    <div className={cx('flex flex-col gap-1', className)}>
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
      />
      {error && <p className='text-xs text-bdp-destructive'>{error}</p>}
      {disabled && disabledReason && (
        <p className='text-xs text-bdp-muted-foreground'>{disabledReason}</p>
      )}
    </div>
  )

  const body = (
    <>
      <RangeCalendar adapter={calendarAdapter} numberOfMonths={1} />
      <div className='mt-2 flex flex-col gap-2'>
        {blockedInfo && (
          <DayReasonHint
            info={blockedInfo}
            timeZone={timeZone}
            onDismiss={() => setBlockedInfo(null)}
          />
        )}
        {showFooter && (
          <div className='flex items-center justify-between bdp-bw-hairline-t border-bdp-border-muted pt-2'>
            <p className='text-xs font-semibold text-bdp-foreground'>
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
              className='rounded-bdp-sm px-2 py-1 text-xs font-semibold text-bdp-muted-foreground hover:text-bdp-foreground'
            >
              Clear
            </button>
          </div>
        )}
      </div>
    </>
  )

  return (
    <PickerShell
      open={open}
      onOpenChange={setOpen}
      isMobile={isMobile}
      trigger={trigger}
      contentClassName={isMobile ? undefined : 'p-4'}
    >
      {isMobile ? (
        <div className='flex-1 overflow-y-auto px-4 pb-4 pt-3'>{body}</div>
      ) : (
        body
      )}
    </PickerShell>
  )
}
