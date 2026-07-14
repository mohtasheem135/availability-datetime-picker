# Design decisions and invariants

The *why* behind the architecture. Anything listed as an **invariant** here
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
availability math runs on instants, the display zone can never change *what*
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

A calendar day is midnight-to-midnight *in the display zone* — 23 real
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

Calendar days that can't serve the active field are *visually* disabled and
`aria-disabled`, but not react-day-picker `disabled`: a tap runs
`onBlockedAttempt` and shows *why* (block label + release instant). The
state machine guarantees the tap can't select. Only `past` days get
`pointer-events-none` (nothing to explain).

## 8. Headless/styled split, and why hooks live in the package

The `core ← react ← ui` layering exists so (a) the engine can validate
server-side via the `/core` subpath, and (b) consumers can bring their own
UI on the exact state machines the styled components use. In the origin app
this was also a documented exception to its "all hooks in `hooks/`" rule —
package purity (NPM-liftability) outranked the app convention.

## 9. Styling: compiled Tailwind, namespaced tokens, scoped reset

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

1. **Two dead utility classes** — `shadow-focus-v2` (trigger active glow)
   and `after:bg-amber` (**partial-day dot renders invisible**). Origin-app
   tokens that missed the `bdp-` renaming pass; fix before publish. Details
   + suggested fixes in
   [styling-and-theming.md](./styling-and-theming.md#known-dead-classes-pre-publish-fix-list).
2. **No hook/component tests** — engine only
   ([testing.md](./testing.md#what-is-not-tested-known-coverage-gaps)).
3. **Comment drift** — a few file headers still reference the pre-rename
   package name (`@aetheraiapp/datetime-picker`, e.g. theme.css) and origin
   wording ("vehicle's time zone" in types.ts/range-calendar.tsx where the
   API is resource-agnostic).

Deliberate exclusions (not bugs) live in
[limitations.md](./limitations.md).
