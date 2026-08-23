# Limitations

Explicit exclusions, with what it would take to close each one.

1. **Half-open block semantics are your contract to verify.** The engine
   treats a block's `end` as the exact instant availability resumes
   (`[start, end)`). If your backend means "blocked through the whole end
   day", extend `end` in your mapping layer — the engine stays half-open by
   design.

2. **No per-resource settings source.** `minRentalMinutes`,
   `maxRentalMinutes`, `leadTimeMinutes`,
   `turnaroundMinutes`, `maxAdvanceDays` are all configurable, but the
   package has no notion of where they come from — wire your own settings
   into `EngineConfig` per instance.

3. **No live availability push.** Blocks are whatever you last passed in.
   Refresh on open (`onOpenChange`) and on your own cadence; a booking made
   elsewhere between refreshes is invisible until the next one. The final
   authority on any reservation is your backend at commit time.

4. **Display zone is a single zone per instance.** Values are UTC epochs and
   the engine is fully zone-parameterized, but one `timeZone` prop shapes
   all labels/day boundaries per picker. Showing "resource-local" vs
   "viewer-local" time is a consumer decision — pass whichever zone you
   mean.

5. **Theming is `:root`-level.** The popover/drawer/tooltips portal to
   `document.body`, so `--bdp-*` variables scoped to a wrapper element do
   not reach them. Per-instance themes would need a variable-forwarding
   mechanism the package doesn't have yet.

6. **No time-only micro-popover; no roving arrow-key slot navigation.**
   Clicking a date or time opens the one unified picker; slot lists are
   keyboard-navigable via native button focus order only.

7. **Mobile calendar is single-month with prev/next paging** — no infinite
   vertical month scroll.

8. **Overriding picker styles takes more than one class.** Utilities ship
   unlayered at specificity (0,1,0), which is what stops a consumer's preflight
   from breaking the picker. The cost: a single unlayered consumer class only
   _ties_ and then resolves by stylesheet order, and a Tailwind utility passed
   through `classNames` always loses (yours are layered, ours are not). Use a
   two-class or attribute selector (`.bdp-day[data-status='blocked']`), or
   Tailwind's `!` modifier (`!bg-red-500`). Both supported patterns, the full
   part list and the `data-*` inventory are in
   [styling-api.md](./styling-api.md).

9. **ESM-only.** No CommonJS build. `require()` consumers need dynamic
   `import()`; all modern bundlers and Next.js work out of the box.
