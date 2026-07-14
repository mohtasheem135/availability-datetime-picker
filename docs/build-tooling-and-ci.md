# Build, tooling, and CI

## Package shape ([package.json](../package.json))

- **Name**: `availability-datetime-picker` (renamed from the working title
  `@aetheraiapp/datetime-picker`; a few comments may still say the old
  name). Version 0.1.0, MIT.
- **ESM-only** (`"type": "module"`), no CommonJS build
  ([limitations.md](./limitations.md) #8).
- **Exports**:
  - `.` → `dist/index.js` (+ types) — everything.
  - `./core` → `dist/core/index.js` — server-safe engine subpath
    (`typesVersions` covers TS resolution modes that ignore `exports`).
  - `./styles.css` → `dist/styles.css`.
- `"sideEffects": ["*.css"]` — JS is fully tree-shakable; the stylesheet is
  the only side-effectful import.
- Peers: `react`/`react-dom` `>=18 <20`. Node `>=18`.
- Workspaces: `examples/*` (the examples consume the package by workspace
  link and act as CI gates).

## Build pipeline (`npm run build`)

```
build:js   tsc -p tsconfig.build.json        # plain tsc → dist/, .d.ts + maps
           node scripts/fix-extensions.mjs   # ESM specifier repair
build:css  tailwindcss -i src/styles/index.css -o dist/styles.css --minify
gates      node scripts/check-directives.mjs
           node scripts/check-css-collisions.mjs
```

Plain `tsc` (no bundler) is deliberate: it **preserves the per-file
`'use client'` directives** verbatim, which bundler-based builds routinely
strip or hoist incorrectly. Tests are excluded via `tsconfig.build.json`.

### The three guard scripts

| Script                                                       | Failure it prevents                                                                                                                                      |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [fix-extensions.mjs](../scripts/fix-extensions.mjs)          | tsc emits our extensionless relative imports verbatim; bundlers resolve them but **plain Node ESM does not**. Rewrites every relative specifier in `dist/` (`.js` and `.d.ts`) to end in `.js`. |
| [check-directives.mjs](../scripts/check-directives.mjs)      | A client module losing its `'use client'` directive in the emitted output → RSC consumers crash at runtime with hooks-in-server-component errors. Asserts the directive heads every `dist/react/*` and `dist/ui/*` module, minus an explicit `SERVER_SAFE` allowlist (`ui/icons.js`, `ui/cx.js` — no hooks, no browser APIs). |
| [check-css-collisions.mjs](../scripts/check-css-collisions.mjs) | Shipping a stock-named Tailwind utility with custom declarations (would fight the consumer's own Tailwind sheet, import-order-dependent). Recompiles the same sources against stock Tailwind and diffs shared selectors' declarations. Policy details in [styling-and-theming.md](./styling-and-theming.md#the-collision-policy-enforced-by-ci). |

`prepublishOnly` runs the full build **plus `publint`** (package-shape
lint).

## Scripts quick reference

| Command                | What                                                                     |
| ---------------------- | ------------------------------------------------------------------------ |
| `npm test`             | `vitest run` — the engine matrix ([testing.md](./testing.md))            |
| `npm run test:tz`      | the same suite under `TZ=UTC` **and** `TZ=Pacific/Kiritimati`            |
| `npm run typecheck`    | `tsc --noEmit` (strict)                                                  |
| `npm run lint`         | eslint (typescript-eslint + react-hooks) over `src`                      |
| `npm run format[:check]` | prettier                                                               |
| `npm run build`        | full pipeline above                                                      |
| `npm run changeset`    | add a changeset (release notes + semver intent)                          |

## CI ([.github/workflows/ci.yml](../.github/workflows/ci.yml))

Two jobs on push to `main` and on PRs:

**checks** (Node 22): lint → typecheck → format:check → build (includes the
directive + CSS gates) → `publint` → `attw --pack` (Are The Types Wrong,
excluding the `./styles.css` entrypoint) → build both examples:

- `vite-playground` — a **no-Tailwind** consumer; catches "component
  accidentally depends on app CSS" regressions and demos runtime retheming.
- `next-ssr` — a Next.js App Router consumer; catches lost `'use client'`
  directives and server-import poisoning (it renders the `/core` engine in
  a server component and the pickers in client components).

**test** — matrix: Node `20, 22` × `TZ: UTC, Pacific/Kiritimati`, running
the vitest suite. Kiritimati (UTC+14, no DST) is the far-edge zone: math
that accidentally leans on the runtime zone breaks loudly there.

## Release ([.github/workflows/release.yml](../.github/workflows/release.yml))

Changesets-based: pushes to `main` open/refresh a "Version Packages" PR;
merging it publishes to npm with OIDC trusted publishing / provenance
(`id-token: write`). Versioning intent lives in `.changeset/*.md` files
committed alongside changes.

## Repo hygiene

- `.nvmrc` pins the local Node version; prettier + eslint configs at root.
- `dist/` exists in the working tree for inspection; it is regenerated by
  the build (never hand-edit).
- `availability-datetime-picker-0.1.0.tgz` at the root is a local `npm pack`
  smoke artifact, untracked — not part of the repo.

## Publish status

The package is **publish-ready but not yet published** — npm publish, GitHub
push, and the origin-app migration are the remaining steps. Until then the
origin app's package folder remains the source of truth; see
[provenance-and-sync.md](./provenance-and-sync.md).
