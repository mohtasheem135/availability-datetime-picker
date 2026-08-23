/**
 * CSS behavioural snapshot — proves a mechanical refactor changed only NAMES.
 *
 * check-css-classes.mjs proves every class in the source resolves to a rule. It
 * does NOT prove it resolves to the SAME rule: a class moved onto the wrong
 * element, or a dropped `hover:` variant, still resolves and still ships broken.
 *
 * This closes that gap. It reduces dist/styles.css to
 * `conditional-at-rules + selector -> declarations`, canonicalises the selector
 * by stripping the utility prefix, and diffs two snapshots. Identical snapshots
 * mean the stylesheet is behaviourally unchanged.
 *
 *   node scripts/css-snapshot.mjs --write   .css-snapshot.json
 *   node scripts/css-snapshot.mjs --compare .css-snapshot.json [--prefix adp]
 *
 * Written before a rename, compared after. Delete the snapshot file once the
 * migration has landed.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { canonicalDecls, canonicalSelector, parse } from './lib/css-parse.mjs'

const ROOT = new URL('..', import.meta.url).pathname

function snapshot(prefix) {
  const css = readFileSync(join(ROOT, 'dist/styles.css'), 'utf8')
  const entries = {}
  for (const rule of parse(css)) {
    if (rule.selector.startsWith('@') && rule.decls === '') continue
    // Layer placement is exactly what this refactor changes on purpose, so the
    // key records only CONDITIONAL at-rules (@media / @supports).
    const conditions = rule.context.filter(c => !c.startsWith('@layer'))
    const key = [...conditions, canonicalSelector(rule.selector, prefix)].join(
      ' >> ',
    )
    const value = canonicalDecls(rule.decls)
    entries[key] =
      key in entries && entries[key] !== value
        ? `${entries[key]} || ${value}`
        : value
  }
  return entries
}

const args = process.argv.slice(2)
const mode = args[0]
const file = args[1]
const prefixIdx = args.indexOf('--prefix')
const prefix = prefixIdx === -1 ? undefined : args[prefixIdx + 1]

if (mode === '--write') {
  const snap = snapshot(prefix)
  writeFileSync(file, JSON.stringify(snap, null, 2) + '\n')
  console.log(
    `css-snapshot: wrote ${Object.keys(snap).length} rules to ${file}`,
  )
} else if (mode === '--compare') {
  const before = JSON.parse(readFileSync(file, 'utf8'))
  const after = snapshot(prefix)
  const problems = []
  for (const [key, value] of Object.entries(before)) {
    if (!(key in after)) problems.push(`REMOVED  ${key}\n      was: ${value}`)
    else if (after[key] !== value)
      problems.push(
        `CHANGED  ${key}\n      before: ${value}\n      after:  ${after[key]}`,
      )
  }
  for (const key of Object.keys(after)) {
    if (!(key in before))
      problems.push(`ADDED    ${key}\n      now: ${after[key]}`)
  }
  if (problems.length > 0) {
    console.error(
      `css-snapshot: ${problems.length} behavioural difference(s):\n`,
    )
    for (const p of problems) console.error(`  ${p}\n`)
    process.exit(1)
  }
  console.log(
    `css-snapshot: ${Object.keys(after).length} rules identical — names only changed`,
  )
} else {
  console.error(
    'usage: css-snapshot.mjs --write|--compare <file> [--prefix <p>]',
  )
  process.exit(1)
}
