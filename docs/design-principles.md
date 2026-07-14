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
(≥ `mobileBreakpointPx`) vs bottom-sheet drawer, and `tabletBreakpointPx`
decides two months vs one. Content adapts by composition (stacked sections
on mobile), keeping one source of truth for breakpoints.
