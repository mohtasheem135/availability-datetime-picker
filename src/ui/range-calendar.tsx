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
import {
  DayButton,
  DayPicker,
  defaultDateLib,
  formatWeekdayName,
} from 'react-day-picker'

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

/**
 * How the months are presented.
 *
 * - `'paged'`   one or two months side by side, prev/next arrows. Desktop.
 * - `'continuous'`  every month in the booking horizon stacked in one
 *   scroller, no arrows — the mobile pattern, so a range crossing a month
 *   boundary costs a scroll rather than a paging tap.
 */
export type CalendarLayout = 'paged' | 'continuous'

interface RangeCalendarProps {
  adapter: CalendarPickerAdapter
  /** Ignored when `layout='continuous'` — the horizon decides the count. */
  numberOfMonths: 1 | 2
  layout?: CalendarLayout
  /**
   * Continuous mode: how many months to render at a time. The list starts at
   * this many and appends another page as the user nears the end, so a year
   * horizon never costs a year of DOM up front. Default 2.
   */
  monthsPerPage?: number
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
    'bdp-month-label adp:relative adp:mx-10 adp:mb-2 adp:flex adp:h-9 adp:items-center adp:justify-center',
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

/**
 * The continuous (mobile) variant. A second frozen constant rather than a
 * merge computed per render — see the identity note above.
 *
 * Three differences carry the whole layout, and each is load-bearing:
 *
 * 1. `months` drops `sm:flex-row`. The drawer runs up to `mobileBreakpointPx`
 *    (768 by default) while `sm:` is 640, so keeping it would lay a year of
 *    months out SIDE BY SIDE on a landscape phone.
 * 2. `month_grid` must be `w-full table-fixed`. A full-width day *button*
 *    alone is not enough — auto table layout sizes columns to their content
 *    and the cells collapse to ~17px wide.
 * 3. Cells size from `--bdp-control-size`, which `.bdp-drawer` raises to 44px
 *    (styles/index.css), so the component never media-queries itself.
 */
const CONTINUOUS_CLASS_NAMES = {
  ...DAY_PICKER_CLASS_NAMES,
  months: 'bdp-calendar adp:relative adp:flex adp:flex-col adp:gap-3',
  month_grid: 'adp:w-full adp:table-fixed',
  // Sticky so the month a day belongs to stays identifiable mid-scroll.
  month_caption:
    'bdp-month-label adp:sticky adp:top-0 adp:z-20 adp:mb-1 adp:flex adp:month-label-h adp:items-center adp:bg-bdp-card adp:text-start',
  // react-day-picker renders one `<thead>` per month. In a scrolling list
  // that means the same seven labels repeat every month AND scroll out of
  // view inside it — and `position: sticky` on a `<th>` does not survive the
  // table's collapsed borders, so pinning them in place is not an option
  // either. The continuous layout hides the row and `CalendarWeekdayHeader`
  // pins ONE above the scroll region instead.
  weekdays: 'adp:hidden',
  // The hook class goes with the VISIBLE row, so `.bdp-weekday` keeps meaning
  // exactly one element per sheet rather than also matching the seven hidden
  // `<th>`s in every rendered month.
  weekday: '',
  day: 'adp:p-0 adp:text-center adp:text-sm',
  day_button:
    'adp:relative adp:flex adp:h-bdp-control adp:w-full adp:items-center adp:justify-center adp:outline-none adp:focus-visible:ring-[3px] adp:focus-visible:ring-bdp-ring/50',
}

/**
 * A fixed date, only ever used to walk one week for its labels. Constant
 * rather than `new Date()` so the row renders identically on the server and
 * on the client — the seven labels do not depend on which week it is.
 */
const LABEL_WEEK_ANCHOR = new Date(2024, 0, 1)

/**
 * The weekday row for the continuous (mobile) list, pinned by the sheet above
 * its scroll region rather than repeated inside every month grid.
 *
 * The labels come from react-day-picker's OWN `formatWeekdayName` and
 * `defaultDateLib`, so they cannot drift from the grid underneath — including
 * which day the week starts on. Hardcoding "Su … Sa" here would silently
 * disagree with the calendar the day the package passes DayPicker a locale.
 *
 * `aria-hidden` because it is decorative: the per-month `<th scope="col">`
 * elements it replaces are redundant here anyway, since every day button
 * already names its own weekday ("Today, Sunday, August 23rd, 2026").
 */
export function CalendarWeekdayHeader({
  classNames,
  className,
}: {
  classNames?: PickerClassNames
  className?: string
}) {
  const labels = React.useMemo(() => {
    const start = defaultDateLib.startOfWeek(LABEL_WEEK_ANCHOR)
    return Array.from({ length: 7 }, (_, i) =>
      formatWeekdayName(
        defaultDateLib.addDays(start, i),
        undefined,
        defaultDateLib,
      ),
    )
  }, [])

  return (
    <div
      aria-hidden
      // `grid-cols-7` against the grid's `table-fixed w-full`: both divide the
      // same `sheet-gutter` width into seven equal parts, so the labels sit
      // over their columns without either measuring the other.
      className={cx(
        'adp:grid adp:shrink-0 adp:grid-cols-7 adp:sheet-gutter',
        className,
      )}
    >
      {labels.map((label, i) => (
        <span
          key={i}
          className={cx(
            PART.weekday,
            'adp:flex adp:h-7 adp:items-center adp:justify-center adp:text-xs adp:font-medium adp:text-bdp-muted-foreground',
            classNames?.weekday,
          )}
        >
          {label}
        </span>
      ))}
    </div>
  )
}

/** Inclusive count of calendar months spanned by two dates. */
function monthSpan(from: Date, to: Date): number {
  const months =
    (to.getFullYear() - from.getFullYear()) * 12 +
    (to.getMonth() - from.getMonth()) +
    1
  return Math.max(1, months)
}

export function RangeCalendar({
  adapter,
  numberOfMonths,
  layout = 'paged',
  monthsPerPage = 2,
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
  const continuous = layout === 'continuous'

  const dayPickerClassNames = React.useMemo(() => {
    const base = continuous ? CONTINUOUS_CLASS_NAMES : DAY_PICKER_CLASS_NAMES
    if (
      !classNames?.calendar &&
      !classNames?.month &&
      !classNames?.weekday &&
      !classNames?.monthLabel
    ) {
      return base
    }
    return {
      ...base,
      months: cx(base.months, classNames.calendar),
      month: cx(base.month, classNames.month),
      month_caption: cx(base.month_caption, classNames.monthLabel),
      weekday: cx(base.weekday, classNames.weekday),
    }
  }, [
    continuous,
    classNames?.calendar,
    classNames?.month,
    classNames?.monthLabel,
    classNames?.weekday,
  ])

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

  const horizonMonths = monthSpan(startMonth, endMonth)

  // Continuous mode pages the month list instead of rendering the whole
  // horizon: a year of cells is ~4,300px of DOM to scroll past, and the
  // months beyond the next couple are almost never the ones being picked.
  //
  // The initial window must still reach an existing selection, or reopening
  // a trip booked eight months out would render two months the value is not
  // in — and the scroll-to-selection below would have nothing to find.
  const selectionMonth = React.useMemo(() => {
    if (!continuous || !startDay) return 0
    const [y, m] = startDay.split('-').map(Number)
    return monthSpan(startMonth, new Date(y, m - 1, 1))
  }, [continuous, startDay, startMonth])

  const pageSize = Math.max(1, monthsPerPage)
  const [pagesShown, setPagesShown] = React.useState(1)
  const monthsShown = Math.min(
    horizonMonths,
    Math.max(pagesShown * pageSize, selectionMonth),
  )
  const allMonthsShown = monthsShown >= horizonMonths

  // Append the next page as the end of the list comes into view. An observer
  // rather than a scroll handler: it fires once per crossing instead of on
  // every frame of a fast flick.
  const sentinelRef = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    const el = sentinelRef.current
    if (!el || allMonthsShown) return
    const io = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) setPagesShown(p => p + 1)
      },
      // Start loading a screenful early so the next months are already there
      // by the time the user reaches them.
      { root: null, rootMargin: '400px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [allMonthsShown, monthsShown])

  const monthCount = continuous ? monthsShown : numberOfMonths

  // Where the list opens. Two different jobs, so two different rules:
  //
  //  - With a selection, REVEAL it. The continuous list can be a year long,
  //    so reopening a trip booked eight months out must not land on today.
  //  - Without one, START at the first day that can actually be picked. A
  //    month grid begins on the 1st, so opening on the 23rd front-loads three
  //    rows of dead past days — measured at 22 cells, enough to push today
  //    off a 320px screen entirely before the user has done anything.
  //
  // Scrolls the ANCESTOR scroller rather than calling `scrollIntoView`, which
  // would also scroll the sheet itself (the same reason TimeSlotList moves
  // its own container by hand).
  const rootRef = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    if (!continuous) return
    const root = rootRef.current
    if (!root) return

    let scroller: HTMLElement | null = root.parentElement
    while (scroller && scroller.scrollHeight <= scroller.clientHeight + 1) {
      scroller = scroller.parentElement
    }
    if (!scroller) return
    const view = scroller.getBoundingClientRect()

    const selected = root.querySelector<HTMLElement>('[data-selected="true"]')
    if (selected) {
      const cell = selected.getBoundingClientRect()
      if (cell.top >= view.top && cell.bottom <= view.bottom) return
      // A third of the way down reads as "here it is" rather than as a jump
      // to the very edge of the viewport.
      scroller.scrollTop += cell.top - view.top - scroller.clientHeight / 3
      return
    }

    const first = root.querySelector<HTMLElement>(
      `.${PART.day}:not([data-status='past']):not([aria-disabled='true'])`,
    )
    if (!first) return
    // The caption and the weekday row are both sticky, so they cover the top
    // of the scroller. Landing the row flush with the container would park it
    // underneath them; measure what is parked there instead of assuming.
    const stuck =
      (root.querySelector<HTMLElement>(`.${PART.monthLabel}`)?.offsetHeight ??
        0) + (root.querySelector<HTMLElement>('thead')?.offsetHeight ?? 0)
    scroller.scrollTop += first.getBoundingClientRect().top - view.top - stuck
  }, [continuous, startDay])

  const calendar = (
    <DayCellContext.Provider value={dayCellContext}>
      <DayPicker
        timeZone={timeZone}
        numberOfMonths={monthCount}
        // Arrows are meaningless once every month is already on screen.
        hideNavigation={continuous}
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

  // The wrapper exists only to anchor the scroll effect above; paged mode has
  // nothing to scroll, so it stays out of the tree entirely.
  return continuous ? (
    <div ref={rootRef}>
      {calendar}
      {!allMonthsShown && (
        <div ref={sentinelRef} aria-hidden className='adp:h-px adp:w-full' />
      )}
    </div>
  ) : (
    calendar
  )
}
