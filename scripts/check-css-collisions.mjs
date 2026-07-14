/**
 * Guard against shipping a utility class whose name exists in stock
 * Tailwind but whose declarations differ (e.g. a custom-valued
 * `.rounded-sm`). Such a class would fight the consumer's own Tailwind
 * sheet with import-order-dependent results. Our policy: custom-valued
 * utilities must use namespaced names (bdp-*); stock-named utilities in
 * dist/styles.css must be byte-identical to stock Tailwind output.
 *
 * Strategy: compile a reference sheet from the exact same source files
 * with stock Tailwind (no theme.css), then compare declarations for every
 * selector both sheets share.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname

/** Very small flat-CSS parser: selector → declaration text (layers/at-rules skipped). */
function rulesOf(css) {
  const rules = new Map()
  // Strip @layer wrappers and @media blocks down to their contents.
  const flat = css
    .replace(/@(layer|media|supports)[^{]*\{/g, '')
    .replace(/@(property|keyframes)[^{]*\{[^]*?\n\}/g, '')
  const re = /([^{}]+)\{([^{}]*)\}/g
  let m
  while ((m = re.exec(flat)) !== null) {
    const selector = m[1].trim()
    const decls = m[2].replace(/\s+/g, ' ').trim()
    // Root token blocks are additive by design (namespaced --*-bdp-* vars).
    if (selector.startsWith('@') || /^:root|^:host/.test(selector) || !decls)
      continue
    rules.set(selector, decls)
  }
  return rules
}

const dist = readFileSync(join(ROOT, 'dist/styles.css'), 'utf8')

const tmp = mkdtempSync(join(tmpdir(), 'bdp-css-audit-'))
const refEntry = join(tmp, 'ref.css')
// Absolute import paths: the entry lives in a temp dir, outside node resolution.
const tw = join(ROOT, 'node_modules/tailwindcss')
writeFileSync(
  refEntry,
  `@import '${tw}/theme.css';\n@import '${tw}/utilities.css' source(none);\n@source '${join(ROOT, 'src/ui')}';\n@source '${join(ROOT, 'src/react')}';\n`,
)
const refOut = join(tmp, 'ref.out.css')
execFileSync('npx', ['tailwindcss', '-i', refEntry, '-o', refOut, '--minify'], {
  cwd: ROOT,
  stdio: ['ignore', 'ignore', 'inherit'],
})
const ref = readFileSync(refOut, 'utf8')
rmSync(tmp, { recursive: true, force: true })

const distRules = rulesOf(dist)
const refRules = rulesOf(ref)

// Normalize whitespace + var fallback spacing before comparing.
const norm = s => s.replace(/\s*([:,;])\s*/g, '$1').replace(/;$/, '')

const conflicts = []
for (const [selector, decls] of distRules) {
  if (selector.includes('bdp')) continue // our namespace — collisions impossible by policy
  const stock = refRules.get(selector)
  if (stock !== undefined && norm(stock) !== norm(decls)) {
    conflicts.push({ selector, dist: decls, stock })
  }
}

if (conflicts.length > 0) {
  console.error('check-css-collisions: stock-named classes with custom values:')
  for (const c of conflicts) {
    console.error(
      `  ${c.selector}\n    dist:  ${c.dist}\n    stock: ${c.stock}`,
    )
  }
  process.exit(1)
}
console.log(
  `check-css-collisions: ${distRules.size} rules checked, no stock-name/custom-value conflicts`,
)
