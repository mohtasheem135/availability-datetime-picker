# Provenance and the sync contract

This repo is the **npm extraction** of a picker package built inside a
production application. Understanding that origin explains several
otherwise-odd facts: the "case NN" comments, the occasional "vehicle"
wording, the Tailwind-class styling approach, and why some changes must be
mirrored between two repos.

## Origin

The package was developed as
`components/booking-datetime-picker/` inside **ht-consumer-web**
(`~/work/consumer-website`), a Next.js App Router consumer + host dashboard
for a car-rental platform. There it is the app-wide rule for ALL date/time
selection UI: the renter booking card, host booking cards, block-dates and
snooze forms, edit-trip flows, the find-cars search pill
(`trigger='search-bar'`), a bookings list filter (`DateOnlyRangePicker`), a
late-return picker (minute precision), and fleet maintenance date fields
(`SingleDatePicker`).

It was written to be NPM-liftable from day one: **nothing in the package
imports app modules** (icons and `cx` are vendored for exactly this reason),
and its hooks live in-package as a documented exception to the app's
"all hooks in `hooks/`" convention.

## Source-of-truth status (as of 2026-08)

**This repo is now the source of truth.** The app folder
`components/booking-datetime-picker/` no longer exists in ht-consumer-web, and
every release since 1.0.0 has been developed here. The sync contract below is
history, kept because it explains the "case NN" comments and the occasional
"vehicle" wording — not an instruction to go and edit two trees.

Earlier this said the app folder remained authoritative until publish. That
stopped being true once 1.1.0–1.3.0 landed repo-first; leaving it in place
only sent readers looking for a directory that is not there.

## What differs between the two trees (mechanical only)

The app's `components/booking-datetime-picker/` and this repo's `src/`
should stay behaviourally identical. The intended differences:

| Area            | App folder                                                                                                                                                        | This repo                                                                                                                                                     |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Styling classes | app design-system tokens (`bg-primary`, `rounded-sm`, `bw-hairline`, `shadow-elevated`, `bg-amber`, `shadow-focus-v2`, …) assuming the app's Tailwind + preflight | `bdp-`namespaced classes over runtime `--bdp-*` variables; no preflight; scoped `.bdp` element reset (see [styling-and-theming.md](./styling-and-theming.md)) |
| Stylesheet      | none (app's `globals.css` provides tokens)                                                                                                                        | `src/styles/` build entry + tokens → shipped `dist/styles.css`                                                                                                |
| Barrels         | single `index.ts`                                                                                                                                                 | `src/index.ts` (expanded) + `src/core/index.ts` for the server-safe `/core` subpath                                                                           |
| Hook signatures | inferred return types                                                                                                                                             | explicit exported return types (public API surface)                                                                                                           |
| Docs            | `README.md` + `USAGE.md` + `NOT-HANDLED.md` (app-specific recipes)                                                                                                | `README.md` + `docs/usage.md` + `docs/limitations.md` (app references generalized) + this internals set                                                       |
| Packaging       | n/a                                                                                                                                                               | `package.json`, tsconfig.build, scripts/, examples/, CI, release tagging                                                                                      |

When porting a change from the app: apply it line-by-line, rename tokens to
their `bdp-` equivalents, and check the class has a backing token in
[src/styles/theme.css](../src/styles/theme.css) — **two app tokens already
slipped through without one** (see
[design-decisions.md](./design-decisions.md#12-known-issues-current-concrete)).

## The "case NN" numbering

Comments and test names reference numbered cases (case 2, case 8, case 17,
case 21, …). These refer to the origin app's booking-date behaviour
analysis, `docs/vehicle-booking-date-anaalysys.md` in ht-consumer-web
(filename typo is in the actual file) — a 22-case matrix of everything a
booking picker must get right, each mapped to how this package handles it
(table in the app folder's README, mirrored by the test suite here — see
[testing.md](./testing.md)). The numbering is kept in this repo because it
is woven through comments and tests and gives every rule a stable, greppable
name. Notable ones:

- **case 21** — the half-open meaning of a block's `end`. In the app, the
  backend contract assumption is isolated in one mapper
  (`lib/utils/map-blocked-dates-utils.ts`, marked `ASSUMPTION(case-21)`);
  the package states the same contract in
  [src/core/blocks.ts](../src/core/blocks.ts) and pins it with tests.
- **case 9** — "calendar vs CTA disagree" → the one-engine invariant.
- **case 16** — malformed input surfaced, never dropped.

## Lessons the extraction surfaced (recorded so they aren't relearned)

1. **The components assume Tailwind preflight** — without it, buttons keep
   UA backgrounds/borders and `box-sizing` breaks layout. Hence the scoped
   `.bdp` reset in the shipped sheet.
2. **Theming must be `:root`-level** — the popover/drawer portal to
   `<body>`, so wrapper-scoped CSS variables never reach them.
3. In the app tree, `border-medium` in picker-shell.tsx is a dead class
   (never mapped to a token); the popover border there comes from
   `shadow-elevated` alone. The extraction's equivalent surface uses
   `border-bdp-border-muted` — but the extraction has its **own** dead
   class (`shadow-focus-v2`), the same failure mode in the other direction.

## App-side integration patterns (context for reading origin code)

Not part of this package, but useful when comparing against the origin:

- The app's reference integration is `useVehicleAvailability`
  (`hooks/renter/`), which supplies zone, mapped blocks, engine config, and
  verdict from one place; blocked dates reach the picker only via the
  `mapBlockedDates` adapter (backend epoch-seconds → `RawBlockInput` ms).
- App boundary rule: epoch **milliseconds** inside picker code, epoch
  **seconds** at URL/API boundaries, converted only in adapters.
- The app passes the **viewer's** zone as `timeZone` (product decision —
  no resource-local display); the engine's zone-parameterization and the
  zone hints exist so other consumers can choose differently.
