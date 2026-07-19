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
import { SinglePrecision, useSinglePicker } from '../react/use-single-picker'
import { useIsBelowBreakpoint } from '../react/use-media-breakpoint'
import { cx } from './cx'
import { DayReasonHint } from './day-reason-hint'
import { MinuteTimeField } from './minute-time-field'
import { CalendarPickerAdapter, RangeCalendar } from './range-calendar'
import { PickerShell } from './picker-shell'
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
  mobileBreakpointPx?: number
  className?: string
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
  mobileBreakpointPx = 768,
  className,
}: SingleDateTimePickerProps<F>) {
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

  const valueDay =
    instantValue !== null ? instantToDayKey(instantValue, timeZone) : null

  // Individual callbacks, not the `picker` object — see the note in
  // booking-date-time-picker.
  const { selectDay, isDayDisabled, dayStatus, slotsFor } = picker

  const calendarAdapter = React.useMemo<CalendarPickerAdapter>(
    () => ({
      engine,
      selectDay,
      isDayDisabled,
      dayStatus,
      startDay: valueDay,
      endDay: valueDay,
    }),
    [engine, selectDay, isDayDisabled, dayStatus, valueDay],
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
    <div className={cx('flex flex-col gap-1', className)}>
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
          value={instantValue}
          timeZone={timeZone}
          onChange={picker.setTime}
        />
      </div>
    ) : valueDay !== null && slots !== null ? (
      <div className={cx(!isMobile && 'w-44 shrink-0')}>
        <p className='mb-1.5 text-xs font-semibold text-bdp-muted-foreground'>
          Time
        </p>
        <TimeSlotList
          slots={slots}
          dayKey={valueDay}
          selected={instantValue}
          onSelect={picker.setTime}
          showHints={showSlotHints}
          hintLabels={slotHintLabels}
          className={isMobile ? 'max-h-48' : undefined}
        />
      </div>
    ) : null

  const footer = showFooter ? (
    <div className='flex items-center justify-between gap-3 bdp-bw-hairline-t border-bdp-border-muted px-4 py-3'>
      <p className='min-w-0 truncate text-xs font-semibold text-bdp-foreground'>
        {instantValue !== null
          ? formatDayTimeLabel(instantValue, timeZone)
          : 'Select a date'}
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
  ) : null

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
