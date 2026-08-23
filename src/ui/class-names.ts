'use client'

/**
 * The `classNames` styling API.
 *
 * Three independent handles, deliberately layered so a consumer can reach for
 * the cheapest one that works:
 *
 *   1. `--bdp-*` custom properties  — retheme colors/radii at runtime, no CSS.
 *   2. `bdp-*` hook classes         — target any part from plain CSS, no props.
 *   3. this `classNames` part map   — per-instance classes, including Tailwind.
 *
 * Hook classes are *structural* (`bdp-day`, `bdp-slot`); state lives on the
 * same element as `data-*` attributes (`data-status`, `data-selected`). That
 * split is what lets a plain-CSS consumer write a (0,2,0) selector, which is
 * the specificity they need to beat the package's own unlayered (0,1,0)
 * utilities:
 *
 *   .bdp-day[data-status='blocked'] { background: repeating-linear-gradient(…) }
 *
 * A Tailwind consumer passing utilities through this map must use the `!`
 * modifier — their utilities are layered, ours are not, so an unmodified one
 * loses regardless of specificity. See docs/styling-api.md.
 */
import * as React from 'react'

/**
 * Per-part class overrides. Every entry is appended to the package's own
 * classes, never replaces them.
 *
 * State parts (`daySelected`, `slotDisabled`, …) are additive on top of their
 * structural part: a selected day receives `day` *and* `daySelected`.
 */
export interface PickerClassNames {
  /** Outermost package-rendered element (wraps the trigger). */
  root?: string
  /** Each trigger button (both endpoints in the range modes). */
  trigger?: string
  /** The uppercase label line inside a trigger. */
  triggerLabel?: string
  /** The value / placeholder line inside a trigger. */
  triggerValue?: string
  /** Desktop popover surface. */
  popover?: string
  /** Mobile bottom-sheet surface. */
  drawer?: string
  /** The mobile sheet's header bar (back · title · close). */
  sheetHeader?: string
  /** The title inside the sheet header. */
  sheetTitle?: string
  /** The header's back button — only rendered on the time step. */
  sheetBack?: string
  /** The header's close (×) button. */
  sheetClose?: string
  /** The time step's sheet surface, additive on top of `drawer`. */
  timeSheet?: string
  /** The sheet's date/time summary bar. */
  summary?: string
  /** The uppercase endpoint caption inside the summary bar. */
  summaryLabel?: string
  /** Each date / time control inside the summary bar. */
  summaryControl?: string
  /** The calendar's outer months container. */
  calendar?: string
  /** A single month grid. */
  month?: string
  /** The month name/year caption — sticky in the mobile month list. */
  monthLabel?: string
  /** The weekday header cells (Mo, Tu, …). */
  weekday?: string
  /** Every day button. */
  day?: string
  dayToday?: string
  /** Either endpoint of the selection. */
  daySelected?: string
  dayRangeStart?: string
  dayRangeEnd?: string
  /** Days strictly between the two endpoints. */
  dayRangeMiddle?: string
  /** Fully booked, or checkout-only. */
  dayBlocked?: string
  /** Partially booked — the day carrying the marker dot. */
  dayPartial?: string
  dayPast?: string
  /** Not past, but unselectable for the field being edited. */
  dayUnavailable?: string
  /** The scrollable slot column. */
  slotList?: string
  /** Every slot button. */
  slot?: string
  slotSelected?: string
  slotDisabled?: string
  /** The exact-minute entry row (`precision='minute'`). */
  minuteField?: string
  /** Footer bar. */
  footer?: string
  /** Phase text / duration summary inside the footer. */
  footerSummary?: string
  clearButton?: string
  doneButton?: string
  /** The "next available window" suggestion banner. */
  banner?: string
  /** The blocked-day explanation callout. */
  hint?: string
}

/**
 * Structural hook classes. Rule-free markers — they back no CSS in the shipped
 * sheet and exist purely so consumers can target parts from their own
 * stylesheet without threading props through.
 *
 * Deliberately NOT `adp:`-prefixed: these are a public API, not compiled
 * utilities, and they must stay legible in a consumer's CSS file.
 */
export const PART = {
  root: 'bdp-root',
  trigger: 'bdp-trigger',
  triggerLabel: 'bdp-trigger-label',
  triggerValue: 'bdp-trigger-value',
  popover: 'bdp-popover',
  drawer: 'bdp-drawer',
  sheetHeader: 'bdp-sheet-header',
  sheetTitle: 'bdp-sheet-title',
  sheetBack: 'bdp-sheet-back',
  sheetClose: 'bdp-sheet-close',
  timeSheet: 'bdp-time-sheet',
  summary: 'bdp-summary',
  summaryLabel: 'bdp-summary-label',
  summaryControl: 'bdp-summary-control',
  calendar: 'bdp-calendar',
  month: 'bdp-month',
  monthLabel: 'bdp-month-label',
  weekday: 'bdp-weekday',
  day: 'bdp-day',
  slotList: 'bdp-slot-list',
  slot: 'bdp-slot',
  minuteField: 'bdp-minute-field',
  footer: 'bdp-footer',
  footerSummary: 'bdp-footer-summary',
  clearButton: 'bdp-clear-button',
  doneButton: 'bdp-done-button',
  banner: 'bdp-banner',
  hint: 'bdp-hint',
} as const

function shallowEqual(a?: PickerClassNames, b?: PickerClassNames): boolean {
  if (a === b) return true
  if (!a || !b) return false
  const ak = Object.keys(a)
  const bk = Object.keys(b)
  if (ak.length !== bk.length) return false
  return ak.every(
    k => a[k as keyof PickerClassNames] === b[k as keyof PickerClassNames],
  )
}

/**
 * Freeze the identity of a `classNames` object across renders while its
 * *contents* are unchanged.
 *
 * Load-bearing, not an optimization. react-day-picker lists `props.classNames`
 * and `props.components` in the `useMemo` that builds its `DateLib`, so a new
 * object identity rebuilds the date library and remounts every day cell —
 * dropping focus mid-keyboard-navigation. Consumers write inline object
 * literals (`classNames={{ day: 'x' }}`), which produce a fresh identity on
 * every parent render, so the package must normalize it rather than hope.
 *
 * Every value is a string, so a shallow compare is an exact compare.
 */
export function useStableClassNames(
  input?: PickerClassNames,
): PickerClassNames | undefined {
  const ref = React.useRef(input)
  if (!shallowEqual(ref.current, input)) ref.current = input
  return ref.current
}
