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
