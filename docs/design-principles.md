# Design principles

The visual and interaction rules every surface in `availability-datetime-picker`
follows. Read this before changing any `src/ui/` markup or `src/styles/`
token — a change that violates one of these rules will look wrong next to
every other surface even when it looks fine in isolation.

## 1. Soft geometry

- **Radius is always from the `--bdp-radius-*` scale** — xs 6px, sm 10px,
  md 14px, lg 20px (deliberately softer than stock Tailwind). Buttons and
  chips use `rounded-bdp-sm`; cards/popovers use `rounded-bdp-md/lg`.
  Never a sharp corner, never a hardcoded pixel radius.
- **Elevation is one shadow**: `--bdp-shadow-elevated`, a soft two-layer
  shadow reserved for the floating shell (popover/drawer/tooltips). Flat
  surfaces separate with borders, not shadows.

## 2. Quiet borders

- Two widths only: hairline (`--bdp-border-width-hairline`, 1px) for
  separators and resting fields, medium (1.5px) for emphasis/active fields.
- Two colors only: `--bdp-border-muted` (default) and
  `--bdp-border-muted-strong` (emphasis, drawer handle). Warm-grey, never
  pure grey or black.
- **Separators are single-sided.** A footer or section divider is a top
  hairline (`bdp-bw-hairline-t`), not a box. `bdp-bw-hairline` (all sides)
  is for genuinely boxed elements: inputs, tooltips, minute fields.
  History: pairing `border-t` with the all-sides utility painted a full
  sharp box around footers — the exact anti-pattern this rule exists for.

## 3. One accent, used sparingly

- `--bdp-primary` (default `#1b5eff`) marks exactly three things: the
  current selection, the primary CTA, and informational accents
  (suggestion banner icon). `--bdp-primary-dark` is its hover;
  `--bdp-primary-pale` is the tint for range bands and info surfaces.
- Destructive/invalid state is `--bdp-destructive` + `--bdp-red-pale`
  tint. Nothing else gets color; days/slots communicate with type,
  strikethrough, and opacity — not extra hues.

## 4. Text hierarchy in two colors

- `--bdp-foreground` for primary text, `--bdp-muted-foreground` for
  secondary (labels, hints, disabled reasons). Weight carries hierarchy:
  600–700 for values and CTAs, 400–500 for labels.
- Sizes stay small and tight: `text-xs` is the working size inside the
  picker; `text-sm` for trigger values; never larger inside the shell.

## 5. Footers are summaries, not chrome

Every picker's footer follows one shape: a top hairline separator, a
left-aligned selection summary (semibold, foreground), and right-aligned
quiet actions — text-button `Clear` (muted, foreground on hover) and, where
the shell doesn't auto-close, a filled `Done` (`bg-bdp-primary`,
`rounded-bdp-sm`). The whole bar is optional per instance via the
`showFooter` prop (default true) — hide it when the surrounding product
supplies its own summary/actions.

## 6. Explain, never trap

Interaction states are part of the design language:

- Blocked days render struck-through but **stay clickable**; the click
  produces a reason hint (`DayReasonHint`), never a selection and never a
  dead click.
- Disabled slots keep their label and carry a `reason`; the whole picker
  disabled state pairs greying with a `disabledReason` tooltip + line.
- Invalid values get a tinted notice plus a recovery path
  (`SuggestionBanner`) — an error without a next step is a design bug.

## 7. Every value routes through a token

No raw colors, radii, shadows, or border widths in component classes —
every visual constant is a `--bdp-*` custom property with a hardcoded
default (`src/styles/theme.css`), so consumers retheme at runtime on
`:root` without a rebuild. All class names and tokens are `bdp`-namespaced;
the build's CSS-collision guard enforces it.

## 8. Responsive by shell, not by component

Components never media-query themselves. The `PickerShell` decides popover
(≥ `mobileBreakpointPx`) vs bottom-sheet, `tabletBreakpointPx` decides two
months vs one, and the shell also decides **how many steps** the mobile flow
has. Content adapts by composition, keeping one source of truth for
breakpoints.

Sizing follows the same rule. The sheet carries `touch-density`, which sets
`--bdp-control-size` to 44px; the calendar and the slot list read that
property. Neither knows it is on a phone.

## 9. Mobile is a sequence of sheets

One job per sheet, and five rules that are not negotiable. Every one of them
exists because its absence was measured as a defect — see
[design-decisions.md](./design-decisions.md).

- **One scroll region per sheet.** This is the rule the others hang off. Two
  nested scrollers inside one draggable sheet let a downward swipe dismiss it
  and discard the selection. It is why the time list gets its own sheet
  rather than a section under the calendar, and why merging them back is a
  regression, not a simplification.
- **Height is declared, never derived.** A sheet sized to its content jumped
  ~190px the moment a date was picked. `'sheet'` is 85dvh, `'full'` is
  100dvh — and `dvh`, never `vh`, so a collapsing mobile URL bar cannot push
  the footer under the browser chrome.
- **44px minimum hit area** (WCAG 2.5.5, iOS HIG). The month grid is
  `w-full table-fixed` so seven columns clear it even at 320px.
- **One gutter, shared by every band.** Header, summary, calendar, slot list,
  prose and footer are all inset by `sheet-gutter`. Giving the calendar its
  own narrower inset so the cells could stay 44px was the wrong trade: the
  grid then started 12px left of the summary above it and read as overflowing
  its container. The utility resolves the conflict instead of picking a side —
  `min(16px, (100% - 7 * --bdp-control-size) / 2)`, so the gutter is the full
  16px on every phone from 344px up and only collapses (to 6px at 320px) when
  the alternative is a sub-44px cell. Percentages in `padding-inline` resolve
  against the containing block, so no band measures anything or media-queries
  itself — §8 again.
- **Open where the user can act.** A month grid starts on the 1st, so opening
  the calendar on the 23rd front-loads three rows of past days — measured at
  22 dead cells, enough to push today off a 320px screen before the user has
  done anything. The list scrolls to the first day that can actually be
  picked, or to an existing selection when there is one.
- **Chrome that repeats is chrome that is wrong.** The weekday row is pinned
  once above the scroll region rather than rendered inside every month grid:
  seven labels that appear twice on one screen, and scroll away as soon as
  you flick, are worse than useless.
- **The header names the step; the footer keeps the summary.** Never both.
- **The header carries what the sheet hides.** A sheet covers the trigger
  fields, so anything they offered has to reappear in it: the summary bar
  re-targets endpoints and opens a time directly. Any surface that covers a
  control owes back a way to reach it. Note the limit — this is about
  restoring what the sheet took away, not about handing the viewer new
  controls. Sheet height was never on the triggers, so it is the
  integrator's, set by `mobile.fullScreen`.
- **The sheet reserves the home-indicator inset**, not the footer inside it.
  `safe-bottom` is a plain `padding-bottom`, so on a footer it silently
  overrode `py-*` — desktop included.
