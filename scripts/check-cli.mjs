/**
 * Guard: the `bin` entry must actually be runnable, and must stay dependency-free.
 *
 * Three failures this prevents, none of which any other check can see:
 *
 *   1. A `bin` file with no shebang / no executable bit. npm links it anyway,
 *      so the break only surfaces when a user runs `npx availability-datetime-picker`.
 *   2. The CLI importing from the library layers. `npx` would then have to
 *      resolve React, Radix, vaul and react-day-picker before printing a
 *      prompt — turning an instant command into a multi-second install.
 *   3. A 'use client' directive leaking into the CLI, which would make Node
 *      treat the first statement as a no-op string and is a sign someone
 *      copied a library module as a template.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname
const DIST_CLI = join(ROOT, 'dist/cli')
const ENTRY = join(DIST_CLI, 'index.js')

const problems = []

if (!existsSync(ENTRY)) {
  console.error('check-cli: dist/cli/index.js is missing')
  process.exit(1)
}

// 1 — runnable
const source = readFileSync(ENTRY, 'utf8')
if (!source.startsWith('#!/usr/bin/env node')) {
  problems.push('dist/cli/index.js has no shebang — the bin entry cannot start')
}
if ((statSync(ENTRY).mode & 0o111) === 0) {
  problems.push('dist/cli/index.js is not executable')
}

// 2 + 3 — dependency-free, and not a client module
const files = readdirSync(DIST_CLI).filter(f => f.endsWith('.js'))
for (const file of files) {
  const text = readFileSync(join(DIST_CLI, file), 'utf8')
  if (/^\s*['"]use client['"]/m.test(text)) {
    problems.push(`dist/cli/${file} carries a 'use client' directive`)
  }
  for (const m of text.matchAll(
    /(?:^|\n)\s*import\s[^\n]*?from\s+['"]([^'"]+)['"]/g,
  )) {
    const spec = m[1]
    if (spec.startsWith('node:') || spec.startsWith('.')) continue
    problems.push(
      `dist/cli/${file} imports "${spec}" — the CLI must use only node: builtins and ` +
        `relative imports, so \`npx\` never has to resolve the runtime dependency tree`,
    )
  }
}

// 1b — it must actually run. The strongest of the three: everything above can
// pass while the program still throws on startup.
try {
  const out = execFileSync(process.execPath, [ENTRY, '--help'], {
    encoding: 'utf8',
    timeout: 20_000,
  })
  if (!/init/.test(out)) {
    problems.push('`--help` ran but printed no usage text')
  }
} catch (err) {
  problems.push(`\`node dist/cli/index.js --help\` failed: ${err.message}`)
}

if (problems.length > 0) {
  console.error('\ncheck-cli: FAILED\n')
  for (const p of problems) console.error(`  - ${p}\n`)
  process.exit(1)
}

console.log(
  `check-cli: bin entry runnable, ${files.length} modules, no runtime dependencies`,
)
