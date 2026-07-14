'use client'

/**
 * One date + one time. `precision='slots'` shows the 30-min slot column;
 * `precision='minute'` shows hour/minute selects (exact-minute entry).
 *
 * With `rangeAnchor` (a fixed trip start), the value is a trip END —
 * days/slots clamp to the availability after the anchor and the verdict is
 * full trip validity. Without it, the value is a standalone instant gated
 * by the window and blocks only.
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
  singleInstantConfig,
} from '../core/types'
import { formatDayTimeLabel } from '../core/zoned-day'
import { SinglePrecision, useSinglePicker } from '../react/use-single-picker'
import { useIsBelowBreakpoint } from '../react/use-media-breakpoint'
import { cx } from './cx'
import { DayReasonHint } from './day-reason-hint'
import { MinuteTimeField } from './minute-time-field'
import { CalendarPickerAdapter, RangeCalendar } from './range-calendar'
import { PickerShell } from './picker-shell'
import { TimeSlotList } from './time-slot-list'
import { TriggerField } from './trigger-field'

export interface SingleDateTimePickerProps {
  timeZone: string
  value: Instant | null
  onChange: (value: Instant | null, meta: { verdict: Verdict | null }) => void
  blocks?: RawBlockInput[]
  precision?: SinglePrecision
  /** Fixed trip start — value becomes the trip end (see module docs). */
  rangeAnchor?: Instant
  config?: Partial<Omit<EngineConfig, 'timeZone'>>
  label?: string
  placeholder?: string
  disabled?: boolean
  disabledReason?: string
  onIssues?: (issues: BlockParseIssue[]) => void
  onOpenChange?: (open: boolean) => void
  mobileBreakpointPx?: number
  className?: string
}

export function SingleDateTimePicker({
  timeZone,
  value,
  onChange,
  blocks,
  precision = 'slots',
  rangeAnchor,
  config,
  label = 'Date & time',
  placeholder = 'Add date & time',
  disabled = false,
  disabledReason,
  onIssues,
  onOpenChange,
  mobileBreakpointPx = 768,
  className,
}: SingleDateTimePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [blockedInfo, setBlockedInfo] = React.useState<DayInfo | null>(null)

  const engineConfig = React.useMemo<EngineConfig>(
    () => ({ ...singleInstantConfig({ timeZone }), ...config, timeZone }),
    [timeZone, config],
  )

  const picker = useSinglePicker({
    blocks,
    config: engineConfig,
    precision,
    rangeAnchor,
    value,
    onChange: (next, meta) => {
      setBlockedInfo(null)
      onChange(next, meta)
    },
    onBlockedAttempt: setBlockedInfo,
  })

  const { engine, verdict } = picker
  const isMobile = useIsBelowBreakpoint(mobileBreakpointPx)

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

  const valueDay = value !== null ? instantToDayKey(value, timeZone) : null

  const calendarAdapter = React.useMemo<CalendarPickerAdapter>(
    () => ({
      engine,
      selectDay: picker.selectDay,
      isDayDisabled: picker.isDayDisabled,
      dayStatus: picker.dayStatus,
      startDay: valueDay,
      endDay: valueDay,
    }),
    [engine, picker, valueDay],
  )

  const invalid = verdict !== null && !verdict.ok
  const violationText =
    verdict !== null && !verdict.ok ? verdict.violations[0]?.message : null

  const trigger = (
    <div className={cx('flex flex-col gap-1', className)}>
      <TriggerField
        label={label}
        instant={value}
        timeZone={timeZone}
        active={open}
        invalid={invalid}
        disabled={disabled}
        disabledReason={disabledReason}
        placeholder={placeholder}
        onClick={() => !disabled && !open && handleOpenChange(true)}
      />
      {disabled && disabledReason && (
        <p className='text-xs text-bdp-muted-foreground'>{disabledReason}</p>
      )}
    </div>
  )

  const timePanel =
    precision === 'minute' ? (
      <div>
        <p className='mb-1.5 text-xs font-semibold text-bdp-muted-foreground'>
          Time
        </p>
        <MinuteTimeField
          day={valueDay}
          value={value}
          timeZone={timeZone}
          onChange={picker.setTime}
        />
      </div>
    ) : valueDay !== null ? (
      <div className={cx(!isMobile && 'w-44 shrink-0')}>
        <p className='mb-1.5 text-xs font-semibold text-bdp-muted-foreground'>
          Time
        </p>
        <TimeSlotList
          slots={picker.slotsFor(valueDay)}
          selected={value}
          onSelect={picker.setTime}
          className={isMobile ? 'max-h-48' : undefined}
        />
      </div>
    ) : null

  const footer = (
    <div className='flex items-center justify-between gap-3 border-t bdp-bw-hairline border-bdp-border-muted px-4 py-3'>
      <p className='min-w-0 truncate text-xs font-semibold text-bdp-foreground'>
        {value !== null ? formatDayTimeLabel(value, timeZone) : 'Select a date'}
      </p>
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

  const notices = (
    <>
      {blockedInfo && (
        <DayReasonHint
          info={blockedInfo}
          timeZone={timeZone}
          onDismiss={() => setBlockedInfo(null)}
        />
      )}
      {violationText && (
        <p className='rounded-bdp-sm bg-bdp-red-pale px-3 py-2 text-xs text-bdp-foreground'>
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
      trigger={trigger}
      contentClassName={isMobile ? undefined : 'p-4'}
    >
      {isMobile ? (
        <>
          <div className='flex-1 overflow-y-auto px-4 pb-2 pt-3'>
            <RangeCalendar adapter={calendarAdapter} numberOfMonths={1} />
            <div className='mt-3 flex flex-col gap-2'>
              {notices}
              {timePanel}
            </div>
          </div>
          {footer}
        </>
      ) : (
        <div className='flex flex-col gap-3'>
          <div className='flex gap-5'>
            <RangeCalendar adapter={calendarAdapter} numberOfMonths={1} />
            {timePanel}
          </div>
          {notices}
          {footer}
        </div>
      )}
    </PickerShell>
  )
}
