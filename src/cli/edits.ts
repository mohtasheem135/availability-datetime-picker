/**
 * Edit planning. Pure: every function here takes file text and returns file
 * text. Nothing writes to disk — index.ts does that, only after confirmation.
 *
 * Every edit is idempotent by construction: `plan*` returns null when the
 * import is already present, so re-running `init` is a no-op rather than a
 * duplicate line.
 */
import { STYLES_IMPORT, TOKENS_IMPORT } from './detect'

export interface Edit {
  /** Path relative to the project root. */
  file: string
  title: string
  /** The exact line being added, for the confirmation prompt. */
  line: string
  /** 1-based line number it will be inserted at. */
  at: number
  apply: (current: string) => string
}

/** Directives must stay first in the file — never insert above them. */
const DIRECTIVE = /^\s*['"]use (client|server|strict)['"]\s*;?\s*$/

function insertAt(text: string, index: number, line: string): string {
  const lines = text.split('\n')
  lines.splice(index, 0, line)
  return lines.join('\n')
}

/**
 * Where a JS/TS import should go: after the last leading import, or after any
 * directive prologue if there are no imports yet.
 */
function jsInsertIndex(text: string): number {
  const lines = text.split('\n')
  let lastImport = -1
  let afterDirectives = 0
  let seenCode = false

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? ''
    const trimmed = line.trim()
    if (DIRECTIVE.test(line)) {
      if (!seenCode) afterDirectives = i + 1
      continue
    }
    if (
      trimmed === '' ||
      trimmed.startsWith('//') ||
      trimmed.startsWith('/*')
    ) {
      continue
    }
    if (/^import\b/.test(trimmed)) {
      lastImport = i
      // A multi-line import: advance to its closing quote.
      if (
        !/from\s+['"][^'"]+['"];?\s*$/.test(trimmed) &&
        !/^import\s+['"]/.test(trimmed)
      ) {
        for (let j = i + 1; j < lines.length; j += 1) {
          lastImport = j
          if (/from\s+['"][^'"]+['"];?\s*$/.test(lines[j] ?? '')) break
        }
        i = lastImport
      }
      continue
    }
    seenCode = true
    break
  }
  return lastImport >= 0 ? lastImport + 1 : afterDirectives
}

/** Where a CSS `@import` should go: after the last leading at-import. */
function cssInsertIndex(text: string): number {
  const lines = text.split('\n')
  let last = -1
  let inComment = false
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? ''
    const trimmed = line.trim()
    if (inComment) {
      if (trimmed.includes('*/')) inComment = false
      continue
    }
    if (trimmed.startsWith('/*') && !trimmed.includes('*/')) {
      inComment = true
      continue
    }
    if (trimmed === '' || trimmed.startsWith('/*')) continue
    // @layer statements and @import/@source lines all belong to the prologue.
    if (/^@(import|layer|charset|source|plugin|config)\b/.test(trimmed)) {
      last = i
      continue
    }
    break
  }
  return last + 1
}

export function planStylesheetImport(
  file: string,
  text: string,
  quote: "'" | '"' = "'",
): Edit | null {
  if (text.includes(STYLES_IMPORT)) return null
  const line = `import ${quote}${STYLES_IMPORT}${quote}`
  const at = jsInsertIndex(text)
  return {
    file,
    title: 'Import the picker stylesheet',
    line,
    at: at + 1,
    apply: current => insertAt(current, jsInsertIndex(current), line),
  }
}

export function planTokenImport(file: string, text: string): Edit | null {
  if (text.includes(TOKENS_IMPORT)) return null
  const line = `@import '${TOKENS_IMPORT}';`
  const at = cssInsertIndex(text)
  return {
    file,
    title: 'Add the picker design tokens to your Tailwind build',
    line,
    at: at + 1,
    apply: current => insertAt(current, cssInsertIndex(current), line),
  }
}

/** Match the file's dominant quote style so the edit does not fight Prettier. */
export function quoteStyle(text: string): "'" | '"' {
  const single = (text.match(/from '/g) ?? []).length
  const double = (text.match(/from "/g) ?? []).length
  return double > single ? '"' : "'"
}

/** A few lines of context around the insertion point, for the prompt. */
export function previewEdit(text: string, edit: Edit): string {
  const lines = edit.apply(text).split('\n')
  const idx = edit.at - 1
  const from = Math.max(0, idx - 2)
  const to = Math.min(lines.length, idx + 3)
  const out: string[] = []
  for (let i = from; i < to; i += 1) {
    const marker = i === idx ? '+' : ' '
    const n = String(i + 1).padStart(3)
    out.push(`  ${marker} ${n} │ ${lines[i]}`)
  }
  return out.join('\n')
}
