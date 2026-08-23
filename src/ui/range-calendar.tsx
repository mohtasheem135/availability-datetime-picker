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
import { PART, PickerClassNames } from './class-names'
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
  /** Must already be identity-stable — see useStableClassNames. */
  classNames?: PickerClassNames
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
  /**
   * The consumer's part map, delivered by context rather than by prop for the
   * same reason the engine is: BdpDayButton is a module-scope component and
   * must stay one.
   */
  classNames?: PickerClassNames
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
  const { engine, timeZone, classNames: parts } = ctx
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
    ? 'adp:rounded-none'
    : mods['rangeStart'] && !mods['rangeEnd']
      ? 'adp:rounded-bdp-sm adp:rounded-e-none'
      : mods['rangeEnd'] && !mods['rangeStart']
        ? 'adp:rounded-bdp-sm adp:rounded-s-none'
        : 'adp:rounded-bdp-sm'

  return (
    <button
      {...buttonProps}
      type='button'
      title={reasonTitle}
      aria-disabled={mods['unavailable'] || mods['pastDay'] || undefined}
      // State is published as data-* so a consumer can style any of it from
      // plain CSS. All of it was already computed here and thrown away.
      data-status={info.status}
      data-today={mods['today'] || undefined}
      data-selected={isEndpoint || undefined}
      data-range-start={mods['rangeStart'] || undefined}
      data-range-end={mods['rangeEnd'] || undefined}
      data-range-middle={mods['rangeMiddle'] || undefined}
      data-unavailable={mods['unavailable'] || undefined}
      className={cx(
        className,
        PART.day,
        rounding,
        // Idle days only — never competes with selection/blocked styles.
        !isEndpoint &&
          !mods['rangeMiddle'] &&
          !isMuted &&
          'adp:text-bdp-foreground adp:hover:bg-bdp-accent',
        mods['pastDay'] &&
          'adp:pointer-events-none adp:text-bdp-muted-foreground/40',
        !mods['pastDay'] &&
          mods['unavailable'] &&
          'adp:cursor-not-allowed adp:text-bdp-muted-foreground/40',
        mods['blockedDay'] &&
          'adp:cursor-not-allowed adp:line-through adp:decoration-bdp-muted-foreground/60',
        // bg-bdp-warning, NOT a stock palette name: an unknown class (the old
        // `bg-amber`) is silently dropped by the Tailwind build and the dot
        // never renders.
        mods['partialDay'] &&
          "adp:after:absolute adp:after:right-1 adp:after:top-1 adp:after:size-1.5 adp:after:rounded-full adp:after:bg-bdp-warning adp:after:content-['']",
        mods['rangeMiddle'] && 'adp:bg-bdp-primary-pale',
        isEndpoint && 'adp:bg-bdp-primary adp:font-semibold adp:text-white',
        // Consumer overrides last: among equal-specificity unlayered rules the
        // stylesheet decides, not this order, but keeping them last makes the
        // intent obvious and matters for any rule they add at (0,2,0).
        parts?.day,
        mods['today'] && parts?.dayToday,
        isEndpoint && parts?.daySelected,
        mods['rangeStart'] && parts?.dayRangeStart,
        mods['rangeEnd'] && parts?.dayRangeEnd,
        mods['rangeMiddle'] && parts?.dayRangeMiddle,
        mods['blockedDay'] && parts?.dayBlocked,
        mods['partialDay'] && parts?.dayPartial,
        mods['pastDay'] && parts?.dayPast,
        mods['unavailable'] && parts?.dayUnavailable,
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
  months:
    'bdp-calendar adp:relative adp:flex adp:flex-col adp:sm:flex-row adp:gap-6',
  month: 'bdp-month adp:w-full',
  month_caption:
    'adp:relative adp:mx-10 adp:mb-2 adp:flex adp:h-9 adp:items-center adp:justify-center',
  caption_label: 'adp:text-sm adp:font-semibold adp:text-bdp-foreground',
  nav: 'adp:absolute adp:top-0 adp:z-10 adp:flex adp:w-full adp:justify-between',
  button_previous:
    'adp:flex adp:size-9 adp:items-center adp:justify-center adp:rounded-bdp-sm adp:text-bdp-muted-foreground adp:hover:bg-bdp-accent adp:hover:text-bdp-foreground',
  button_next:
    'adp:flex adp:size-9 adp:items-center adp:justify-center adp:rounded-bdp-sm adp:text-bdp-muted-foreground adp:hover:bg-bdp-accent adp:hover:text-bdp-foreground',
  weekday:
    'bdp-weekday adp:size-9 adp:p-0 adp:text-xs adp:font-medium adp:text-bdp-muted-foreground',
  day: 'adp:p-0 adp:text-sm',
  day_button:
    'adp:relative adp:flex adp:size-9 adp:items-center adp:justify-center adp:outline-none adp:focus-visible:ring-[3px] adp:focus-visible:ring-bdp-ring/50',
  today: 'adp:font-bold',
  outside: 'adp:invisible',
  hidden: 'adp:invisible',
}

export function RangeCalendar({
  adapter,
  numberOfMonths,
  classNames,
}: RangeCalendarProps) {
  const { engine, startDay, endDay, dayStatus, isDayDisabled, selectDay } =
    adapter
  const timeZone = engine.config.timeZone

  const dayCellContext = React.useMemo<DayCellContextValue>(
    () => ({ engine, timeZone, classNames }),
    [engine, timeZone, classNames],
  )

  // Only the three container parts can go through RDP's own classNames; every
  // day-level part is applied in BdpDayButton via context instead. Memoized on
  // the (already identity-stable) part map so the object handed to DayPicker
  // keeps its identity — see the note on DAY_PICKER_CLASS_NAMES above. When the
  // consumer sets none of the three, the frozen module constant is passed
  // through untouched.
  const dayPickerClassNames = React.useMemo(() => {
    if (!classNames?.calendar && !classNames?.month && !classNames?.weekday) {
      return DAY_PICKER_CLASS_NAMES
    }
    return {
      ...DAY_PICKER_CLASS_NAMES,
      months: cx(DAY_PICKER_CLASS_NAMES.months, classNames.calendar),
      month: cx(DAY_PICKER_CLASS_NAMES.month, classNames.month),
      weekday: cx(DAY_PICKER_CLASS_NAMES.weekday, classNames.weekday),
    }
  }, [classNames?.calendar, classNames?.month, classNames?.weekday])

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
        classNames={dayPickerClassNames}
        components={DAY_PICKER_COMPONENTS}
      />
    </DayCellContext.Provider>
  )
}
