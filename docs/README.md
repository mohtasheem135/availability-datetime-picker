# Documentation map

Complete documentation for `availability-datetime-picker`, written so that a
human contributor **or a coding agent** can review, analyse, and modify the
codebase without prior context. Start here.

## Reading order

| Doc                                                  | Read it to understand…                                                                                                                                 |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [architecture.md](./architecture.md)                 | The three-layer design, every file's role, data flow, entry points, and dependency rules. **Read this first.**                                         |
| [core-engine.md](./core-engine.md)                   | The pure availability engine: types, interval semantics, day classification, slot enumeration, validation, suggestions.                                |
| [react-hooks.md](./react-hooks.md)                   | The headless layer: the four state-machine hooks, the anti-wipe contract, controlled/uncontrolled value handling.                                      |
| [ui-components.md](./ui-components.md)               | The styled layer: every component, its props, the responsive shell, the calendar styling strategy.                                                     |
| [styling-and-theming.md](./styling-and-theming.md)   | The CSS pipeline: Tailwind-v4-at-build-time, the unlayered `adp:`-prefixed cascade contract, the `--bdp-*` token indirection, the scoped `.bdp` reset. |
| [build-tooling-and-ci.md](./build-tooling-and-ci.md) | Build pipeline, the three guard scripts, package exports, CI matrix, release automation, examples-as-gates.                                            |
| [testing.md](./testing.md)                           | The engine test matrix, the timezone-independence requirement, what is and is not covered.                                                             |
| [design-decisions.md](./design-decisions.md)         | The invariants and the _why_ behind them — what must not be broken by future changes, plus known issues.                                               |
| [design-principles.md](./design-principles.md)       | The visual/interaction rules for `src/ui/`: geometry, borders, accent use, footers, explain-don't-trap, token routing.                                 |
| [performance.md](./performance.md)                   | Measured bundle sizes (per entry, gzip), dependency impact, engine benchmarks, render-path characteristics, methodology.                               |
| [provenance-and-sync.md](./provenance-and-sync.md)   | Where this code came from (extraction from a production app), the sync contract with the origin repo, and the "case NN" numbering.                     |

Post-mortems — what broke, why the gates missed it, and what now prevents a
repeat:

- [postmortems/2026-07-cascade-layer.md](./postmortems/2026-07-cascade-layer.md) — selections rendered invisible under Tailwind in 1.0.0. Cascade layers, the trap in the obvious fix, and four further defects found alongside it.

User-facing docs (kept separate from the internals set above):

- [usage.md](./usage.md) — practical how-to: component decision table, quick-starts, config cookbook, theming table, troubleshooting.
- [styling-api.md](./styling-api.md) — the three styling handles: `--bdp-*` tokens, `bdp-*` hook classes + `data-*` state attributes, and the `classNames` part map. Includes the specificity contract (why Tailwind classes need `!`).
- [timezone-scenarios.md](./timezone-scenarios.md) — plain-English guide to the `timeZone` prop: what it does, what breaks if you pass the viewer's zone instead of the resource's, and the storage/validation/email rules that follow. Worked examples with real numbers.
- [limitations.md](./limitations.md) — explicit exclusions and what closing each one would take.
- [../README.md](../README.md) — npm-facing overview: install, quick start, component table.
- [../CONTRIBUTING.md](../CONTRIBUTING.md) — contributor workflow.

## The package in one paragraph

`availability-datetime-picker` is a React date/time-picking library for
booking-style products (car rental, lodging, equipment hire), built around a
single idea borrowed from Turo/Airbnb: **an invalid selection must be
unselectable, not caught-and-wiped after the fact**. Blocked periods, minimum
trip duration, lead time, and booking horizon are enforced _while picking_ —
the calendar day states, the time-slot lists, the CTA verdict, and the
deep-link validation all derive from one pure engine
([src/core/engine.ts](../src/core/engine.ts)), so no two surfaces can ever
disagree about availability. On top of the engine sit headless hooks
(`src/react/`) and four styled components (`src/ui/`): a trip-range picker
with pickup/return times, a single date+time picker (30-min slots or exact
minute), a single date picker, and a date-only range picker.

## Five facts that prevent most misreadings

1. **All math is over UTC epoch milliseconds** (`Instant`). The `timeZone`
   prop is _display-only_ — it decides where calendar days begin/end and how
   labels read; it never converts a value. See
   [design-decisions.md](./design-decisions.md#timezone-policy).
2. **Blocks are half-open `[start, end)`** — `end` is the exact instant the
   resource is free again. A trip may touch a block boundary exactly (unless
   `turnaroundMinutes > 0`).
3. **Date-only values are `DayKey` strings** (`'yyyy-MM-dd'`), never `Date`
   objects — a string is zone-unambiguous.
4. **Blocked calendar days stay clickable.** They are _not_ react-day-picker
   `disabled` days: a tap explains _why_ the day is unavailable, and the
   state machine guarantees the click cannot produce a selection.
5. **The engine test matrix must pass under any runtime zone** —
   `TZ=UTC` and `TZ=Pacific/Kiritimati` are both exercised in CI. A change
   that passes in one zone but not the other has broken the zone-free math.

## Repo layout at a glance

```
src/
  core/     Pure TS availability engine — zero React, zero 'use client'.
  react/    Headless hooks ('use client') over the engine.
  ui/       Styled components ('use client') over the hooks.
  styles/   Tailwind v4 build entry + design tokens → dist/styles.css.
  cli/      `init` setup command (Node-only; the one place Node globals resolve).
  index.ts  Main entry (everything). core/index.ts backs the /core subpath.
scripts/    Post-build guards: ESM extensions, 'use client', CSS collisions.
examples/   vite-playground (no Tailwind), next-ssr (RSC/SSR), and
            tailwind-consumer (hostile Tailwind cascade) — all CI gates.
docs/       You are here.
dist/       Build output (gitignored; regenerated by `npm run build`).
```
