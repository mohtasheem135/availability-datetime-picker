/**
 * Guard: every class written in the source must exist in the shipped sheet.
 *
 * Tailwind does not error on a class it does not recognise — it emits nothing,
 * silently, and the style is simply absent at runtime. This package has shipped
 * that exact failure twice:
 *
 *   - `bg-amber`        the partially-booked-day dot rendered with no marker
 *   - `shadow-focus-v2` the trigger's focus glow, still missing today
 *
 * Both were found by hand, in production, long after release. A typo in a class
 * name is invisible to tsc, eslint, and the test suite; this is the only thing
 * standing between a mistyped utility and a shipped visual regression. It is
 * what makes renaming class strings by hand a safe operation.
 *
 * Detection: after the `adp:` prefixing, any string literal containing an
 * `adp:`-prefixed token is a class list, and every token in it must resolve.
 * Comments are blanked first — prose legitimately names classes (including
 * removed ones), and a doc comment is not a class list.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { classNamesOf } from './lib/css-parse.mjs'

const ROOT = new URL('..', import.meta.url).pathname
const SOURCE_DIRS = ['src/ui', 'src/react']
const UTILITY_PREFIX = 'adp:'

/** Real classes that intentionally back no CSS rule of their own. */
const NON_UTILITY_CLASSES = new Set([
  'bdp', // scope marker; carries the element reset, defined in index.css
])

/**
 * Structural hook classes (`bdp-day`, `bdp-slot`, …) are a public API for
 * consumer CSS and are deliberately rule-free, so they cannot be checked
 * against the stylesheet. They are checked against the PART map instead — a
 * mistyped hook class is exactly as silent as a mistyped utility, and just as
 * broken for the consumer who targeted it.
 */
const HOOK_CLASSES = new Set(
  [
    ...readFileSync(join(ROOT, 'src/ui/class-names.ts'), 'utf8').matchAll(
      /'(bdp-[a-z0-9-]+)'/g,
    ),
  ].map(m => m[1]),
)
if (HOOK_CLASSES.size === 0) {
  console.error(
    'check-css-classes: found no hook classes in src/ui/class-names.ts — the PART map moved or its shape changed.',
  )
  process.exit(1)
}

/**
 * Classes known to resolve to nothing, tracked for separate repair. Listed here
 * so the build stays green while keeping the debt visible on every run — never
 * add to this list to silence a NEW typo.
 */
const KNOWN_DEAD = new Map([
  [
    'shadow-focus-v2',
    'origin-app token with no --shadow-* counterpart; see docs/design-decisions.md #12.1',
  ],
])

/**
 * Blank out `//` and block comments, preserving every other character position
 * so reported line numbers stay exact. Quote-aware, because `'https://x'` and
 * `"a /* b"` are strings, not comments — a naive regex mangles both.
 */
function blankComments(src) {
  const out = src.split('')
  let i = 0
  let state = null // null | quote char | 'line' | 'block'
  while (i < src.length) {
    const c = src[i]
    const next = src[i + 1]
    if (state === null) {
      if (c === "'" || c === '"' || c === '`') state = c
      else if (c === '/' && next === '/') {
        state = 'line'
        out[i] = out[i + 1] = ' '
        i += 2
        continue
      } else if (c === '/' && next === '*') {
        state = 'block'
        out[i] = out[i + 1] = ' '
        i += 2
        continue
      }
    } else if (state === 'line') {
      if (c === '\n') state = null
      else out[i] = ' '
    } else if (state === 'block') {
      if (c === '*' && next === '/') {
        out[i] = out[i + 1] = ' '
        state = null
        i += 2
        continue
      }
      if (c !== '\n') out[i] = ' '
    } else {
      // inside a string: honour escapes, and end on the matching quote
      if (c === '\\') {
        i += 2
        continue
      }
      if (c === state) state = null
    }
    i += 1
  }
  return out.join('')
}

const shipped = classNamesOf(
  readFileSync(join(ROOT, 'dist/styles.css'), 'utf8'),
)

const files = []
for (const dir of SOURCE_DIRS) {
  for (const f of readdirSync(join(ROOT, dir))) {
    if (/\.tsx?$/.test(f)) files.push(join(dir, f))
  }
}

const missing = []
const deadSeen = new Set()
let checked = 0

for (const file of files) {
  const src = blankComments(readFileSync(join(ROOT, file), 'utf8'))
  src.split('\n').forEach((line, i) => {
    // Each quote style matched separately: a double-quoted class list may
    // legitimately contain single quotes (`after:content-['']`), and a single
    // pattern that excludes both quote characters silently skips it.
    const literals = [
      ...line.matchAll(/"([^"\n]*)"/g),
      ...line.matchAll(/'([^'\n]*)'/g),
      ...line.matchAll(/`([^`\n]*)`/g),
    ]
    for (const m of literals) {
      const tokens = m[1].trim().split(/\s+/).filter(Boolean)
      if (!tokens.some(t => t.startsWith(UTILITY_PREFIX))) continue
      for (const token of tokens) {
        if (NON_UTILITY_CLASSES.has(token)) continue
        if (HOOK_CLASSES.has(token)) continue
        if (token.startsWith('bdp-')) {
          missing.push({ file, line: i + 1, token, hook: true })
          continue
        }
        if (KNOWN_DEAD.has(token)) {
          deadSeen.add(token)
          continue
        }
        checked += 1
        if (!shipped.has(token)) {
          missing.push({ file, line: i + 1, token })
        }
      }
    }
  })
}

for (const [token, note] of KNOWN_DEAD) {
  if (!deadSeen.has(token)) continue
  if (shipped.has(token)) {
    console.error(
      `check-css-classes: "${token}" is listed as KNOWN_DEAD but now resolves — remove it from the list.`,
    )
    process.exit(1)
  }
  console.warn(
    `check-css-classes: known dead class still present — "${token}" (${note})`,
  )
}

if (missing.length > 0) {
  console.error(
    `check-css-classes: ${missing.length} class(es) produce NO CSS — they will be silently absent at runtime:\n`,
  )
  for (const m of missing) {
    console.error(
      `  ${m.file}:${m.line}  ${m.token}${m.hook ? '   (not in the PART map — src/ui/class-names.ts)' : ''}`,
    )
  }
  console.error(
    `\n  Either the name is a typo, or it needs a backing token in src/styles/theme.css.`,
  )
  process.exit(1)
}

console.log(
  `check-css-classes: ${checked} class usages across ${files.length} files all resolve` +
    ` (+${HOOK_CLASSES.size} rule-free hook classes)`,
)
