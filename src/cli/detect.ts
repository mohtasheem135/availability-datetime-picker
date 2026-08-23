/**
 * Project detection. Read-only: nothing here touches disk beyond reading.
 *
 * Every probe is best-effort and degrades to `unknown` rather than guessing —
 * a wrong guess here means writing an import into the wrong file, which is
 * worse than asking.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

export type Framework = 'next-app' | 'next-pages' | 'vite' | 'unknown'

export interface ProjectInfo {
  root: string
  framework: Framework
  /** File that should carry the JS import of the stylesheet. */
  codeEntry: string | null
  /** The app's own CSS entry, if one was found (for the Tailwind token entry). */
  styleEntry: string | null
  hasTailwind: boolean
  /** How Tailwind was detected, for the report. */
  tailwindEvidence: string | null
  /** Is the package itself a dependency yet? */
  packageInstalled: boolean
  /** File that already imports the stylesheet, if any — makes init a no-op. */
  alreadyImported: string | null
  /** File that already imports the Tailwind token entry, if any. */
  alreadyTokens: string | null
}

const PKG = 'availability-datetime-picker'
const STYLES_IMPORT = `${PKG}/styles.css`
const TOKENS_IMPORT = `${PKG}/tailwind.css`

const SKIP_DIRS = new Set([
  'node_modules',
  '.next',
  '.git',
  'dist',
  'build',
  'out',
  'coverage',
  '.turbo',
  '.vercel',
])

/** Walk up for the nearest package.json — npx may run from a subdirectory. */
export function findRoot(from: string): string {
  let dir = resolve(from)
  for (;;) {
    if (existsSync(join(dir, 'package.json'))) return dir
    const parent = dirname(dir)
    if (parent === dir) return resolve(from)
    dir = parent
  }
}

function firstExisting(root: string, candidates: string[]): string | null {
  for (const c of candidates) if (existsSync(join(root, c))) return c
  return null
}

/** Bounded recursive walk — skips build output and dependencies. */
function* walk(root: string, dir: string, depth: number): Generator<string> {
  if (depth > 6) return
  let entries: string[]
  try {
    entries = readdirSync(join(root, dir))
  } catch {
    return
  }
  for (const name of entries) {
    if (name.startsWith('.') && name !== '.') continue
    if (SKIP_DIRS.has(name)) continue
    const rel = dir === '.' ? name : `${dir}/${name}`
    let isDir = false
    try {
      isDir = statSync(join(root, rel)).isDirectory()
    } catch {
      continue
    }
    if (isDir) yield* walk(root, rel, depth + 1)
    else yield rel
  }
}

function readIfExists(path: string): string {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return ''
  }
}

export function detect(cwd: string): ProjectInfo {
  const root = findRoot(cwd)

  let pkg: {
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
  } = {}
  try {
    pkg = JSON.parse(readIfExists(join(root, 'package.json'))) as typeof pkg
  } catch {
    /* an unreadable package.json is not fatal — detection just degrades */
  }
  const deps = { ...pkg.dependencies, ...pkg.devDependencies }

  const nextConfig = firstExisting(root, [
    'next.config.ts',
    'next.config.mjs',
    'next.config.js',
    'next.config.cjs',
  ])
  const viteConfig = firstExisting(root, [
    'vite.config.ts',
    'vite.config.js',
    'vite.config.mjs',
  ])

  let framework: Framework = 'unknown'
  let codeEntry: string | null = null

  if (nextConfig || deps['next']) {
    const appLayout = firstExisting(root, [
      'app/layout.tsx',
      'src/app/layout.tsx',
      'app/layout.jsx',
      'src/app/layout.jsx',
      'app/layout.js',
      'src/app/layout.js',
    ])
    const pagesApp = firstExisting(root, [
      'pages/_app.tsx',
      'src/pages/_app.tsx',
      'pages/_app.jsx',
      'src/pages/_app.jsx',
      'pages/_app.js',
      'src/pages/_app.js',
    ])
    if (appLayout) {
      framework = 'next-app'
      codeEntry = appLayout
    } else if (pagesApp) {
      framework = 'next-pages'
      codeEntry = pagesApp
    } else {
      framework = 'next-app'
    }
  } else if (viteConfig || deps['vite']) {
    framework = 'vite'
    codeEntry = firstExisting(root, [
      'src/main.tsx',
      'src/main.ts',
      'src/main.jsx',
      'src/main.js',
      'src/index.tsx',
      'src/index.jsx',
    ])
  }

  // One pass over the tree: style entry, Tailwind evidence, existing imports.
  let styleEntry: string | null = null
  let tailwindEvidence: string | null = null
  let alreadyImported: string | null = null
  let alreadyTokens: string | null = null

  for (const rel of walk(root, '.', 0)) {
    const isCss = rel.endsWith('.css')
    const isCode = /\.(tsx?|jsx?|mjs)$/.test(rel)
    if (!isCss && !isCode) continue
    const text = readIfExists(join(root, rel))
    if (!text) continue

    if (isCss) {
      const importsTailwind =
        /@import\s+['"]tailwindcss/.test(text) || /@tailwind\s+/.test(text)
      if (importsTailwind && !tailwindEvidence) {
        tailwindEvidence = `${rel} imports tailwindcss`
      }
      // Prefer the CSS file that pulls in Tailwind; else the first global-ish one.
      if (importsTailwind && !styleEntry) styleEntry = rel
      else if (!styleEntry && /(globals?|index|main|app)\.css$/.test(rel)) {
        styleEntry = rel
      }
      if (text.includes(TOKENS_IMPORT)) alreadyTokens ??= rel
    }
    if (text.includes(STYLES_IMPORT)) alreadyImported ??= rel
    if (isCode && text.includes(TOKENS_IMPORT)) alreadyTokens ??= rel
  }

  if (!tailwindEvidence && deps['tailwindcss']) {
    tailwindEvidence = `tailwindcss ${deps['tailwindcss']} in package.json`
  }

  return {
    root,
    framework,
    codeEntry,
    styleEntry,
    hasTailwind: tailwindEvidence !== null,
    tailwindEvidence,
    packageInstalled: PKG in deps,
    alreadyImported,
    alreadyTokens,
  }
}

export function describeFramework(f: Framework): string {
  switch (f) {
    case 'next-app':
      return 'Next.js (App Router)'
    case 'next-pages':
      return 'Next.js (Pages Router)'
    case 'vite':
      return 'Vite'
    default:
      return 'unrecognised'
  }
}

export { PKG, STYLES_IMPORT, TOKENS_IMPORT }
export const rel = (root: string, p: string) => relative(root, p) || p
