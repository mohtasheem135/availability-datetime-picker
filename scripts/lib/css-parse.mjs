/**
 * Shared CSS reader for the build guards.
 *
 * Regex cannot do this job: selectors carry escaped braces, dots and colons
 * (`.max-h-\[92vh\]`, `.gap-0\.5`, `.hover\:bg-adp-x`), at-rules nest, and
 * declaration VALUES contain dots that look like class selectors
 * (`rgba(28,22,20,0.12)`). A guard built on regex silently mis-reads all of
 * these, which is exactly the class of failure these guards exist to catch.
 */

/** At-rules that wrap other rules (recurse into) vs. hold declarations (leaf). */
const NESTING_AT_RULES = new Set([
  'media',
  'supports',
  'layer',
  'container',
  'scope',
])

/**
 * Strips comments, honouring quoted strings. Must run before parsing: the
 * shipped sheet opens with a `/*! tailwindcss v4.3.2 *\/` banner, and leaving
 * it in makes the parser read `v4.3.2` as part of the next selector (yielding
 * phantom `.3` and `.2` classes) AND swallow the `@layer properties` block.
 */
export function stripComments(css) {
  let out = ''
  let i = 0
  while (i < css.length) {
    const ch = css[i]
    if (ch === '"' || ch === "'") {
      const end = endOfString(css, i)
      out += css.slice(i, end)
      i = end
      continue
    }
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2)
      i = end === -1 ? css.length : end + 2
      continue
    }
    out += ch
    i += 1
  }
  return out
}

/** @returns {Array<{context: string[], selector: string, decls: string}>} */
export function parse(css) {
  const out = []
  walk(stripComments(css), [])
  return out

  function walk(text, context) {
    let i = 0
    let prelude = ''
    while (i < text.length) {
      const ch = text[i]
      if (ch === '"' || ch === "'") {
        const end = endOfString(text, i)
        prelude += text.slice(i, end)
        i = end
        continue
      }
      if (ch === '\\') {
        prelude += text.slice(i, i + 2)
        i += 2
        continue
      }
      if (ch === '{') {
        const end = matchBrace(text, i)
        const body = text.slice(i + 1, end)
        const head = prelude.trim()
        prelude = ''
        i = end + 1
        const atName = head.startsWith('@')
          ? head.slice(1).split(/[\s(]/)[0]
          : null
        if (atName !== null && NESTING_AT_RULES.has(atName)) {
          walk(body, [...context, head])
        } else {
          out.push({ context, selector: head, decls: body })
        }
        continue
      }
      if (ch === ';' && prelude.trim().startsWith('@')) {
        out.push({ context, selector: prelude.trim() + ';', decls: '' })
        prelude = ''
        i += 1
        continue
      }
      prelude += ch
      i += 1
    }
  }
}

function endOfString(text, start) {
  const quote = text[start]
  let i = start + 1
  while (i < text.length) {
    if (text[i] === '\\') i += 2
    else if (text[i] === quote) return i + 1
    else i += 1
  }
  return i
}

function matchBrace(text, start) {
  let depth = 0
  let i = start
  while (i < text.length) {
    const ch = text[i]
    if (ch === '\\') {
      i += 2
      continue
    }
    if (ch === '"' || ch === "'") {
      i = endOfString(text, i)
      continue
    }
    if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return i
    }
    i += 1
  }
  throw new Error('unbalanced braces in stylesheet')
}

/**
 * Every class name appearing in a SELECTOR position, unescaped.
 * Reading only selectors is what keeps decimals in declaration values
 * (`0.12`) from being mistaken for classes.
 */
export function classNamesOf(css) {
  const names = new Set()
  for (const rule of parse(css)) {
    if (rule.selector.startsWith('@')) continue
    for (const m of rule.selector.matchAll(/\.((?:[a-zA-Z0-9_-]|\\.)+)/g)) {
      names.add(m[1].replace(/\\(.)/g, '$1'))
    }
  }
  return names
}

export function canonicalSelector(selector, prefix) {
  const stripped =
    prefix === undefined ? selector : selector.replaceAll(`.${prefix}\\:`, '.')
  return stripped
    .replace(/\\:/g, ':')
    .replace(/\s*([,>+~])\s*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

export function canonicalDecls(decls) {
  return decls
    .replace(/\s*([:;,])\s*/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/;$/, '')
    .trim()
}
