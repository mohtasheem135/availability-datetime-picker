/**
 * Guard: the shipped stylesheet must be incapable of restyling a consumer's app.
 *
 * Utilities ship UNLAYERED (so a consumer's Tailwind preflight can never beat
 * them, whatever the import order). Unlayered declarations outrank every
 * cascade layer, which is exactly why NOTHING in this sheet may use a selector
 * or a variable name a consumer could also be using. The `adp` utility prefix
 * is what guarantees that, and this guard is what proves the prefix held.
 *
 * It replaces an earlier value-diff guard that recompiled the same sources
 * against stock Tailwind and compared declarations for shared selectors. That
 * check could only catch a stock-NAMED class with custom VALUES; it was
 * structurally unable to notice that ~123 bare `.flex` / `.px-3` / `.container`
 * rules were being shipped at all, which was the real defect.
 *
 * Three assertions:
 *   1. every class selector is `adp:`-prefixed (or the `.bdp` scope class)
 *   2. every custom property at :root is `--adp-*` (no stock `--spacing` etc.)
 *   3. no utility rule sits inside a cascade layer
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { classNamesOf, parse } from './lib/css-parse.mjs'

const ROOT = new URL('..', import.meta.url).pathname
const UTILITY_PREFIX = 'adp:'

/** The scope/reset marker class. Not a utility — it carries the element reset. */
const SCOPE_CLASS = 'bdp'

/** Layers the sheet is allowed to declare. Utilities must NOT be among them. */
const ALLOWED_LAYERS = new Set([
  'bdp.base', // the .bdp-scoped element reset
  'bdp.theme', // the design-token :root block
  'properties', // Tailwind's own @property polyfill
])

const css = readFileSync(join(ROOT, 'dist/styles.css'), 'utf8')
const rules = parse(css)
const problems = []

// 1. No bare class selectors.
const bare = [...classNamesOf(css)].filter(
  c => !c.startsWith(UTILITY_PREFIX) && c !== SCOPE_CLASS,
)
if (bare.length > 0) {
  problems.push(
    `${bare.length} unprefixed class selector(s) would apply to consumer elements:\n` +
      bare.map(c => `      .${c}`).join('\n'),
  )
}

// 2. No stock theme variables leaking into the consumer's :root.
for (const rule of rules) {
  if (!/^:root|:host/.test(rule.selector)) continue
  const leaked = [...rule.decls.matchAll(/(--[a-zA-Z0-9-]+)\s*:/g)]
    .map(m => m[1])
    .filter(v => !v.startsWith('--adp-'))
  if (leaked.length > 0) {
    problems.push(
      `${leaked.length} unprefixed custom propert(ies) leak into the consumer's :root:\n` +
        leaked.map(v => `      ${v}`).join('\n'),
    )
  }
}

// 3. Utilities must stay unlayered.
for (const rule of rules) {
  const layers = rule.context.filter(c => c.startsWith('@layer'))
  if (layers.length === 0) continue
  const name = layers[layers.length - 1].replace(/^@layer\s+/, '').trim()
  if (!ALLOWED_LAYERS.has(name)) {
    problems.push(
      `rule is inside an unexpected cascade layer "${name}": ${rule.selector}`,
    )
  }
  if (rule.selector.includes(UTILITY_PREFIX)) {
    problems.push(
      `utility is LAYERED (must be unlayered, or a consumer's preflight can\n` +
        `      outrank it depending on import order): ${rule.selector}`,
    )
  }
}

if (problems.length > 0) {
  console.error(
    'check-css-collisions: the shipped sheet can affect consumer styles:\n',
  )
  for (const p of problems) console.error(`  - ${p}\n`)
  process.exit(1)
}

const utilityCount = [...classNamesOf(css)].filter(c =>
  c.startsWith(UTILITY_PREFIX),
).length
console.log(
  `check-css-collisions: ${utilityCount} prefixed utilities, all unlayered; ` +
    `no bare selectors, no leaked :root variables`,
)
