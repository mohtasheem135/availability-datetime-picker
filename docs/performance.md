# Performance & bundle size

Measured for **v1.1.0** on Node 24.12 / Apple Silicon, from the packed
tarball's `dist/`. Re-measure after significant changes — methodology at the
bottom.

This is the only copy of these numbers. The picker-cookbook site used to mirror
them on a `/docs/performance` page; that page was removed rather than kept in
sync, because a stale mirror of a measurement is worse than no mirror — it had
drifted a full major version and was publishing a `dayInfo` figure that measured
the memoization cache rather than the work.

## Shipped artifact

| Artifact                                     | Raw      | Gzip        |
| -------------------------------------------- | -------- | ----------- |
| npm tarball (95 entries, `dist/` only)       | 64.7 KB  | —           |
| All browser JS (components + hooks + engine) | 116.3 KB | **27.1 KB** |
| `/core` alone (engine, zero React)           | 32.2 KB  | **8.4 KB**  |
| `styles.css` (one sheet, all components)     | 14.3 KB  | **3.3 KB**  |
| `tailwind.css` (optional token entry)        | 2.1 KB   | **0.9 KB**  |
| `dist/cli/` (the `init` command)             | 20.8 KB  | —           |
| Type declarations                            | 51.4 KB  | —           |

Neither the CLI nor the declarations ever reach a browser, and `tailwind.css`
is opt-in — the numbers that matter to a page are the JS and `styles.css` rows.

ESM-only, `sideEffects` limited to CSS → tree-shakeable per import. Import
graphs: styled components pull everything; headless hooks skip the four UI
deps; `/core` pulls only `@date-fns/tz`.

Growth since v0.1.0 (96.8 KB / 21.6 KB of JS) spans two releases: 1.0.0 added
the fourth entry component and the value-format codecs; 1.1.0 added the styling
API. The CLI is in the tarball but not in that JS figure — it never reaches a
browser.

## Dependencies

`react-day-picker` (calendar), `@radix-ui/react-popover` (shell + touch
hints), `@radix-ui/react-tooltip` (hover hints), `vaul` (mobile drawer),
`@date-fns/tz` (zone math via the platform's `Intl` — no bundled tz
database). node_modules disk size ≠ bundle cost: all are ESM and
tree-shaken; `react-day-picker`'s ~5 MB on disk is mostly locale data
bundlers drop.

The `init` CLI has **zero** dependencies (`node:` builtins only), enforced by
`scripts/check-cli.mjs`, so `npx availability-datetime-picker` does not pull the
runtime tree before printing a prompt.

## Engine benchmarks

| Operation                                   | Cost                             |
| ------------------------------------------- | -------------------------------- |
| `createAvailabilityEngine`, 100 blocks      | ~0.004 ms                        |
| `dayInfo(day)` — cold, 365 distinct days    | ~0.011 ms/day (365 ≈ **4.1 ms**) |
| `dayInfo(day)` — repeat lookup, warm engine | ~0.00002 ms/call                 |
| `pickupSlots(day)` (48 slots)               | ~0.042 ms/call                   |
| `validateRange`                             | ~0.002 ms/call (10k ≈ 21 ms)     |

The two `dayInfo` rows are listed separately on purpose: results are memoized
per engine instance, so a benchmark that hammers the same day measures the cache
and reports a number ~500× better than the real one. The cold row is what a
freshly-opened calendar pays; the warm row is what re-rendering an open one
pays.

Parsing/merging is O(n log n) in block count; classification and slot
enumeration scan merged intervals. Hundreds of blocks stay sub-millisecond
per interaction.

## The mobile month list

The mobile date sheet renders **two months at a time** (`mobile.months`),
appending another page as an `IntersectionObserver` sentinel nears the
viewport — about 60 day cells and ~700px of scroll per page at a 44px cell.

Rendering the whole horizon instead was measured first and rejected: 13
months at the default `maxAdvanceDays: 365` is ~400 day cells and ~4,300px of
scroll. The engine was never the constraint — `dayInfo` is memoized, so a
full year is one cold pass of ~4.1 ms — but the DOM and the scroll distance
were, and months past the next couple are rarely the ones picked.

Paging is not virtualization: months already rendered stay rendered, so
scrolling back is free and the scroll position never jumps.

## Render path

- One memoized engine per picker; rebuilds only on `blocks`/`config`
  identity change (consumers must keep those referentially stable).
- Zero idle work: no timers, subscriptions, or listeners while closed.
- Triggers render O(1); calendar/slot work happens only while open.
- SSR: triggers server-render; overlays mount closed; `/core` adds no
  client JS.
- Theming is CSS-custom-property indirection — retheme costs zero JS.
- `classNames` is identity-stabilized inside the package, so passing an inline
  object literal does not remount the calendar (see
  [design-decisions.md](./design-decisions.md) §9b).

## Real-app data point

The picker-cookbook site — 20 doc pages, every component mounted across live
demos, Next 16 runtime included — totals **~296 KB gz** of client JS across all
chunks (1,045 KB raw). The package is a small fraction of that; most of it is
React + Next.

## Methodology

- Sizes: `find dist -name '*.js' -not -path '*/cli/*' | xargs cat | wc -c` and
  `… | gzip -9c | wc -c` on the unpacked tarball.
- Benchmarks: `performance.now()` loops via a plain `.mjs` importing
  `./dist/core/index.js`, warmed before timing, 2k–50k iterations depending on
  the operation. `dayInfo` cold is timed as 365 distinct days against a
  **fresh engine each round** (200 rounds).
- App total: gzip over `.next/static/chunks` after `next build`.
