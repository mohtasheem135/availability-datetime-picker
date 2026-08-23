# Design decisions and invariants

The _why_ behind the architecture. Anything listed as an **invariant** here
should survive refactors; changing one is a product/API decision, not a
cleanup.

## 1. Invalid selections are unselectable, not caught-and-wiped

**Invariant.** The founding idea (borrowed from Turo/Airbnb booking UX):
users must never assemble a selection that then gets rejected and cleared.
Everything follows from it — day disabling before click, slot reasons,
checkout clamps, re-clamp-instead-of-clear, the blocked-attempt callout, and
the nearest-window suggestion instead of a dead error. The full contract is
spelled out in [react-hooks.md](./react-hooks.md#the-anti-wipe-contract-shared-by-all-hooks).

## 2. One engine is the single source of availability truth

**Invariant.** The calendar day states, the slot lists, the verdict, the
default range, deep-link validation, and suggestions all derive from **one**
`AvailabilityEngine` instance per picker. This is what makes "calendar and
CTA disagree" (origin case 9) structurally impossible. Never introduce a
second availability computation (e.g. a component-local "is this day free"
helper) — extend the engine instead.

## 3. Timezone policy

**Invariant: the package performs no timezone conversion.** Values are UTC
epoch milliseconds end to end; blocked periods arrive as exact instants;
selections leave as exact instants. The `timeZone` prop is **display-only**:
it decides where calendar days begin/end and how labels read. Because
availability math runs on instants, the display zone can never change _what_
is blocked — only how it reads.

The engine is fully zone-parameterized, so the consumer chooses the display
policy: pass the viewer's zone (`Intl.DateTimeFormat().resolvedOptions().timeZone`)
for "everything in my clock" (the origin app's product decision), or the
resource's zone for Turo-style resource-local display — the zone-difference
hints (`showZoneAbbreviation='auto'`, footer note) activate automatically.

Corollaries:

- Date-only values are `DayKey` strings, never `Date` objects — a `Date`
  forces a zone interpretation; a string doesn't.
- `Date` objects appear at exactly two boundaries: react-day-picker cell
  dates (read via `dayKeyFromCalendarDate`, which reads the cell's own
  calendar parts — see [react-hooks.md](./react-hooks.md#shared-mechanics))
  and the `localDateToDayKey`/`dayKeyToLocalDate` form-interop helpers.

## 4. Half-open interval semantics, everywhere

**Invariant.** Blocks, days, and free windows are all `[start, end)`. A
block's `end` is the first instant availability resumes; a trip may touch a
boundary exactly (`turnaroundMinutes` adds a configurable gap). Day
boundaries are `[midnight, next-midnight)`. Single-instant validation keeps
both boundaries free. The contract is isolated in
[core/blocks.ts](../src/core/blocks.ts) (stated in its header) and pinned by
the case-21 tests; if a backend means "blocked through the end day", the
**consumer's mapping layer** extends `end` — the engine never changes.

## 5. Zone-anchored days, zone-free math

A calendar day is midnight-to-midnight _in the display zone_ — 23 real
hours on spring-forward, 25 on fall-back. Trip duration is always real
elapsed time. Slot enumeration steps real time (46/50 slots on DST days)
rather than wall-clock arithmetic. Nothing adds fixed 24 h offsets to
instants. Enforced by the DST tests and the `TZ=Pacific/Kiritimati` CI leg.

## 6. Malformed input is reported, never silently dropped

`parseRawBlocks` keeps every valid block, swaps inverted ranges
(**over-blocking is safer than offering a booked resource**), and reports
every anomaly through `engine.issues` → the `onIssues` prop. A silent drop
would under-block — the one failure mode a booking UI must not have.

## 7. Blocked days stay clickable

Calendar days that can't serve the active field are _visually_ disabled and
`aria-disabled`, but not react-day-picker `disabled`: a tap runs
`onBlockedAttempt` and shows _why_ (block label + release instant). The
state machine guarantees the tap can't select. Only `past` days get
`pointer-events-none` (nothing to explain).

## 8. Headless/styled split, and why hooks live in the package

The `core ← react ← ui` layering exists so (a) the engine can validate
server-side via the `/core` subpath, and (b) consumers can bring their own
UI on the exact state machines the styled components use. In the origin app
this was also a documented exception to its "all hooks in `hooks/`" rule —
package purity (NPM-liftability) outranked the app convention.

## 9. Styling: compiled Tailwind, prefixed utilities, unlayered, scoped reset

_How this was learned the hard way:
[postmortems/2026-07-cascade-layer.md](./postmortems/2026-07-cascade-layer.md)._

**Invariant: the shipped stylesheet's correctness must not depend on the
consumer's import order.** Utilities ship **unlayered** (so they outrank any
consumer preflight, whatever order the sheets load in) and **prefixed `adp:`**
(so nothing they ship can match an element outside the picker). Neither half
works without the other — unlayering bare `.flex` / `.container` would let the
package restyle the host app; prefixing while layered leaves the original bug in
place.

This was originally a layered design, and it shipped broken in 1.0.0: a consumer
importing the package CSS before their own Tailwind pushed `bdp.*` below their
`base` layer, and their preflight blanked the selected day. The layer choice had
never been written down as a decision, which is part of why it survived review —
hence this entry. Full reasoning, including why the prefix is `adp` and not
`bdp`, is in
[styling-and-theming.md](./styling-and-theming.md#the-cascade-contract).

The element reset stays layered on purpose: `.bdp button` (0,1,1) outranks
`.adp\:px-3` (0,1,0), so unlayering it would let the reset beat the utilities.

Decision chain (details in
[styling-and-theming.md](./styling-and-theming.md)):

- Keep Tailwind class strings in source → line-by-line portability with the
  origin app's tree.
- Compile to one shipped sheet → consumers need no Tailwind.
- Namespace everything (`bdp-*` classes over runtime `--bdp-*` variables) +
  stock-named utilities must be byte-identical to stock (CI-enforced) → no
  collision with a consumer's Tailwind.
- No preflight; a minimal element reset scoped under `.bdp` roots → never
  restyle consumer elements. Every portalled surface must carry `.bdp`.
- Theming is `:root`-level because portals escape wrapper scoping.

## 9b. The styling API: tokens, hook classes, `classNames`

Three handles, layered so a consumer reaches for the cheapest one that works
(full reference: [styling-api.md](./styling-api.md)). Two invariants behind it:

- **Hook classes are structural, state is `data-*`.** `bdp-day` +
  `data-status='blocked'` gives the consumer a `(0,2,0)` selector, which is the
  specificity they need to beat our unlayered `(0,1,0)` utilities. Baking state
  into the class name (`bdp-day-blocked`) would leave them stuck at `(0,1,0)`
  and back to fighting stylesheet order. Do not "simplify" it that way.
- **`classNames` identity is stabilized by the package.** react-day-picker lists
  `props.classNames` and `props.components` in the `useMemo` that builds its
  `DateLib`, so a new object identity remounts every day cell and drops keyboard
  focus. Consumers write inline object literals; expecting them to `useMemo` is
  a trap that fails silently and intermittently. `useStableClassNames` shallow-
  compares (every value is a string, so it is exact) and the calendar's
  container parts are merged in a `useMemo` keyed on the three strings involved.
  `DAY_PICKER_COMPONENTS` and `DAY_PICKER_CLASS_NAMES` must stay module-scope
  constants.

## 9c. No ambient Node globals in the library projects

`tsconfig.json` sets `types: []`; `tsconfig.node.json` (`src/cli`,
`vitest.config.ts`) is the only project where Node globals resolve.

This is not tidiness. `core`/`react`/`ui` ship to browsers, and before the split
`process.env` inside `src/core` typechecked clean — `@types/node` arrives
transitively through vitest, so Node globals were ambient across `src/` by
accident. `vitest.config.ts` specifically has to live in the Node project: its
type graph carries a `/// <reference types="node" />`, which makes Node globals
ambient for whichever project includes it regardless of `types`.

## 9d. The `init` CLI has zero dependencies

`src/cli/` uses `node:` builtins and relative imports only, enforced by
[check-cli.mjs](../scripts/check-cli.mjs). `npx availability-datetime-picker`
should print a prompt immediately; importing anything from the library layers
would make npx resolve React, Radix, vaul and react-day-picker first.

The guard also _executes_ `--help` on every build. Shebang and mode bits can all
be correct while the program still throws on startup, and npm links the `bin`
regardless — so without running it, the break would only ever surface for a user.

## 10. UI micro-decisions worth preserving

- **DayButton gets one flat class list** — day-state styling never split
  across react-day-picker `classNames` entries; conflicting utilities
  resolve by stylesheet order and caused hover-repaints-selection bugs.
  Exactly one rounding treatment per state (range band fragmentation).
- **Trigger clicks while open re-target, never close** — the shell
  suppresses Radix outside-dismiss for the anchor, and `onOpenChange(true)`
  is not re-fired on re-target (would spam the consumer's refetch).
- **Viewer zone resolved after mount** (`useEffect`) so SSR and client
  render alike; media queries via `useSyncExternalStore` with a
  desktop-first server snapshot.
- **Native `<select>`s in MinuteTimeField** — no Radix Select dependency,
  best mobile behaviour.
- **Vendored icons and `cx`** — no icon-library / clsx deps for five SVGs
  and a string join.
- **Engine `now` is injectable** (`EngineConfig.now`) — deterministic tests,
  no fake timers.

## 10b. The mobile flow is two sheets, and why

Measured on the pre-1.2 mobile surface across four device profiles
(iPhone SE / 13, Pixel 5, Galaxy S9+) with the audit that is now
[scripts/mobile-audit.mjs](../scripts/mobile-audit.mjs). Each decision below
is pinned by an assertion there, so re-merging any of it fails the check
rather than shipping.

**Nested scrollers are the root cause, not a symptom.** One sheet held the
calendar and the slot list, so the sheet's own scroller contained the slot
list's. vaul's drag detection resolved against the outer one, and a downward
swipe inside the slot list _dismissed the sheet_, discarding the selection
the user had just made (with the list already scrolled, the same swipe did
nothing at all). Splitting the time step into its own sheet removes the
nesting instead of working around it — `handleOnly` is the belt-and-braces
on top. **`mobile={{ time: 'inline' }}` restores the old single-sheet
layout and therefore the old nesting**; it exists for consumers who had
built around it, and is not the default for this reason.

**Not vaul `snapPoints`.** They were the obvious way to offer "partial" vs
"full", and they are wrong here: snap points keep the content at full height
and translate it down, so everything below the active stop is off screen —
including the footer holding Clear/Done, measured with its bottom edge at
929px on a 664px viewport. Fixed `85dvh` / `100dvh` heights give the same two
presentations with the footer always on the visible bottom edge.

**`dvh`, never `vh`.** `vh` resolves against the large viewport, so a
collapsing mobile URL bar leaves the bottom of the sheet under the browser
chrome.

**Two CSS traps worth not rediscovering:**

- `--size-bdp-control` as an `@theme` token could not work. Theme tokens
  compile to `--adp-*: var(--bdp-*, fallback)` declared at `:root`, where the
  substitution happens; descendants inherit the already-resolved value, so an
  override on the sheet can never reach it. The control size ships as
  `@utility` rules instead, whose `var()` resolves against the element. (Same
  reason [limitations.md](./limitations.md) says `--bdp-*` theming is
  `:root`-level.)
- `safe-bottom` on a footer silently erased its `py-*` bottom padding —
  desktop included. Among equal unlayered utilities the stylesheet order
  decides, and `safe-bottom` is emitted later. The inset belongs on the
  sheet.
- A calendar with its own narrower gutter looked broken. Seven 44px cells
  need 308px, which a 320px screen cannot give up alongside a 16px gutter, so
  the calendar was first inset by 4px while every other band kept 16px. The
  grid then started 12px left of the summary sitting directly above it and
  read as overflowing the sheet — the report was "calendar overflowing", and
  it was an alignment defect, not an overflow one. `sheet-gutter` computes the
  conflict away: `max(4px, min(16px, (100% - 7 * --bdp-control-size) / 2))`
  gives every band one edge, full 16px from 344px up, collapsing together
  only where the alternative is a sub-44px target.

**Two side-by-side trigger fields do not survive a phone.** At 390px each is
146px wide, and a formatted instant plus its zone abbreviation does not fit;
the flex row shrank the date to its min-content width and stacked
"Wed, Aug 26, 12:00 AM" four words deep, making a 98px-tall trigger. The
fields stack below `mobileBreakpointPx` (§8 — the shell decides layout for
the viewport, so `layout='row'` still names the desktop arrangement), and the
value line carries `min-w-0` + `truncate` so one clipped line is the worst
case rather than a four-line block. The footer's zone note gets the same
treatment from the other end: the full sentence truncated to "Times are in
the resource's local time (G…", so mobile prints `Times in GMT+5:30` — the
abbreviation is the part that carried the meaning.

**The weekday row is pinned by the sheet, not rendered by the calendar.**
react-day-picker emits one `<thead>` per month, which in a scrolling list
means the same seven labels appear once per month AND scroll out of view
inside each one. Making them `position: sticky` does not work — sticky on a
`<th>` does not survive the table's collapsed borders, verified by measuring
the row's `bottom` at 134px while the scroller's top was at 250px. So the
continuous layout hides the row (`weekdays: 'adp:hidden'`) and the sheet
renders one `CalendarWeekdayHeader` above its scroll region.

Two details make that safe rather than clever. The labels come from RDP's own
`formatWeekdayName` + `defaultDateLib`, so they cannot disagree with the grid
below — including which day the week starts on — the day the package passes
DayPicker a `locale`. And the hook class moves with the visible row, so
`.bdp-weekday` keeps matching exactly one element per sheet instead of also
matching seven hidden `<th>`s in every rendered month.

**The list opens on the first day that can be picked.** Reopening with a
selection reveals the selection; opening without one used to land on the 1st
of the current month, behind however many past days that month had run
through — 22 cells on the audit's fixed clock, which put today 7.7px below the
fold of a 320px screen. Two different jobs, so the effect branches rather than
sharing one rule: reveal-if-hidden for a selection, align-to-top for a fresh
open. The alignment measures the sticky caption instead of assuming its
height, or the row it scrolls to lands underneath it.

**Sheet height is the integrator's, and only the integrator's.** 1.3.0 first
shipped a ⌃ / ⌄ control in the header that let the viewer switch between
partial and full screen, which made `presentation` a _seed_: you could ask for
`'full'` and a stray tap would collapse it. Both the control and the internal
`expanded` state are gone. `presentation` is now the height, full stop, and
`mobile.fullScreen` is the switch that sets it —
`resolveSheetPresentation(fullScreen, step)`, where `fullScreen` overrides the
per-step `date` / `time` so the common case is one boolean rather than two
matching strings.

The `bdp-sheet-resize` hook class and the `sheetResize` part went with it: a
part that can never render is API that can only mislead. The `up` / `down`
chevron paths went too, for the same reason.

**The footer is pinned outside the scroll region.** `SingleDatePicker` kept
its footer inside the scroller, which put Clear ~300px below the fold on an
iPhone SE — reachable only after scrolling past every rendered month. Every
sheet now renders `{scroller}{footer}` as siblings.

**`selectDay` reports what it committed.** The two-step flow needs to know
both _whether_ a click selected anything (blocked days stay clickable —
§7) and _which_ endpoint it set. Re-deriving that from `editing` was wrong:
committing a pickup day advances `editing` to `'return'` in the same tick, so
the time sheet offered return times to someone who had just picked a pickup
date. `useBookingPicker.selectDay` now returns `PickerField | null` and
`useSinglePicker.selectDay` returns `boolean` — additive for callers that
ignore the result.

## 11. Performance posture

Chosen simplicity over micro-optimization, with the hot paths cached:
`dayInfo` memoized per engine; `Intl.DateTimeFormat` instances cached per
zone; engine rebuilt only when `blocks`/`config` references change (so
consumers must keep them stable — the one real footgun, called out in
[react-hooks.md](./react-hooks.md#shared-mechanics)). Slot-level day gating
is O(slots × blocks) per day; acceptable at realistic scales, first thing to
revisit if profiling ever flags the calendar
([core-engine.md](./core-engine.md#complexity-notes)).

## 12. Known issues (current, concrete)

1. **One dead utility class** — `shadow-focus-v2` (trigger active glow).
   An origin-app token that missed the `bdp-` renaming pass; fix before
   publish. Details + suggested fix in
   [styling-and-theming.md](./styling-and-theming.md#known-dead-class-pre-publish-fix-list).
2. **No hook/component tests** — engine only
   ([testing.md](./testing.md#what-is-not-tested-known-coverage-gaps)).
3. **Prettier gate is red** — `npm run format:check` (run by CI) fails on
   17 pre-existing files. Either run `npm run format` or narrow the gate;
   until then the CI signal is noise.

Deliberate exclusions (not bugs) live in
[limitations.md](./limitations.md).
