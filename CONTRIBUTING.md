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
- **Styling:** custom tokens/utilities must be `bdp`-namespaced (the CSS
  collision gate enforces stock-name/custom-value conflicts). Never add
  global (unscoped) CSS — the element reset lives under `.bdp` roots only.
- **RSC safety:** client modules keep `'use client'`; the directive gate
  checks dist. Anything importable from `/core` must stay server-safe.
- **Changesets:** user-facing changes need `npx changeset` in the PR.

## Releasing

Merges to `main` with changesets open a release PR (version bump +
CHANGELOG); merging that PR publishes to npm with provenance.
