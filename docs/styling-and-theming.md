# Styling and theming

The components are written with Tailwind v4 utility classes, but **Tailwind
is a build-time tool only** — consumers import one compiled stylesheet
(`availability-datetime-picker/styles.css`) and need no CSS framework. The
whole system answers one constraint: _the shipped sheet must be safe to drop
into any app, in any import order_ — it must never restyle a consumer's
elements, and a consumer's CSS must never be able to break the picker.

## The cascade contract

Two rules, and they only work together:

1. **Utilities ship UNLAYERED.** Unlayered declarations outrank every cascade
   layer, so a consumer's Tailwind preflight (`button { background-color:
transparent }`) can never beat the picker's own styling — whatever order
   the stylesheets are imported in.
2. **Every utility is prefixed `adp:`.** The sheet contains `.adp\:flex`, never
   a bare `.flex`. Nothing it ships can match an element outside the picker,
   which is what makes rule 1 safe.

### Why not layered (the v1.0.0 defect)

Until 1.0.1 every rule lived in `@layer bdp.utilities`. Cascade layers sort by
**first declaration across the whole document**, so a consumer who imported the
package stylesheet before their own Tailwind pushed `bdp.*` _below_ their `base`
layer — and their preflight then beat the picker's own `.bg-bdp-primary`.
Selected days, the selected time slot and the range band rendered invisible:
white text on a transparent background.

A package cannot control its consumer's import order, so a design whose
correctness depends on it is broken by construction. Unlayering removes the
dependency entirely.

The obvious "just unlayer it" fix is a trap on its own: the sheet used to emit
~123 _bare_ utilities (`.flex`, `.px-3`, `.border`, and `.container` with five
breakpoint overrides). Unlayered, those would have overridden the consumer's own
`.px-3` and `.container` app-wide. The prefix is what makes unlayering safe, so
the two changes are one change.

### Why the prefix is `adp` and not `bdp`

Tailwind strips the configured prefix from any `--<prefix>-*` reference it finds
inside a theme value and resolves it as one of **its own** theme keys. Under
`prefix(bdp)`, `--radius-bdp-sm: var(--bdp-radius-sm, 10px)` is therefore read as
a lookup of stock `--radius-sm` — Tailwind materialises `--bdp-radius-sm: 0.25rem`
at `:root`, the 10px fallback never fires, and every `rounded-bdp-sm` silently
becomes 4px. It would also hijack a documented public token name.

So the three namespaces are deliberately distinct:

| Namespace | What it is                             | Who uses it                      |
| --------- | -------------------------------------- | -------------------------------- |
| `adp:*`   | compiled utility classes               | internal to the package          |
| `--bdp-*` | the runtime theming API                | **public** — consumers set these |
| `.bdp`    | scope class carrying the element reset | every package-rendered root      |

`prefix()` must sit on the **theme** import. It is a theme-level setting and is
silently ignored if placed only on the utilities import — the build still
succeeds and emits a stylesheet with nothing in it.

## The pipeline

```
src/styles/index.css  ──@tailwindcss/cli──►  dist/styles.css (minified)
   │
   ├─ @layer bdp.base, bdp.theme         (utilities are NOT layered)
   ├─ @import tailwindcss/theme.css     → layer(bdp.theme) source(none) prefix(adp)
   ├─ @import tailwindcss/utilities.css → source(none) prefix(adp)   ← unlayered
   ├─ @import ./theme.css               (the --bdp-* token map)
   ├─ @source '../ui'  '../react'       (ONLY package files are scanned)
   └─ the .bdp scoped element reset     (layer bdp.base)
```

Properties that fall out of this
([src/styles/index.css](../src/styles/index.css)):

1. **Utilities outrank any consumer preflight**, layered or not, in any import
   order — see the cascade contract above.
2. **The element reset stays in `bdp.base` on purpose.** `.bdp button` (0,1,1)
   outranks `.adp\:px-3` (0,1,0) on specificity, so if both were unlayered the
   reset would beat the utilities and padding inside the picker would vanish.
   The layer is what guarantees utilities win.
3. **Theme tokens stay in `bdp.theme`**, so a consumer's own unlayered `:root`
   block still overrides them — runtime theming is unchanged.
4. **`source(none)` + explicit `@source`** — only class usage inside `src/ui`
   and `src/react` is compiled in; the surrounding repo (or a consumer monorepo)
   can never leak classes into the sheet.
5. **No preflight.** The package must never restyle consumer elements.

## What a consumer can and cannot override

Import order no longer matters. "Nothing can override the picker" is _not_ what
this buys, and the distinction matters for the styling API:

```css
/* Works — (0,2,0) beats the package's (0,1,0). */
.bdp-day[data-status='blocked'] {
  background: repeating-linear-gradient(…);
}
.bdp-day.my-day {
  border-radius: 999px;
}
```

```jsx
/* A bare Tailwind utility passed through `classNames` will NOT win: the
   consumer's utilities are layered, the package's are not. Use `!`. */
classNames={{ day: '!bg-red-500' }}
```

A single unlayered consumer class ties the package at (0,1,0) and then resolves
by stylesheet order, which is not something to rely on.

## The scoped element reset (`.bdp`)

The components were _designed under_ Tailwind preflight (border-box sizing,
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
cannot be inherited. Consumers _with_ preflight see identical rules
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
  _generates_ utilities (`bg-bdp-primary`, `rounded-bdp-sm`, …) at build
  time.
- Level 2 (`--bdp-*`) is the **public theming API**: consumers retheme at
  runtime — no Tailwind, no rebuild — by setting `--bdp-*` properties.

**Theming is `:root`-level** ([limitations.md](./limitations.md) #5): the
popover/drawer/tooltips portal to `document.body`, so variables scoped to a
wrapper element never reach them. The full token table (names, defaults,
what each drives) is in [usage.md](./usage.md#5-theming).

Border **widths** ship as custom utilities (`adp:bw-hairline`,
`adp:bw-medium`) outside Tailwind's `border-*` color namespace, so
`adp:bw-medium adp:border-bdp-border-muted` composes cleanly and a consumer's
tailwind-merge never drops one of the pair. The popover pop-in animation is
vendored as `--animate-bdp-pop-in` (replaces the app's `tw-animate-css`
dependency).

## The optional Tailwind token entry (`./tailwind.css`)

Consumers who already use Tailwind can pull the `@theme` block into **their
own** build:

```css
@import 'tailwindcss';
@import 'availability-datetime-picker/tailwind.css';
```

That makes `bg-bdp-primary`, `rounded-bdp-lg`, `text-bdp-muted-foreground` real
utilities in their markup and in the pickers' `classNames` prop. Every one still
compiles to `var(--color-bdp-*)` → `var(--bdp-*, default)`, so runtime retheming
is unaffected. Tailwind tree-shakes to the tokens actually used.

It is emitted by [build-tailwind-entry.mjs](../scripts/build-tailwind-entry.mjs),
extracted from `theme.css` at build time so the two cannot drift, and it ships
the `@theme` block **only**. The `@utility` definitions are deliberately left
out: they compile to bare class names, so shipping them would define
`.scrollbar` and `.bw-hairline` app-wide in someone else's project — the exact
leak the `adp:` prefixing exists to prevent.

This entry is never required. `dist/styles.css` is self-contained.

### Why this is a token entry and not a "compile the picker in your Tailwind" mode

The obvious-looking design — have the consumer's Tailwind `@source` the
package's `dist/` and compile the picker's utilities itself, deduping against
their own — **cannot work**, and it is worth recording why so nobody rebuilds it.

Measured against Tailwind v4.3.2:

| Build                                         | Consumer's `.flex` / `.px-4` | Package's `.adp\:flex` |
| --------------------------------------------- | ---------------------------- | ---------------------- |
| consumer only, `@source`-ing the package dist | emitted                      | **silently dropped**   |
| consumer + a prefixed package import          | **gone — app unstyled**      | emitted                |
| the same, imports reversed                    | **gone — app unstyled**      | emitted                |

`@source` _does_ reach into a gitignored `node_modules` — that part works. The
blocker is that **`prefix()` is a global compiler setting**. The package's
shipped class strings are `adp:`-prefixed and only compile under `prefix(adp)`,
but declaring that prefix anywhere applies it to the entire build, so the
consumer's own unprefixed utilities stop compiling. Not an ordering artifact:
reversing the imports gives an identical result, and **every run emits zero
warnings**.

A separate compilation unit for the picker would sidestep the prefix, but its
output would be essentially identical to the `dist/styles.css` already shipped —
no dedupe is possible against prefixed classes — while adding a `node_modules`
scan to every consumer build. So the token entry is the whole of the value that
was actually available here.

## The build guards (enforced on every build and in CI)

These scripts assert the contract above. Together they cover both directions:
the sheet cannot affect the consumer, and the source cannot silently lose a
style.

| Script                                                          | Asserts                                                                                                                                                                                                                              |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [check-css-collisions.mjs](../scripts/check-css-collisions.mjs) | Every class selector is `adp:`-prefixed; every `:root` custom property is `--adp-*`; no utility sits inside a cascade layer. In short: **the sheet cannot reach a consumer's elements, and cannot be outranked by their preflight.** |
| [check-css-classes.mjs](../scripts/check-css-classes.mjs)       | Every class written in `src/ui` / `src/react` resolves to a rule in `dist/styles.css`. Catches the silent-drop failure below.                                                                                                        |
| [css-snapshot.mjs](../scripts/css-snapshot.mjs)                 | Not a build gate — a migration aid. Records `selector → declarations` before a mechanical rename and diffs after, proving only _names_ changed.                                                                                      |

`check-css-collisions.mjs` previously recompiled the same sources against stock
Tailwind and diffed declarations for shared selectors. That could only catch a
stock-_named_ class with custom _values_; it was structurally unable to notice
that ~123 bare `.flex` / `.px-3` / `.container` rules were being shipped at all,
which was the actual defect. It now checks **presence**, not values — the prefix
makes a value collision impossible by construction.

### The silent-drop failure this package keeps hitting

Tailwind does not error on a class it does not recognise. It emits nothing, and
the style is simply absent at runtime — invisible to `tsc`, to eslint, and to the
test suite. It has shipped twice:

- `bg-amber` — the partially-booked-day dot rendered with no marker at all.
- `shadow-focus-v2` — the trigger's focus glow, still missing today.

`check-css-classes.mjs` exists specifically for this. Any class in the source
with no matching rule in the built sheet fails the build, naming the file and
line. It is also what makes renaming class strings by hand a safe operation.

## Why not CSS-in-JS / plain CSS modules?

The source of this package is mirrored from a Tailwind app (see
[provenance-and-sync.md](./provenance-and-sync.md)); keeping the class
strings means the two trees differ only mechanically (token names), so
changes can be ported line-by-line. The compile-to-one-sheet approach keeps
the npm consumer story framework-free without rewriting the components.

## Known dead class (pre-publish fix list)

One utility class in the source has **no backing token in theme.css**, so
Tailwind generates nothing for it — it is a silent no-op in the shipped
sheet (verified against `dist/styles.css`):

1. `shadow-focus-v2` — [trigger-field.tsx](../src/ui/trigger-field.tsx), the
   `active` state. Leftover from the origin app (where `--shadow-focus-v2`
   exists in `globals.css`). The active border color still applies; only the
   focus glow is missing. Fix: add a `--shadow-bdp-focus` token + use
   `shadow-bdp-focus`, or drop the class.
   The partial-day dot was the same failure mode and is **already fixed**:
   [range-calendar.tsx](../src/ui/range-calendar.tsx) uses `after:bg-bdp-warning`
   against the `--bdp-warning` token, and the rule compiles into `dist/styles.css`.

`shadow-focus-v2` is an origin-app token that slipped through the `bdp-`
renaming pass. Nothing used to catch this class of bug — a dead class produces
_no_ CSS, so there is nothing for a collision checker to collide with. That gap
is now closed: [check-css-classes.mjs](../scripts/check-css-classes.mjs) reports
it as a `KNOWN_DEAD` entry on every build, so the debt stays visible, and any
_new_ dead class fails the build outright.
