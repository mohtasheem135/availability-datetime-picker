# Styling API

Three handles, cheapest first. Reach for the lowest one that does the job.

| #   | Handle                          | Reaches                  | Needs               |
| --- | ------------------------------- | ------------------------ | ------------------- |
| 1   | `--bdp-*` custom properties     | colors, radii, elevation | one `:root` rule    |
| 2   | `bdp-*` hook classes + `data-*` | any part, any state      | plain CSS, no props |
| 3   | `classNames` part map           | any part, per instance   | a prop              |

Levels 2 and 3 are new in this release. Level 1 is unchanged — see
[styling-and-theming.md](./styling-and-theming.md).

## The specificity contract — read this first

The package ships its utilities **unlayered**, at specificity `(0,1,0)`. That is
what stops a consumer's Tailwind preflight from erasing the picker, and it is
not negotiable (see [design-decisions.md](./design-decisions.md) §9). It has two
consequences you will hit immediately.

**Plain CSS: use two classes, or a class plus an attribute.** A single class
only _ties_ at `(0,1,0)` and then resolves by stylesheet order, which you do not
control.

```css
/* ✅ (0,2,0) — beats the package */
.bdp-day[data-status='blocked'] {
  background: repeating-linear-gradient(…);
}
.bdp-day.my-day {
  border-radius: 999px;
}

/* ❌ (0,1,0) — a coin flip decided by import order */
.bdp-day {
  border-radius: 999px;
}
```

**Tailwind via `classNames`: you must use the `!` modifier.** Your utilities are
inside `@layer utilities`; ours are unlayered. Unlayered beats every layer
regardless of specificity, so a bare utility of yours can never win — no amount
of extra classes changes that.

```jsx
<DateTimeRangePicker
  classNames={{
    daySelected: '!bg-fuchsia-600', // ✅
    footer: 'bg-slate-50', // ❌ silently loses
  }}
/>
```

This is a genuine wart, and it is the price of the picker rendering correctly in
your app at all. It is verified on every CI run by
`examples/tailwind-consumer` — assertion 5 fails the build if `!` ever stops
compiling to `!important`.

## 2 — hook classes and `data-*`

Every part carries a rule-free `bdp-*` marker class. They back no CSS in the
shipped sheet; they exist purely so you can target parts from your own
stylesheet with no props threaded through your component tree.

`bdp-root` · `bdp-trigger` · `bdp-trigger-label` · `bdp-trigger-value` ·
`bdp-popover` · `bdp-drawer` · `bdp-time-sheet` · `bdp-sheet-header` ·
`bdp-sheet-title` · `bdp-sheet-back` · `bdp-sheet-close` ·
`bdp-summary` · `bdp-summary-label` · `bdp-summary-control` · `bdp-calendar` ·
`bdp-month` · `bdp-month-label` · `bdp-weekday` · `bdp-day` · `bdp-slot-list` ·
`bdp-slot` · `bdp-minute-field` · `bdp-footer` · `bdp-footer-summary` ·
`bdp-clear-button` · `bdp-done-button` · `bdp-banner` · `bdp-hint`

State lives on the same element as `data-*`, so structure and state compose
into the `(0,2,0)` selector you need:

| Element                       | Attribute                                                   | Values                                                                                                 |
| ----------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `.bdp-day`                    | `data-status`                                               | `past` · `available` · `partial` · `checkout-only` · `blocked`                                         |
|                               | `data-selected`                                             | present on either endpoint                                                                             |
|                               | `data-range-start` / `data-range-end` / `data-range-middle` | present when true                                                                                      |
|                               | `data-today`                                                | present when true                                                                                      |
|                               | `data-unavailable`                                          | not past, but unselectable for the field being edited                                                  |
| `.bdp-slot`                   | `data-selected` / `data-enabled`                            | `"true"` when true                                                                                     |
|                               | `data-reason`                                               | `past` · `lead-time` · `blocked` · `min-duration` · `max-duration` · `beyond-clamp` · `outside-window` |
| `.bdp-trigger`                | `data-field`                                                | `pickup` · `return` · `from` · `to` · `date`                                                           |
|                               | `data-active` / `data-invalid` / `data-disabled`            | present when true                                                                                      |
| `.bdp-popover`, `.bdp-drawer` | `data-surface`                                              | `popover` · `drawer`                                                                                   |
|                               | `data-phase`                                                | `pick-start` · `pick-end` · `complete` — both range pickers; the single pickers have no phase          |
|                               | `data-presentation`                                         | `sheet` · `full` — mobile sheets only                                                                  |
|                               | `data-step`                                                 | `date` · `time` — mobile sheets only; `time` also carries `.bdp-time-sheet`                            |
| `.bdp-summary-control`        | `data-part`                                                 | `date` · `time` — which half of the endpoint this control edits                                        |
|                               | `data-active`                                               | present on the control whose step is open                                                              |
| `.bdp-minute-field`           | `data-disabled`                                             | present until a day is chosen                                                                          |
| `.bdp-hint`                   | `data-status`                                               | the `DayStatus` that triggered it                                                                      |

One note on `bdp-weekday`: on desktop it marks each `<th>` in every month
grid; inside a mobile sheet it marks the seven cells of the single pinned
weekday row instead, because the per-month rows are hidden there. Either way
it matches exactly the labels a viewer can see.

`data-status` is worth calling out: it distinguishes _blocked_ from
_checkout-only_ from _partial_, which no amount of class-watching could tell you
before.

```css
/* Hatch fully-booked days, and hide the reason hint for slots that are
   merely too soon. */
.bdp-day[data-status='blocked'] {
  background-image: repeating-linear-gradient(
    45deg,
    transparent 0 4px,
    rgb(0 0 0 / 0.06) 4px 8px
  );
}
.bdp-slot[data-reason='lead-time'] {
  display: none;
}
```

Because these are attribute selectors on your own stylesheet, they work with no
`!important` and no props.

## Using the package's tokens in your own Tailwind

If your app already uses Tailwind, one extra import makes the picker's design
tokens available as utilities in **your** markup and in `classNames`:

```css
@import 'tailwindcss';
@import 'availability-datetime-picker/tailwind.css'; /* optional */
```

```jsx
classNames={{ daySelected: '!bg-bdp-primary', footer: '!bg-bdp-accent' }}
```

Optional and additive — the stylesheet works without it. `npx
availability-datetime-picker init` offers it when it detects Tailwind. Note the
`!` is still required: the entry gives you the _tokens_, not a way around the
cascade rule above.

## 3 — the `classNames` part map

```jsx
import type { PickerClassNames } from 'availability-datetime-picker'

<DateTimeRangePicker
  classNames={{
    popover:     '!rounded-none !border-2',
    daySelected: '!bg-fuchsia-600',
    slotDisabled:'!line-through !opacity-30',
  }}
/>
```

Available on all four entry components and on `SuggestionBanner`. Every value is
**appended** to the package's own classes — nothing is replaced, so you cannot
accidentally delete the layout.

| Group    | Parts                                                                                                                                                |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shell    | `root` · `popover` · `drawer` · `timeSheet`                                                                                                          |
| Sheet    | `sheetHeader` · `sheetTitle` · `sheetBack` · `sheetClose` — mobile only                                                                              |
| Summary  | `summary` · `summaryLabel` · `summaryControl` — mobile only, time-bearing pickers                                                                    |
| Trigger  | `trigger` · `triggerLabel` · `triggerValue`                                                                                                          |
| Calendar | `calendar` · `month` · `monthLabel` · `weekday`                                                                                                      |
| Day      | `day` · `dayToday` · `daySelected` · `dayRangeStart` · `dayRangeEnd` · `dayRangeMiddle` · `dayBlocked` · `dayPartial` · `dayPast` · `dayUnavailable` |
| Time     | `slotList` · `slot` · `slotSelected` · `slotDisabled` · `minuteField`                                                                                |
| Footer   | `footer` · `footerSummary` · `clearButton` · `doneButton`                                                                                            |
| Notices  | `banner` · `hint`                                                                                                                                    |

State parts are **additive**: a selected day gets `day` _and_ `daySelected`; a
blocked day gets `day` _and_ `dayBlocked`.

### You may pass an inline object literal

```jsx
classNames={{ day: 'my-day' }}   /* fine — a new object every render */
```

react-day-picker lists `props.classNames` in the `useMemo` that builds its
`DateLib`, so a changing identity would rebuild the date library and remount
every day cell, dropping keyboard focus mid-navigation. The package normalizes
the identity for you (`useStableClassNames`, a shallow compare — every value is
a string, so it is exact). You do not need `useMemo`.

## Which handle to use

- **Recolour the picker to match your brand** → level 1, `--bdp-*`. No CSS
  specificity to reason about at all.
- **Restyle one state everywhere** (all blocked days, all disabled slots) →
  level 2. One rule in your stylesheet, no props.
- **One instance differs from the rest** → level 3, `classNames`.

Levels 2 and 3 compose; nothing stops you using both.

## Limits

- Portalled surfaces (popover, drawer, tooltips) render at `document.body`, so a
  `--bdp-*` override scoped to a wrapper never reaches them. Set tokens at
  `:root` — see [limitations.md](./limitations.md) #5.
- A consumer rule above `(0,1,0)` wins inside the picker; that is ordinary CSS
  and is exactly the mechanism level 2 relies on. "Import order no longer
  matters" is true; "nothing can override us" is not.
- Hook classes are checked against the `PART` map by
  `scripts/check-css-classes.mjs`, not against the stylesheet — a mistyped hook
  class is as silent as a mistyped utility, so the guard covers both.
