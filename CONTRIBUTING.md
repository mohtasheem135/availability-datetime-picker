# Contributing

Thanks for your interest! Issues and PRs are welcome.

## Setup

```bash
npm install
npm test          # engine test matrix
npm run test:tz   # same, under TZ=UTC and TZ=Pacific/Kiritimati
npm run build     # tsc + stylesheet + directive/CSS-collision gates
```

`examples/vite-playground` (`npm run dev -w vite-playground`) is the fastest
way to see changes.

## Ground rules

- **Layering:** `core/` stays pure TS (no React, no browser APIs beyond
  `Intl`); `react/` is headless; `ui/` is styled. Nothing imports upward.
- **Timezone policy:** values are UTC epoch ms everywhere; `timeZone` is
  display-only. Every engine change must pass `npm run test:tz`.
- **Styling:** utilities compile with Tailwind's `prefix(adp)` and ship
  **unlayered**; runtime theming tokens stay `--bdp-*`. Write classes as
  `adp:flex`, `adp:hover:bg-bdp-accent`. Never add global (unscoped) CSS —
  note _unlayered_ is not _unscoped_: the sheet is safe only because every
  selector is prefixed, so hand-written CSS must stay under `.bdp` roots.
  Three build guards enforce this (`check-css-collisions`, `check-css-classes`,
  and the `check-directives` RSC gate); a class with no backing token fails the
  build rather than silently producing no CSS.
- **RSC safety:** client modules keep `'use client'`; the directive gate
  checks dist. Anything importable from `/core` must stay server-safe.
- **Changelog:** user-facing changes add their entry to `CHANGELOG.md` under
  the unreleased heading, in the same PR.

## Releasing

Tag-driven. Bump `version` in `package.json`, add the matching `CHANGELOG.md`
section, commit, then push a tag:

```bash
git tag v1.1.0 && git push origin main --tags
```

`.github/workflows/release.yml` verifies the tag matches `package.json`,
re-runs the full gate set, and publishes with npm provenance. A mismatched tag
fails before anything reaches the registry.
