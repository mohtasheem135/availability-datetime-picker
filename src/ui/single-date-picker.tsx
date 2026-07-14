'use client'

/**
 * One date, no time (e.g. a maintenance date). Values are `DayKey` strings;
 * past/future bounds come from `window` (see `SelectionWindow`).
 */
import * as React from 'react'

import { DayInfo, Instant, RawBlockInput, SelectionWindow } from '../core/types'
import { dayStart, formatDayLabel } from '../core/zoned-day'
import { DayValue, useSingleDateSelect } from '../react/use-date-select'
import { useIsBelowBreakpoint } from '../react/use-media-breakpoint'
import { cx } from './cx'
import { DayReasonHint } from './day-reason-hint'
import { CalendarPickerAdapter, RangeCalendar } from './range-calendar'
import { PickerShell } from './picker-shell'
import { TriggerField } from './trigger-field'

export interface SingleDatePickerProps {
  timeZone: string
  value: DayValue
  onChange: (value: DayValue) => void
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
  mobileBreakpointPx?: number
  className?: string
}

export function SingleDatePicker({
  timeZone,
  value,
  onChange,
  window: selectionWindow,
  blocks,
  now,
  label = 'Date',
  placeholder = 'Select date',
  disabled = false,
  disabledReason,
  error,
  mobileBreakpointPx = 768,
  className,
}: SingleDatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [blockedInfo, setBlockedInfo] = React.useState<DayInfo | null>(null)
  const isMobile = useIsBelowBreakpoint(mobileBreakpointPx)

  const picker = useSingleDateSelect({
    timeZone,
    blocks,
    window: selectionWindow,
    now,
    value,
    onChange: next => {
      setBlockedInfo(null)
      onChange(next)
      setOpen(false)
    },
    onBlockedAttempt: setBlockedInfo,
  })

  const { engine } = picker

  const calendarAdapter = React.useMemo<CalendarPickerAdapter>(
    () => ({
      engine,
      selectDay: picker.selectDay,
      isDayDisabled: picker.isDayDisabled,
      dayStatus: picker.dayStatus,
      startDay: value,
      endDay: value,
    }),
    [engine, picker, value],
  )

  const trigger = (
    <div className={cx('flex flex-col gap-1', className)}>
      <TriggerField
        label={label}
        instant={value !== null ? dayStart(value, timeZone) : null}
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
        <div className='flex items-center justify-between border-t bdp-bw-hairline border-bdp-border-muted pt-2'>
          <p className='text-xs font-semibold text-bdp-foreground'>
            {value !== null
              ? formatDayLabel(dayStart(value, timeZone), timeZone)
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
