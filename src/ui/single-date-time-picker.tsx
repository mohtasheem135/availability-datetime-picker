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
import { PART, PickerClassNames, useStableClassNames } from './class-names'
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
    ) : valueDay !== null && slots !== null ? (
      <div className={cx(!isMobile && 'adp:w-44 adp:shrink-0')}>
        <p className='adp:mb-1.5 adp:text-xs adp:font-semibold adp:text-bdp-muted-foreground'>
          Time
        </p>
        <TimeSlotList
          slots={slots}
          dayKey={valueDay}
          selected={instantValue}
          onSelect={picker.setTime}
          showHints={showSlotHints}
          hintLabels={slotHintLabels}
          className={isMobile ? 'adp:max-h-48' : undefined}
          classNames={classNames}
        />
      </div>
    ) : null

  const footer = showFooter ? (
    <div
      className={cx(
        PART.footer,
        'adp:flex adp:items-center adp:justify-between adp:gap-3 adp:bw-hairline-t adp:border-bdp-border-muted adp:px-4 adp:py-3',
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
      trigger={trigger}
      contentClassName={isMobile ? undefined : 'adp:p-4'}
      classNames={classNames}
    >
      {isMobile ? (
        <>
          <div className='adp:flex-1 adp:overflow-y-auto adp:px-4 adp:pb-2 adp:pt-3'>
            <RangeCalendar
              adapter={calendarAdapter}
              numberOfMonths={1}
              classNames={classNames}
            />
            <div className='adp:mt-3 adp:flex adp:flex-col adp:gap-2'>
              {notices}
              {timePanel}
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
