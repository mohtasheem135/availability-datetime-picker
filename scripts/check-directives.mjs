/**
 * Guard: every client module must keep its 'use client' directive in the
 * emitted output, or RSC consumers will crash at runtime with hooks-in-
 * server-component errors. tsc preserves directives; this catches any
 * future build-tooling change that stops doing so.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const DIST = new URL('../dist', import.meta.url).pathname

// Modules that are intentionally server-safe (no hooks, no browser APIs).
const SERVER_SAFE = new Set([
  'ui/icons.js',
  'ui/cx.js',
  // Pure time-of-day math for the seeding rule — no hooks, no browser APIs.
  'react/default-time.js',
])

const failures = []
for (const layer of ['react', 'ui']) {
  for (const name of readdirSync(join(DIST, layer))) {
    if (!name.endsWith('.js')) continue
    const rel = `${layer}/${name}`
    if (SERVER_SAFE.has(rel)) continue
    const head = readFileSync(join(DIST, layer, name), 'utf8').slice(0, 200)
    if (!/^['"]use client['"]/.test(head.trimStart())) failures.push(rel)
  }
}

if (failures.length > 0) {
  console.error("check-directives: missing 'use client' in:", failures)
  process.exit(1)
}
console.log('check-directives: all client modules carry the directive')
