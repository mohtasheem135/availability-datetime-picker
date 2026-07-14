# Styling and theming

The components are written with Tailwind v4 utility classes, but **Tailwind
is a build-time tool only** — consumers import one compiled stylesheet
(`availability-datetime-picker/styles.css`) and need no CSS framework. The
whole system is designed around one constraint: *the shipped sheet must be
safe to drop into any app* — no global resets, no class-name collisions with
a consumer's own Tailwind, retheme without rebuild.

## The pipeline

```
src/styles/index.css  ──@tailwindcss/cli──►  dist/styles.css (minified)
   │
   ├─ @layer bdp.base, bdp.theme, bdp.utilities   (fixed layer order)
   ├─ @import tailwindcss/theme.css     → layer(bdp.theme)     source(none)
   ├─ @import tailwindcss/utilities.css → layer(bdp.utilities) source(none)
   ├─ @import ./theme.css               (the --bdp-* token map)
   ├─ @source '../ui'  '../react'       (ONLY package files are scanned)
   └─ the .bdp scoped element reset     (layer bdp.base)
```

Three properties fall out of this
([src/styles/index.css](../src/styles/index.css)):

1. **Named low-priority cascade layers.** Every shipped rule lives in a
   `bdp.*` layer, so any *unlayered* consumer rule outranks ours by design.
   The layer order (`base < theme < utilities`) also guarantees every
   utility outranks the element reset.
2. **`source(none)` + explicit `@source`** — only class usage inside
   `src/ui` and `src/react` is compiled in; the surrounding repo (or a
   consumer monorepo) can never leak classes into the sheet.
3. **No preflight.** The package must never restyle consumer elements.

## The scoped element reset (`.bdp`)

The components were *designed under* Tailwind preflight (border-box sizing,
zeroed button/select chrome, margin-less `p`). Without preflight the shipped
sheet reproduces exactly that subset, scoped under a `.bdp` root class:

```css
@layer bdp.base {
  .bdp, .bdp * { box-sizing: border-box; border: 0 solid currentColor; }
  .bdp button, .bdp select { font: inherit; background: transparent; … }
  …
}
```

`bdp` must sit on **every package-rendered root, including portalled
content** (popover content, drawer content, tooltip content, the standalone
`SuggestionBanner`) — portals escape the trigger's DOM subtree, so the class
cannot be inherited. Consumers *with* preflight see identical rules
(idempotent); consumers without get correct rendering. When adding any new
portalled surface, add `bdp` to its content class — grep for existing usage
(`'bdp '` prefix in picker-shell.tsx, time-slot-list.tsx,
suggestion-banner.tsx).

## The token system — two-level indirection

[src/styles/theme.css](../src/styles/theme.css) defines every Tailwind theme
variable as a pointer to a **runtime** custom property with a hardcoded
default:

```css
@theme {
  --color-bdp-primary: var(--bdp-primary, #1b5eff);
  --radius-bdp-sm:     var(--bdp-radius-sm, 10px);
  …
}
```

- Level 1 (`--color-bdp-*`, `--radius-bdp-*`, …) exists so Tailwind
  *generates* utilities (`bg-bdp-primary`, `rounded-bdp-sm`, …) at build
  time.
- Level 2 (`--bdp-*`) is the **public theming API**: consumers retheme at
  runtime — no Tailwind, no rebuild — by setting `--bdp-*` properties.

**Theming is `:root`-level** ([limitations.md](./limitations.md) #5): the
popover/drawer/tooltips portal to `document.body`, so variables scoped to a
wrapper element never reach them. The full token table (names, defaults,
what each drives) is in [usage.md](./usage.md#5-theming).

Border **widths** ship as custom utilities (`bdp-bw-hairline`,
`bdp-bw-medium`) outside Tailwind's `border-*` color namespace, so
`bdp-bw-medium border-bdp-border-muted` composes cleanly and a consumer's
tailwind-merge never drops one of the pair. The popover pop-in animation is
vendored as `--animate-bdp-pop-in` (replaces the app's `tw-animate-css`
dependency).

## The collision policy (enforced by CI)

Policy: **custom-valued utilities must use namespaced names (`bdp-*`);
any stock-named utility that ends up in `dist/styles.css` must be
byte-identical to stock Tailwind output.** A stock-named class with custom
declarations (e.g. a custom-valued `.rounded-sm`) would fight the consumer's
own Tailwind sheet with import-order-dependent results.

[scripts/check-css-collisions.mjs](../scripts/check-css-collisions.mjs)
enforces this on every build: it recompiles the same sources against *stock*
Tailwind (no theme.css) into a reference sheet, then diffs the declarations
of every selector both sheets share. See
[build-tooling-and-ci.md](./build-tooling-and-ci.md).

## Why not CSS-in-JS / plain CSS modules?

The source of this package is mirrored from a Tailwind app (see
[provenance-and-sync.md](./provenance-and-sync.md)); keeping the class
strings means the two trees differ only mechanically (token names), so
changes can be ported line-by-line. The compile-to-one-sheet approach keeps
the npm consumer story framework-free without rewriting the components.

## Known dead classes (pre-publish fix list)

Two utility classes in the source have **no backing token in theme.css**, so
Tailwind generates nothing for them — they are silent no-ops in the shipped
sheet (verified against `dist/styles.css`):

1. `shadow-focus-v2` — [trigger-field.tsx](../src/ui/trigger-field.tsx), the
   `active` state. Leftover from the origin app (where `--shadow-focus-v2`
   exists in `globals.css`). The active border color still applies; only the
   focus glow is missing. Fix: add a `--shadow-bdp-focus` token + use
   `shadow-bdp-focus`, or drop the class.
2. `after:bg-amber` — [range-calendar.tsx](../src/ui/range-calendar.tsx),
   the partial-day dot. In the origin app `bg-amber` is an app token; here
   the pseudo-element renders **transparent, making the partial-day
   indicator invisible**. Fix: add `--color-bdp-amber` (e.g. `#f59e0b`
   default, themeable) and use `after:bg-bdp-amber`.

Both are origin-app tokens that slipped through the `bdp-` renaming pass.
The collision checker cannot catch these (they produce *no* CSS, so there is
nothing to collide); a "does every class in src/ui exist in dist/styles.css"
audit script would.
