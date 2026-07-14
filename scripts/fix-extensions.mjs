/**
 * tsc emits our extensionless relative imports verbatim, which bundlers
 * resolve but plain Node ESM does not. Rewrite every relative specifier in
 * dist/ (.js and .d.ts) to end in .js so the published output is valid
 * everywhere. All relative imports in this codebase point at files (never
 * directories), except bare layer barrels handled below.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const DIST = new URL('../dist', import.meta.url).pathname

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) yield* walk(p)
    else if (/\.(js|d\.ts)$/.test(name)) yield p
  }
}

const SPECIFIER = /(from\s+|import\s*\(\s*|import\s+)(['"])(\.{1,2}\/[^'"]+)\2/g

let rewrites = 0
for (const file of walk(DIST)) {
  const src = readFileSync(file, 'utf8')
  const out = src.replace(SPECIFIER, (whole, lead, quote, spec) => {
    if (/\.(js|css|json)$/.test(spec)) return whole
    rewrites += 1
    return `${lead}${quote}${spec}.js${quote}`
  })
  if (out !== src) writeFileSync(file, out)
}
console.log(`fix-extensions: rewrote ${rewrites} relative specifiers`)
