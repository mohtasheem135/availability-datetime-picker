'use client'

/**
 * Date range without times (e.g. a list filter). Values are `DayKey`
 * strings; interpret the range as whole days at the boundary (`dayStart` /
 * `endOfDay`).
 */
import * as React from 'react'

import { DayInfo, Instant, RawBlockInput, SelectionWindow } from '../core/types'
import { dayStart } from '../core/zoned-day'
import { DayRangeValue, useDateRangeSelect } from '../react/use-date-select'
import { useIsBelowBreakpoint } from '../react/use-media-breakpoint'
import { cx } from './cx'
import { DayReasonHint } from './day-reason-hint'
import { CalendarPickerAdapter, RangeCalendar } from './range-calendar'
import { PickerShell } from './picker-shell'
import { TriggerField } from './trigger-field'

export interface DateOnlyRangePickerProps {
  timeZone: string
  value: DayRangeValue
  onChange: (value: DayRangeValue, meta: { complete: boolean }) => void
  window?: SelectionWindow
  blocks?: RawBlockInput[]
  now?: Instant
  labels?: { from?: string; to?: string }
  disabled?: boolean
  disabledReason?: string
  mobileBreakpointPx?: number
  tabletBreakpointPx?: number
  className?: string
}

export function DateOnlyRangePicker({
  timeZone,
  value,
  onChange,
  window: selectionWindow,
  blocks,
  now,
  labels,
  disabled = false,
  disabledReason,
  mobileBreakpointPx = 768,
  tabletBreakpointPx = 1024,
  className,
}: DateOnlyRangePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [blockedInfo, setBlockedInfo] = React.useState<DayInfo | null>(null)
  const isMobile = useIsBelowBreakpoint(mobileBreakpointPx)
  const isNarrow = useIsBelowBreakpoint(tabletBreakpointPx)

  const picker = useDateRangeSelect({
    timeZone,
    blocks,
    window: selectionWindow,
    now,
    value,
    onChange: (next, meta) => {
      setBlockedInfo(null)
      onChange(next, meta)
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
      startDay: value.from,
      endDay: value.to,
    }),
    [engine, picker, value.from, value.to],
  )

  const trigger = (
    <div className={cx('flex flex-col gap-1', className)}>
      <div className='grid grid-cols-2 gap-2'>
        <TriggerField
          label={labels?.from ?? 'From'}
          instant={value.from !== null ? dayStart(value.from, timeZone) : null}
          timeZone={timeZone}
          displayMode='date'
          active={open && value.from === null}
          disabled={disabled}
          disabledReason={disabledReason}
          placeholder='Start date'
          onClick={() => !disabled && setOpen(true)}
        />
        <TriggerField
          label={labels?.to ?? 'To'}
          instant={value.to !== null ? dayStart(value.to, timeZone) : null}
          timeZone={timeZone}
          displayMode='date'
          active={open && value.from !== null && value.to === null}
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

  const footer = (
    <div className='flex items-center justify-between border-t bdp-bw-hairline border-bdp-border-muted px-4 py-3'>
      <p className='text-xs font-semibold text-bdp-foreground'>
        {value.from === null
          ? 'Select a start date'
          : value.to === null
            ? 'Select an end date'
            : `${value.from} → ${value.to}`}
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
