'use client'

/**
 * DayPicker wrapper. Runs react-day-picker in the resource's time zone, so
 * every rendered day cell is the resource-local calendar day (cases 11/12).
 *
 * Blocked days are NOT react-day-picker `disabled` days: they stay clickable
 * so a tap can explain why the day is unavailable (case 15) — the state
 * machine guarantees the click can never produce a selection.
 */
import * as React from 'react'
import { DayButton, DayPicker } from 'react-day-picker'

import { AvailabilityEngine } from '../core/engine'
import { DayInfo, DayKey, DayStatus } from '../core/types'
import { formatDayTimeLabel } from '../core/zoned-day'
import { dayKeyFromCalendarDate } from '../react/use-booking-picker'
import { cx } from './cx'
import { ChevronIcon } from './icons'

/**
 * What the calendar needs from ANY selection hook (range, single,
 * date-only). All entry components build one of these, so the DayButton
 * flat-class styling is shared untouched across modes.
 */
export interface CalendarPickerAdapter {
  engine: AvailabilityEngine
  selectDay: (date: Date) => void
  isDayDisabled: (date: Date) => boolean
  dayStatus: (date: Date) => DayStatus
  /** Selection endpoints as day keys; single modes set both to the same day. */
  startDay: DayKey | null
  endDay: DayKey | null
}

interface RangeCalendarProps {
  adapter: CalendarPickerAdapter
  numberOfMonths: 1 | 2
}

/** One-line explanation of a day's blocks, e.g. for a native tooltip. */
export function describeDayBlocks(info: DayInfo, timeZone: string): string {
  if (info.blocks.length === 0) return ''
  return info.blocks
    .map(
      b =>
        `${b.label ?? 'Unavailable'}: ${formatDayTimeLabel(b.start, timeZone)} – ${formatDayTimeLabel(b.end, timeZone)}`,
    )
    .join('\n')
}

/**
 * Engine access for the day cells. The `components` object handed to
 * react-day-picker must keep a stable identity: RDP lists `props.components`
 * in its own `useMemo` deps, so a new object means new component *types* and
 * React remounts every day cell (dropping focus). Defining the cells at
 * module scope and passing the engine through context keeps that identity
 * constant for the life of the module, no matter how often the engine
 * rebuilds.
 */
interface DayCellContextValue {
  engine: AvailabilityEngine
  timeZone: string
}
const DayCellContext = React.createContext<DayCellContextValue | null>(null)

function BdpChevron(props: { orientation?: 'left' | 'right' | 'up' | 'down' }) {
  return (
    <ChevronIcon
      direction={props.orientation === 'left' ? 'left' : 'right'}
      size={16}
    />
  )
}

// All day-state styling is applied HERE, directly on the button, so no rule
// can lose a specificity fight against another (e.g. a generic hover
// repainting a selected day white). The idle hover is added only for plain,
// selectable days.
function BdpDayButton(props: React.ComponentProps<typeof DayButton>) {
  const ctx = React.useContext(DayCellContext)
  if (ctx === null) {
    throw new Error('BdpDayButton must render inside a DayCellContext provider')
  }
  const { engine, timeZone } = ctx
  const { day, modifiers: mods, className, ...buttonProps } = props
  const info = engine.dayInfo(dayKeyFromCalendarDate(day.date))
  const reasonTitle =
    mods['blockedDay'] || mods['partialDay']
      ? describeDayBlocks(info, timeZone)
      : undefined

  const isEndpoint = mods['rangeStart'] || mods['rangeEnd']
  const isMuted = mods['pastDay'] || mods['blockedDay'] || mods['unavailable']

  // Exactly ONE rounding treatment per state — conflicting radius utilities
  // on the same element resolve by stylesheet order, not class order, which
  // fragmented the range band into pills.
  const rounding = mods['rangeMiddle']
    ? 'rounded-none'
    : mods['rangeStart'] && !mods['rangeEnd']
      ? 'rounded-bdp-sm rounded-e-none'
      : mods['rangeEnd'] && !mods['rangeStart']
        ? 'rounded-bdp-sm rounded-s-none'
        : 'rounded-bdp-sm'

  return (
    <button
      {...buttonProps}
      type='button'
      title={reasonTitle}
      aria-disabled={mods['unavailable'] || mods['pastDay'] || undefined}
      className={cx(
        className,
        rounding,
        // Idle days only — never competes with selection/blocked styles.
        !isEndpoint &&
          !mods['rangeMiddle'] &&
          !isMuted &&
          'text-bdp-foreground hover:bg-bdp-accent',
        mods['pastDay'] && 'pointer-events-none text-bdp-muted-foreground/40',
        !mods['pastDay'] &&
          mods['unavailable'] &&
          'cursor-not-allowed text-bdp-muted-foreground/40',
        mods['blockedDay'] &&
          'cursor-not-allowed line-through decoration-bdp-muted-foreground/60',
        // bg-bdp-warning, NOT a stock palette name: an unknown class (the old
        // `bg-amber`) is silently dropped by the Tailwind build and the dot
        // never renders.
        mods['partialDay'] &&
          "after:absolute after:right-1 after:top-1 after:size-1.5 after:rounded-full after:bg-bdp-warning after:content-['']",
        mods['rangeMiddle'] && 'bg-bdp-primary-pale',
        isEndpoint && 'bg-bdp-primary font-semibold text-white',
      )}
    />
  )
}

/** Stable for the life of the module — see DayCellContext. */
const DAY_PICKER_COMPONENTS = {
  Chevron: BdpChevron,
  DayButton: BdpDayButton,
}

// Static: every value is a literal. Hoisted because RDP lists
// `props.classNames` in the same `useMemo` that constructs its `DateLib`, so
// an inline object rebuilds the date library and every CalendarDay per render.
// State-dependent colors/hover/rounding live in BdpDayButton, not here — one
// flat class list per button, no cascade conflicts.
const DAY_PICKER_CLASS_NAMES = {
  months: 'relative flex flex-col sm:flex-row gap-6',
  month: 'w-full',
  month_caption: 'relative mx-10 mb-2 flex h-9 items-center justify-center',
  caption_label: 'text-sm font-semibold text-bdp-foreground',
  nav: 'absolute top-0 z-10 flex w-full justify-between',
  button_previous:
    'flex size-9 items-center justify-center rounded-bdp-sm text-bdp-muted-foreground hover:bg-bdp-accent hover:text-bdp-foreground',
  button_next:
    'flex size-9 items-center justify-center rounded-bdp-sm text-bdp-muted-foreground hover:bg-bdp-accent hover:text-bdp-foreground',
  weekday: 'size-9 p-0 text-xs font-medium text-bdp-muted-foreground',
  day: 'group p-0 text-sm',
  day_button:
    'relative flex size-9 items-center justify-center outline-none focus-visible:ring-[3px] focus-visible:ring-bdp-ring/50',
  today: 'font-bold',
  outside: 'invisible',
  hidden: 'invisible',
}

export function RangeCalendar({ adapter, numberOfMonths }: RangeCalendarProps) {
  const { engine, startDay, endDay, dayStatus, isDayDisabled, selectDay } =
    adapter
  const timeZone = engine.config.timeZone

  const dayCellContext = React.useMemo<DayCellContextValue>(
    () => ({ engine, timeZone }),
    [engine, timeZone],
  )

  const modifiers = React.useMemo(
    () => ({
      rangeStart: (d: Date) => dayKeyFromCalendarDate(d) === startDay,
      rangeEnd: (d: Date) => dayKeyFromCalendarDate(d) === endDay,
      rangeMiddle: (d: Date) => {
        if (!startDay || !endDay) return false
        const key = dayKeyFromCalendarDate(d)
        return key > startDay && key < endDay
      },
      pastDay: (d: Date) => dayStatus(d) === 'past',
      blockedDay: (d: Date) => {
        const status = dayStatus(d)
        return status === 'blocked' || status === 'checkout-only'
      },
      partialDay: (d: Date) => dayStatus(d) === 'partial',
      unavailable: (d: Date) => dayStatus(d) !== 'past' && isDayDisabled(d),
    }),
    [startDay, endDay, dayStatus, isDayDisabled],
  )

  const startMonth = React.useMemo(
    () => new Date(Math.min(engine.windowMin, engine.config.now)),
    [engine],
  )
  const endMonth = React.useMemo(() => new Date(engine.horizon), [engine])

  return (
    <DayCellContext.Provider value={dayCellContext}>
      <DayPicker
        timeZone={timeZone}
        numberOfMonths={numberOfMonths}
        startMonth={startMonth}
        endMonth={endMonth}
        onDayClick={selectDay}
        modifiers={modifiers}
        showOutsideDays={false}
        classNames={DAY_PICKER_CLASS_NAMES}
        components={DAY_PICKER_COMPONENTS}
      />
    </DayCellContext.Provider>
  )
}
