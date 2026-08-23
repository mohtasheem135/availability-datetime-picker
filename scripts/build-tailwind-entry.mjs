/**
 * Emits `dist/tailwind.css` — the optional token entry for Tailwind consumers.
 *
 * It is the `@theme` block of src/styles/theme.css and NOTHING else, extracted
 * at build time so the two can never drift.
 *
 * What it deliberately omits: the `@utility` definitions (`bw-hairline`,
 * `scrollbar`, …). Those compile to BARE class names in a consumer's unprefixed
 * build, so shipping them would define `.scrollbar` app-wide in someone else's
 * project — the same leak class the prefixing work in 1.0.1 existed to close.
 * The package's own build still gets them via src/styles/index.css.
 *
 * Why this entry cannot instead `@source` the package's dist: the shipped class
 * strings are `adp:`-prefixed and only compile under `prefix(adp)`, and
 * `prefix()` is a GLOBAL compiler setting — declaring it would stop the
 * consumer's own unprefixed utilities from compiling at all, silently. Verified
 * against Tailwind v4.3.2; see docs/styling-and-theming.md.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname
const source = readFileSync(join(ROOT, 'src/styles/theme.css'), 'utf8')

// Brace-matched, not regex: the block contains nested @keyframes.
const start = source.indexOf('@theme {')
if (start === -1) {
  console.error(
    'build-tailwind-entry: no `@theme {` block in src/styles/theme.css',
  )
  process.exit(1)
}
let depth = 0
let end = -1
for (let i = source.indexOf('{', start); i < source.length; i += 1) {
  if (source[i] === '{') depth += 1
  else if (source[i] === '}') {
    depth -= 1
    if (depth === 0) {
      end = i + 1
      break
    }
  }
}
if (end === -1) {
  console.error('build-tailwind-entry: unbalanced braces in the @theme block')
  process.exit(1)
}

const theme = source.slice(start, end)
const tokens = [...theme.matchAll(/^\s*(--[a-z0-9-]+):/gm)].length
if (tokens < 10) {
  console.error(
    `build-tailwind-entry: only ${tokens} tokens extracted — the @theme block moved or shrank unexpectedly.`,
  )
  process.exit(1)
}

writeFileSync(
  join(ROOT, 'dist/tailwind.css'),
  `/*!
 * availability-datetime-picker — optional Tailwind token entry.
 *
 *   @import 'tailwindcss';
 *   @import 'availability-datetime-picker/tailwind.css';
 *
 * Gives your OWN Tailwind build the picker's design tokens, so you can write
 * bg-bdp-primary / rounded-bdp-lg / text-bdp-muted-foreground in your markup
 * and in the pickers' \`classNames\` prop.
 *
 * You do NOT need this to use the package — dist/styles.css is self-contained.
 * Every token still resolves through var(--bdp-*, default), so runtime
 * retheming works exactly as before.
 */
${theme}
`,
)
console.log(
  `build-tailwind-entry: dist/tailwind.css (${tokens} theme tokens, no @utility leaks)`,
)
