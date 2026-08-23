# Build, tooling, and CI

## Package shape ([package.json](../package.json))

- **Name**: `availability-datetime-picker` (renamed from the working title
  `@aetheraiapp/datetime-picker`). Version 1.0.0, MIT.
- **ESM-only** (`"type": "module"`), no CommonJS build
  ([limitations.md](./limitations.md) #8).
- **Exports**:
  - `.` → `dist/index.js` (+ types) — everything.
  - `./core` → `dist/core/index.js` — server-safe engine subpath
    (`typesVersions` covers TS resolution modes that ignore `exports`).
  - `./styles.css` → `dist/styles.css`.
  - `./tailwind.css` → `dist/tailwind.css` — **optional** token entry for
    Tailwind consumers (the `@theme` block only). Has no TypeScript
    resolution, so it joins `./styles.css` in the `attw` exclusion list.
- **`bin`**: `availability-datetime-picker` → `dist/cli/index.js` (the `init`
  command).
- `"sideEffects": ["*.css"]` — JS is fully tree-shakable; the stylesheet is
  the only side-effectful import.
- Peers: `react`/`react-dom` `>=18 <20`. Node `>=18`.
- Workspaces: `examples/*` (the examples consume the package by workspace
  link and act as CI gates).

## Build pipeline (`npm run build`)

```
clean      rm -rf dist                          # tsc never removes; orphans shipped
build:js   tsc -p tsconfig.build.json           # plain tsc → dist/, .d.ts + maps
           node scripts/fix-extensions.mjs      # ESM specifier repair
build:css  tailwindcss -i src/styles/index.css -o dist/styles.css --minify
           node scripts/build-tailwind-entry.mjs  # → dist/tailwind.css
           node scripts/finalize-cli.mjs        # shebang + chmod on the bin
gates      node scripts/check-directives.mjs
           node scripts/check-css-collisions.mjs
           node scripts/check-css-classes.mjs
           node scripts/check-cli.mjs
```

Plain `tsc` (no bundler) is deliberate: it **preserves the per-file
`'use client'` directives** verbatim, which bundler-based builds routinely
strip or hoist incorrectly. Tests are excluded via `tsconfig.build.json`.

### The guard scripts

| Script                                                          | Failure it prevents                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [fix-extensions.mjs](../scripts/fix-extensions.mjs)             | tsc emits our extensionless relative imports verbatim; bundlers resolve them but **plain Node ESM does not**. Rewrites every relative specifier in `dist/` (`.js` and `.d.ts`) to end in `.js`.                                                                                                                                                                                                                                                   |
| [check-directives.mjs](../scripts/check-directives.mjs)         | A client module losing its `'use client'` directive in the emitted output → RSC consumers crash at runtime with hooks-in-server-component errors. Asserts the directive heads every `dist/react/*` and `dist/ui/*` module, minus an explicit `SERVER_SAFE` allowlist (`ui/icons.js`, `ui/cx.js` — no hooks, no browser APIs).                                                                                                                     |
| [check-css-collisions.mjs](../scripts/check-css-collisions.mjs) | Shipping a bare, stock-named utility or a leaked stock `:root` variable. Asserts every class selector is `adp:`-prefixed (or the `.bdp` marker), every `:root` custom property is `--adp-*`, and no utility sits inside a cascade layer. Policy in [styling-and-theming.md](./styling-and-theming.md).                                                                                                                                            |
| [check-css-classes.mjs](../scripts/check-css-classes.mjs)       | A class that compiles to nothing. Tailwind emits no CSS and no warning for a name it does not recognise, and this package has shipped that twice (`bg-amber`, `shadow-focus-v2`). Asserts every class token written in `src/ui`/`src/react` resolves in `dist/styles.css`; `bdp-*` hook classes are checked against the `PART` map instead, since they are deliberately rule-free. Comments are blanked first — prose legitimately names classes. |
| [build-tailwind-entry.mjs](../scripts/build-tailwind-entry.mjs) | `dist/tailwind.css` drifting from `src/styles/theme.css`. Extracts the `@theme` block by brace matching at build time and refuses to emit fewer than 10 tokens. Deliberately omits the `@utility` definitions, which would compile to bare class names (`.scrollbar`) in a consumer's unprefixed build.                                                                                                                                           |
| [finalize-cli.mjs](../scripts/finalize-cli.mjs)                 | A `bin` file with no shebang and no executable bit. `tsc` emits neither; npm links it anyway, so the break only surfaces when a user runs `npx`.                                                                                                                                                                                                                                                                                                  |
| [check-cli.mjs](../scripts/check-cli.mjs)                       | Three CLI-specific failures: a non-runnable `bin`, the CLI importing a library module (which would make `npx` resolve React/Radix/vaul before printing a prompt), and a `'use client'` directive leaking in. Also _executes_ `--help`, which is the only check that catches a startup throw.                                                                                                                                                      |

`prepublishOnly` runs the full build **plus `publint`** (package-shape
lint).

## Scripts quick reference

| Command                  | What                                                                  |
| ------------------------ | --------------------------------------------------------------------- |
| `npm test`               | `vitest run` — the engine matrix ([testing.md](./testing.md))         |
| `npm run test:tz`        | the same suite under `TZ=UTC` **and** `TZ=Pacific/Kiritimati`         |
| `npm run typecheck`      | **two** projects: `tsconfig.json` (library) then `tsconfig.node.json` |
| `npm run lint`           | eslint (typescript-eslint + react-hooks) over `src`                   |
| `npm run format[:check]` | prettier                                                              |
| `npm run build`          | full pipeline above                                                   |
| `npm run clean`          | remove `dist/` (cross-platform; runs at the head of `build`)          |

## CI ([.github/workflows/ci.yml](../.github/workflows/ci.yml))

Two jobs on push to `main` and on PRs:

**checks** (Node 22): lint → typecheck → format:check → build (includes the
directive, CSS and CLI gates) → `publint` → `attw --pack` (Are The Types Wrong,
excluding the `./styles.css` and `./tailwind.css` entrypoints) → build all three
examples:

- `vite-playground` — a **no-Tailwind** consumer; catches "component
  accidentally depends on app CSS" regressions and demos runtime retheming.
- `next-ssr` — a Next.js App Router consumer; catches lost `'use client'`
  directives and server-import poisoning (it renders the `/core` engine in
  a server component and the pickers in client components).
- `tailwind-consumer` — a Next + **Tailwind v4** consumer that declares its own
  `@layer` statement and imports the package stylesheet **before** its own CSS.
  This is the configuration that broke 1.0.0, and the only place in the repo it
  exists: the other two examples ship without Tailwind by design, so they are
  structurally blind to it. Its build runs
  [assert-cascade.mjs](../examples/tailwind-consumer/scripts/assert-cascade.mjs),
  which asserts the package's utilities are unlayered, the consumer's preflight
  _is_ layered (so the gate is not vacuous), and the consumer's own utilities
  still work.

**test** — matrix: Node `20, 22` × `TZ: UTC, Pacific/Kiritimati`, running
the vitest suite. Kiritimati (UTC+14, no DST) is the far-edge zone: math
that accidentally leans on the runtime zone breaks loudly there.

## Release ([.github/workflows/release.yml](../.github/workflows/release.yml))

Tag-driven. Bump `version` in `package.json`, add the `CHANGELOG.md` section,
commit, then push a `v*` tag. The workflow verifies the tag matches
`package.json` **before** doing anything else, re-runs the full gate set (lint,
typecheck, format, build, tests, publint, attw), publishes with OIDC trusted
publishing / provenance (`id-token: write`), and opens the GitHub release.

**Why not changesets.** It was configured here and could never have worked.
This repo has exactly one publishable package and it is the workspace _root_;
`package.json` declares `workspaces: ["examples/*"]`, so `@manypkg/get-packages`
reports `rootPackage: (none)` and changesets only ever saw the three example
apps — all private, all in its ignore list. `changeset status` failed with
_"package availability-datetime-picker … is not in the workspace"_, meaning the
"Version Packages" PR it opened could never version or publish anything.

Fixing that within changesets meant relocating the library into `packages/`, or
dropping the `workspaces` field — which turns the examples' `file:` deps into
symlinks that resolve a second copy of React. For a single-package repo a tag is
simpler and has no such trade-off.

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

## The TypeScript project split

Two projects, because the package ships to two different runtimes:

| Project                                     | Covers                             | `types`                        |
| ------------------------------------------- | ---------------------------------- | ------------------------------ |
| [tsconfig.json](../tsconfig.json)           | `src` (minus `src/cli`), `scripts` | **`[]`** — no ambient `@types` |
| [tsconfig.node.json](../tsconfig.node.json) | `src/cli`, `vitest.config.ts`      | `["node"]`                     |

`npm run typecheck` runs both. The point is the empty `types` on the library
project: `core`/`react`/`ui` ship to browsers, so `process.env` inside `src/core`
must not typecheck. It did until this split landed — `@types/node` arrives
transitively through vitest, so Node globals were ambient across `src/` **by
accident**.

`vitest.config.ts` sits in the Node project for a non-obvious reason: its type
graph carries a `/// <reference types="node" />`, which makes Node globals
ambient for the whole project that includes it regardless of what `types` says.
Moving it out is what actually closed the hole.

`tsconfig.build.json` emits both halves in one pass with `types: ["node"]`
available throughout — the typecheck is the gate that enforces the split, not
the build.

## The `init` command

[src/cli/](../src/cli/) — `detect.ts` (read-only probing), `edits.ts` (pure
text→text edit planning), `index.ts` (prompts, apply). Constraints, all enforced
by `check-cli.mjs`:

- **Zero dependencies.** `node:` builtins and relative imports only, so `npx`
  never resolves the runtime dependency tree.
- **Never overwrite, only insert**, and always after showing the exact line and
  its insertion point.
- **Idempotent** — the `plan*` functions return `null` when the import already
  exists, so a second run reports "already set up" and writes nothing.
- `--dry-run` and `--yes` for non-interactive use; a mistyped flag exits 1.
