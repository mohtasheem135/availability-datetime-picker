# availability-datetime-picker

Releases are cut by bumping `version` in `package.json`, adding the section
here, then pushing a matching `v*` tag — see
[docs/build-tooling-and-ci.md](./docs/build-tooling-and-ci.md#release).

## 1.1.0

### Fixed — selections rendered invisible under Tailwind

1.0.0 shipped its utilities inside `@layer bdp.utilities`. Cascade layers sort by
first declaration across the whole document, so a consumer who imported the
package stylesheet **before** their own Tailwind got `bdp.*` sorted below `base`
— and their preflight (`button { background-color: transparent }`) then beat the
picker's own fills. Selected days, the selected time slot and the range band
rendered as white text on a transparent background.

Utilities now ship **unlayered** and Tailwind-`prefix(adp)`-compiled, so:

- import order no longer matters, in any consumer;
- the sheet still cannot restyle your app — every utility is prefixed
  (`.adp\:flex`, never a bare `.flex`) and the element reset stays scoped to
  `.bdp` roots.

Four further defects found while fixing it are also resolved: the `@layer`
statement was never actually emitted; ~123 bare global utilities shipped
(including a `.container` family generated from the word "container" in a JSDoc
comment); 14 stock Tailwind `:root` variables leaked, `--spacing` among them; and
the build never cleaned `dist/`, so the published tarball carried orphan modules
from a pre-1.0.0 filename.

**If you worked around this** by pinning the import order or adding `bdp` to your
`@layer` statement, you can remove both. Keeping them is harmless — the layer
simply no longer exists. Full write-up:
[docs/postmortems/2026-07-cascade-layer.md](./docs/postmortems/2026-07-cascade-layer.md).

### Added — a styling API

Three handles, cheapest first: `--bdp-*` tokens, `bdp-*` hook classes with
`data-*` state, and a `classNames` part map.

```css
.bdp-day[data-status='blocked'] {
  background-image: repeating-linear-gradient(…);
}
.bdp-slot[data-reason='lead-time'] {
  display: none;
}
```

```tsx
<DateTimeRangePicker classNames={{ daySelected: 'my-day', popover: 'my-skin' }} />
```

New export: the `PickerClassNames` type. `classNames` is accepted by all four
entry components and `SuggestionBanner`; you may pass an inline object literal,
as the package freezes its identity internally.

Because our utilities are unlayered at `(0,1,0)`, a single consumer class only
_ties_ and resolves by stylesheet order — use a two-part selector, and use
Tailwind's `!` modifier when passing utilities through `classNames`. Full
reference in [docs/styling-api.md](./docs/styling-api.md).

### Added — `npx availability-datetime-picker init`

Detects Next.js (App or Pages Router) or Vite, shows the exact line it wants to
add and where, and asks before writing. Idempotent; `--yes` and `--dry-run`
supported; zero dependencies of its own.

### Added — `availability-datetime-picker/tailwind.css`

Optional. Adds the picker's design tokens to a consumer's **own** Tailwind build,
so `bg-bdp-primary` / `rounded-bdp-lg` work in your markup and in `classNames`.
Never required — the shipped stylesheet remains self-contained.

### Possibly breaking, if you styled the picker's internals

The compiled class names changed: `.bg-bdp-primary` is now
`.adp\:bg-bdp-primary`, `.flex` is now `.adp\:flex`, and the `bdp-bw-*` /
`bdp-scroll` utilities were renamed. These were never a documented API, but the
most common workaround for the bug above was a hand-written `.bg-bdp-primary`
rule — that rule will stop matching. Move any such CSS onto the new hook classes,
which _are_ a supported API and are stable across builds.

## 1.0.0

### Major Changes

- Renamed the `BookingDateTimePicker` component to `DateTimeRangePicker` — a
  domain-neutral name that describes what it is (a date+time range picker)
  rather than one use case. The associated public types are renamed to match:
  `BookingDateTimePickerProps` → `DateTimeRangePickerProps` and
  `BookingValueOf` → `DateTimeRangeValueOf`.

  **BREAKING:** update imports and JSX from `BookingDateTimePicker` to
  `DateTimeRangePicker` (and the two type names above). The headless layer is
  unchanged — `useBookingPicker` and its `BookingValue` type keep their names.

### Minor Changes

- `timeZone` is now optional on every styled component, the `EngineConfig`, and
  the `dateOnlyConfig` / `singleInstantConfig` presets. When omitted, the engine
  falls back to the runtime's own zone (the browser's on the client, the host's
  on a server) via the new exported `resolveTimeZone` helper. Passing an
  explicit `timeZone` keeps the previous behaviour, so this is backward
  compatible.

### Patch Changes

- Fixed two `DateTimeRangePicker` slot-panel bugs during return selection:
  - While picking the return (phase "Select a return date") the time column
    showed the **pickup** slot list, which is only gated by window/blocks/lead
    time — not by `pickup + minRentalMinutes`. Times before the pickup and
    inside the minimum-rental gap therefore looked selectable. The panel now
    mirrors the edited field and previews **return** slots for the earliest
    valid return day, so nothing below the minimum-rental gap is offered.
  - The slot list only auto-scrolled when the calendar day changed, so an
    auto-selected time (e.g. the first legal return) could stay off-screen when
    the list swapped fields on the same day. It now scrolls to the
    selected/first enabled slot on selection changes too, guarded so a normal
    click never jerks the list.
