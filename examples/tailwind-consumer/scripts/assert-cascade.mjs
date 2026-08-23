/**
 * The cascade gate.
 *
 * Both other examples deliberately ship WITHOUT Tailwind, which makes them
 * structurally blind to the defect that broke 1.0.0: a consumer's layered
 * preflight outranking the package's own utilities. This example is the only
 * place that configuration exists, and this script is what turns it from a
 * build smoke test into an assertion.
 *
 * It checks six things against the CSS Next actually emitted:
 *
 *   1. the package's selected-day rule is present at all
 *   2. it is UNLAYERED            <- the fix
 *   3. the consumer's preflight IS layered  <- proves the setup is hostile,
 *      i.e. that this gate would have failed before the fix
 *   4. the consumer's own Tailwind utilities still work <- proves the package
 *      did not clobber the host app in the other direction
 *   5. the `!` escape hatch documented for `classNames` really compiles to
 *      !important  <- the only reliable way a Tailwind consumer can override
 *      an unlayered package utility (docs/styling-api.md)
 *   6. the optional token entry (`availability-datetime-picker/tailwind.css`)
 *      compiles in the CONSUMER's own Tailwind build, unprefixed, and still
 *      resolves through var(--bdp-*) so runtime retheming survives
 *
 * Assertion 3 matters as much as 2. Without it, a future change that quietly
 * dropped Tailwind from this example would leave a green gate asserting
 * nothing.
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { parse } from '../../../scripts/lib/css-parse.mjs'

const ROOT = new URL('..', import.meta.url).pathname
const STATIC_DIR = join(ROOT, '.next/static')

if (!existsSync(STATIC_DIR)) {
  console.error('assert-cascade: no .next/static — run `next build` first')
  process.exit(1)
}

/** Next moves emitted CSS between chunks/ and css/ across versions; walk it. */
function cssFilesUnder(dir) {
  const found = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) found.push(...cssFilesUnder(full))
    else if (entry.endsWith('.css')) found.push(full)
  }
  return found
}

const files = cssFilesUnder(STATIC_DIR)
if (files.length === 0) {
  console.error('assert-cascade: build emitted no CSS at all')
  process.exit(1)
}

const rules = []
for (const file of files) rules.push(...parse(readFileSync(file, 'utf8')))

const layersOf = rule => rule.context.filter(c => c.startsWith('@layer'))
const find = pred => rules.filter(pred)

const problems = []

// 1 + 2 — the package's selection fill, unlayered.
const selectionFill = find(r => r.selector.includes('adp\\:bg-bdp-primary'))
if (selectionFill.length === 0) {
  problems.push(
    'the package selection rule (.adp\\:bg-bdp-primary) is missing from the ' +
      'built CSS — the stylesheet import or the build is broken',
  )
} else {
  for (const rule of selectionFill) {
    const layers = layersOf(rule)
    if (layers.length > 0) {
      problems.push(
        `the package selection rule is inside ${layers.join(' > ')}. Layered ` +
          `utilities lose to a consumer's preflight depending on import order — ` +
          `this is the 1.0.0 defect (selected days render invisible).`,
      )
    }
  }
}

// 3 — the consumer's preflight must be layered, or this example proves nothing.
const preflight = find(
  r =>
    layersOf(r).some(l => /base/.test(l)) && /(^|,)\s*button/.test(r.selector),
)
if (preflight.length === 0) {
  problems.push(
    'no LAYERED preflight rule for `button` found. This example is supposed to ' +
      'be a hostile Tailwind consumer; without a layered preflight it cannot ' +
      'detect the regression it exists to catch. Check that app/globals.css ' +
      'still declares `@layer theme, base, components, utilities;` and imports ' +
      'tailwindcss.',
  )
}

// 4 — the consumer's own utilities must survive.
if (find(r => r.selector.includes('.bg-green-600')).length === 0) {
  problems.push(
    "the consumer's own Tailwind utility (.bg-green-600) is missing — the app's " +
      'Tailwind build is not running, so assertion 4 is not being exercised.',
  )
}

// 5 — the documented override path for `classNames`. Unlayered package
// utilities cannot be beaten by a consumer's layered utility at equal
// specificity, so docs/styling-api.md tells consumers to use `!`. Assert that
// advice actually holds in the built CSS rather than trusting it.
const bang = find(r => r.selector.includes('bg-fuchsia-600'))
if (bang.length === 0) {
  problems.push(
    "the consumer's `!bg-fuchsia-600` override (passed via classNames in " +
      'app/pickers.tsx) produced no CSS — Tailwind did not scan it, so ' +
      'assertion 5 is not being exercised.',
  )
} else {
  // for-all, not some: if any rule for this class lacks !important, the
  // override the docs promise is not the one being shipped. `some` would let a
  // stale or duplicate rule keep this green.
  const weak = bang.filter(r => !/!important/i.test(r.decls))
  if (weak.length > 0) {
    problems.push(
      'the `!` modifier did NOT compile to !important for ' +
        `${weak.map(r => r.selector).join(', ')}. docs/styling-api.md tells ` +
        'consumers this is how to override an unlayered package utility; if it ' +
        'no longer holds, that advice is wrong and must be rewritten.',
    )
  }
}

// 6 — the optional token entry. `bg-bdp-primary-pale` is written in
// app/page.tsx and can only exist if the consumer's own Tailwind build picked
// up the @theme block we ship. The var() chain matters as much as the rule:
// a token that resolved to a literal colour would silently break `--bdp-*`
// runtime retheming for anyone using this entry.
const token = find(r => r.selector.includes('.bg-bdp-primary-pale'))
if (token.length === 0) {
  problems.push(
    'the token entry produced no `.bg-bdp-primary-pale` rule. Either ' +
      "availability-datetime-picker/tailwind.css is not imported by the app's " +
      'CSS, or dist/tailwind.css no longer carries the @theme block ' +
      '(scripts/build-tailwind-entry.mjs).',
  )
} else if (!token.some(r => /var\(--color-bdp-primary-pale/.test(r.decls))) {
  problems.push(
    'the token entry compiled `.bg-bdp-primary-pale` to a literal value ' +
      'instead of var(--color-bdp-primary-pale). Runtime `--bdp-*` retheming ' +
      'would silently stop working for consumers using this entry.',
  )
}

if (problems.length > 0) {
  console.error('\nassert-cascade: FAILED\n')
  for (const p of problems) console.error(`  - ${p}\n`)
  process.exit(1)
}

console.log(
  'assert-cascade: package utilities unlayered, consumer preflight layered, ' +
    'consumer utilities intact, `!` override compiles to !important, ' +
    'token entry resolves through var(--bdp-*)',
)
