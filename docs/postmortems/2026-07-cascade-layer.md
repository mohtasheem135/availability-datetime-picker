# Post-mortem: selections rendered invisible under Tailwind (1.0.0)

**Reported** 2026-07-19 · **Fixed** 2026-08-23 · Affects `availability-datetime-picker@1.0.0`

## Symptom

In Next.js apps using Tailwind, selected days, the selected time slot and the range band rendered
as white text on a transparent background. A consuming app worked around it by pinning a CSS
import order and appending `bdp` to its own `@layer` statement.

## Cause

The package shipped everything inside `@layer bdp.base / bdp.theme / bdp.utilities`. Cascade layers
sort by **first declaration across the whole document**, so a consumer importing the package
stylesheet _before_ their own Tailwind registered `bdp.*` first — which sorts it **below** `base`.
Their preflight (`button { background-color: transparent }`) then beat the package's own
`.bg-bdp-primary`.

Layers trump specificity entirely, so nothing the package could do _inside_ its layer would win.

## The fix, and the trap in the obvious version of it

The incident report recommended emitting the utilities unlayered. **That alone would have been
worse.** The sheet contained ~123 bare global utilities — `.flex`, `.px-3`, `.border`, `.truncate`,
and a full `.container` family — and unlayering them would have let the package override the
consuming app's own identically-named classes, app-wide. The low layer had been accidentally
shielding consumers from that.

The fix is **unlayer + prefix, together**: utilities are emitted outside any layer _and_ compiled
with Tailwind's `prefix(adp)`, so they are `.adp\:flex`, never `.flex`. The prefix is what makes
unlayering safe.

The `.bdp`-scoped element reset deliberately **stays** in `@layer bdp.base`. `.bdp button` is
(0,1,1) and `.adp\:px-3` is (0,1,0); unlayering both would let the reset beat the utilities and
padding inside the picker would vanish. The layer is precisely what guarantees utilities win.

## Two things the spike caught that the plan had wrong

1. **`prefix()` is a theme-level setting.** Placed on the `utilities.css` import alone it is
   _silently ignored_ — the build produced a 394-byte stylesheet containing nothing but
   `.container`. It has to go on the `theme.css` import.
2. **The prefix must not be `bdp`.** Under `prefix(bdp)`, Tailwind strips the prefix from any
   `--bdp-*` reference inside a theme value and resolves it as its own key, so
   `--radius-bdp-sm: var(--bdp-radius-sm, 10px)` materialised `--bdp-radius-sm: 0.25rem` — the
   fallback never fires and every `rounded-bdp-sm` silently becomes 4px instead of 10px, while
   hijacking a documented public token name. Hence `adp:` for compiled utilities, `--bdp-*` for the
   public theming API, `.bdp` for the scope class: three distinct namespaces.

## Four further defects found while fixing this one

|     | Defect                                                                                                                                                                                                      |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D2  | The `@layer bdp.base, bdp.theme, bdp.utilities;` statement was **never emitted** — Tailwind consumed it without re-emitting. `docs/styling-and-theming.md` documented it as a shipped guarantee for months. |
| D3  | ~123 bare global utilities shipped, six of them a `.container` family generated from the word "container" in a JSDoc comment — `@source` glob-scans raw file _text_.                                        |
| D4  | 14 stock Tailwind `:root` variables leaked, including `--spacing`, which backs a Tailwind v4 consumer's whole spacing scale.                                                                                |
| D5  | `build` never cleaned `dist/`, so the tarball shipped three orphan modules from a pre-1.0.0 filename.                                                                                                       |

## Why CI never caught it

Both example apps deliberately shipped **without Tailwind**, so neither had a preflight or an
`@layer` statement to conflict with. `picker-cookbook`'s stylesheet is entirely unlayered. This bug
class was structurally invisible to every gate in the repo.

## What now prevents a regression

- **`examples/tailwind-consumer`** — Next 16 + Tailwind v4, its own `@layer` statement, package
  sheet imported first: the exact hostile configuration. `scripts/assert-cascade.mjs` asserts the
  package's utilities are unlayered _and_ that the consumer's preflight is layered, so the gate
  cannot become vacuous if someone drops Tailwind from the example.
- **`scripts/check-css-collisions.mjs`** — rewritten from a value-diff to a presence check: every
  class selector must be `adp:`-prefixed, every `:root` custom property `--adp-*`, no utility
  inside any layer.
- **`scripts/check-css-classes.mjs`** — every class token written in source must resolve in the
  shipped sheet. Tailwind emits nothing and warns nothing for an unrecognised class, and this
  package had already shipped that failure twice (`bg-amber`, `shadow-focus-v2`).

Both gates were verified by re-introducing the defect and confirming they fail.

## Lessons

- **A gate that cannot see a failure mode is not a gate.** Two example apps and a docs site all
  built cleanly through a bug that made the product unusable, because none of them had the one
  ingredient required to trigger it.
- **Tailwind fails silently in both directions** — an unknown class emits nothing, and an ignored
  `prefix()` emits nothing. Neither warns. Every assumption about it in this repo is now asserted
  by a script rather than believed.
- **"Namespaced, collision-proof" was documented in both directions and was only true in one.**
  The docs claimed consumer CSS could never reach the picker's internals; that was false, and is
  now the basis of a supported feature (see [styling-api.md](../styling-api.md)).

Consumer-facing migration notes live in `package-css-layer-issue.md` at the workspace root.
