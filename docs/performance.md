# Performance & bundle size

Measured numbers for v0.1.0 (Node 24, Apple Silicon; sizes from the packed
tarball's `dist/`). Re-measure after significant changes — methodology at
the bottom. A consumer-facing version of this data lives in the
picker-cookbook docs site.

## Shipped artifact

| Artifact | Raw | Gzip |
| -------- | --- | ---- |
| npm tarball (79 files, `dist/` only) | 48.3 KB | — |
| All JS (components + hooks + engine) | 96.8 KB | **21.6 KB** |
| `/core` alone (engine, zero React) | 29.6 KB | **7.7 KB** |
| `styles.css` (one sheet, all components) | 13.7 KB | **3.3 KB** |
| Type declarations (never shipped to browsers) | 41.2 KB | — |

ESM-only, `sideEffects` limited to CSS → tree-shakeable per import. Import
graphs: styled components pull everything; headless hooks skip the four UI
deps; `/core` pulls only `@date-fns/tz`.

## Dependencies

`react-day-picker` (calendar), `@radix-ui/react-popover` (shell + touch
hints), `@radix-ui/react-tooltip` (hover hints), `vaul` (mobile drawer),
`@date-fns/tz` (zone math via the platform's `Intl` — no bundled tz
database). node_modules disk size ≠ bundle cost: all are ESM and
tree-shaken; `react-day-picker`'s ~5 MB on disk is mostly locale data
bundlers drop.

## Engine benchmarks

| Operation | Cost |
| --------- | ---- |
| `createAvailabilityEngine`, 100 blocks | ~0.016 ms |
| `dayInfo(day)` | ~0.002 ms/call (365 calls ≈ 0.7 ms) |
| `pickupSlots(day)` (48 slots) | ~0.08 ms/call |
| `validateRange` | ~0.0006 ms/call (10k ≈ 5.9 ms) |

Parsing/merging is O(n log n) in block count; classification and slot
enumeration scan merged intervals. Hundreds of blocks stay sub-millisecond
per interaction.

## Render path

- One memoized engine per picker; rebuilds only on `blocks`/`config`
  identity change (consumers must keep those referentially stable).
- Zero idle work: no timers, subscriptions, or listeners while closed.
- Triggers render O(1); calendar/slot work happens only while open.
- SSR: triggers server-render; overlays mount closed; `/core` adds no
  client JS.
- Theming is CSS-custom-property indirection — retheme costs zero JS.

## Real-app data point

The picker-cookbook site (18 pages, every component mounted across demos,
Next 16 runtime included) totals ~318 KB gz of client JS across all chunks.

## Methodology

- Sizes: `find dist -name '*.js' | xargs cat | wc -c` and `… | gzip -9c |
  wc -c` on the installed tarball.
- Benchmarks: `performance.now()` loops via `node --input-type=module`
  importing `availability-datetime-picker/core`.
- App total: gzip over `.next/static/chunks` after `next build`.
