/**
 * `npx availability-datetime-picker init`
 *
 * Wires the package into an existing app: writes the stylesheet import into the
 * right entry file, and — only if the project already uses Tailwind — offers
 * the optional design-token entry.
 *
 * Rules this obeys:
 *   - never write without showing the exact line and asking (unless --yes)
 *   - never overwrite; only insert
 *   - idempotent: a second run reports "already set up" and changes nothing
 *   - zero runtime dependencies (node: builtins only), so `npx` is instant
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'

import { PKG, describeFramework, detect } from './detect'
import {
  Edit,
  planStylesheetImport,
  planTokenImport,
  previewEdit,
  quoteStyle,
} from './edits'

/** Kept as constants so Part 4's new cookbook page is a one-line change here. */
const DOCS = 'https://picker-cookbook-eta.vercel.app/docs/installation'
const DOCS_STYLING = 'https://picker-cookbook-eta.vercel.app/docs/theming'

const tty = process.stdout.isTTY === true
const c = {
  dim: (s: string) => (tty ? `\x1b[2m${s}\x1b[0m` : s),
  bold: (s: string) => (tty ? `\x1b[1m${s}\x1b[0m` : s),
  green: (s: string) => (tty ? `\x1b[32m${s}\x1b[0m` : s),
  yellow: (s: string) => (tty ? `\x1b[33m${s}\x1b[0m` : s),
  cyan: (s: string) => (tty ? `\x1b[36m${s}\x1b[0m` : s),
}

const HELP = `
${c.bold(`${PKG} init`)}

  Wires the picker into an existing Next.js or Vite app.

  ${c.bold('Usage')}
    npx ${PKG} init [options]

  ${c.bold('Options')}
    -y, --yes       Accept every proposed edit without prompting
        --dry-run   Show what would change and exit; writes nothing
    -h, --help      This message

  The stylesheet is self-contained — Tailwind is NOT required. If the project
  already uses Tailwind, init also offers an optional token entry so you can
  write bg-bdp-primary and friends in your own markup and in \`classNames\`.
`

interface Options {
  yes: boolean
  dryRun: boolean
}

/**
 * `help` and `error` are separate outcomes on purpose: a mistyped flag must
 * exit non-zero, or a broken `init --dry-runn` in someone's CI passes silently.
 */
type ParseResult =
  | { kind: 'run'; command: string; options: Options }
  | { kind: 'help' }
  | { kind: 'error'; message: string }

function parseArgs(argv: string[]): ParseResult {
  const options: Options = { yes: false, dryRun: false }
  let command = 'init'
  for (const arg of argv) {
    if (arg === '-h' || arg === '--help') return { kind: 'help' }
    else if (arg === '-y' || arg === '--yes') options.yes = true
    else if (arg === '--dry-run') options.dryRun = true
    else if (!arg.startsWith('-')) command = arg
    else return { kind: 'error', message: `Unknown option: ${arg}` }
  }
  return { kind: 'run', command, options }
}

function detectPackageManager(root: string): 'npm' | 'pnpm' | 'yarn' | 'bun' {
  if (existsSync(join(root, 'pnpm-lock.yaml'))) return 'pnpm'
  if (existsSync(join(root, 'yarn.lock'))) return 'yarn'
  if (existsSync(join(root, 'bun.lockb'))) return 'bun'
  return 'npm'
}

function installCommand(pm: string, pkgs: string[]): string {
  if (pm === 'yarn') return `yarn add -D ${pkgs.join(' ')}`
  if (pm === 'bun') return `bun add -d ${pkgs.join(' ')}`
  return `${pm} install -D ${pkgs.join(' ')}`
}

async function main(): Promise<number> {
  const parsed = parseArgs(process.argv.slice(2))
  if (parsed.kind === 'help') {
    console.log(HELP)
    return 0
  }
  if (parsed.kind === 'error') {
    console.error(`${parsed.message}\n${HELP}`)
    return 1
  }
  const { command, options } = parsed
  if (command !== 'init') {
    console.error(`Unknown command: ${command}\n${HELP}`)
    return 1
  }

  const info = detect(process.cwd())
  const interactive = tty && process.stdin.isTTY === true && !options.yes

  if (!interactive && !options.yes && !options.dryRun) {
    console.error(
      'Not running in a terminal. Re-run with --yes to accept the proposed edits,\n' +
        'or --dry-run to see them without writing.',
    )
    return 1
  }

  console.log(`\n${c.bold(`${PKG} init`)}\n`)
  console.log(`  project    ${c.cyan(info.root)}`)
  console.log(`  framework  ${describeFramework(info.framework)}`)
  console.log(
    `  tailwind   ${info.hasTailwind ? c.green(`yes ${c.dim(`(${info.tailwindEvidence})`)}`) : 'not detected'}`,
  )
  if (!info.packageInstalled) {
    console.log(
      `  package    ${c.yellow('not in package.json')} ${c.dim('— install it before building')}`,
    )
  }
  console.log()

  const rl = interactive
    ? createInterface({ input: process.stdin, output: process.stdout })
    : null
  const ask = async (question: string, fallback: boolean): Promise<boolean> => {
    if (!rl) return fallback
    const answer = (await rl.question(`${question} ${c.dim('[Y/n]')} `)).trim()
    return answer === '' || /^y(es)?$/i.test(answer)
  }

  const applied: string[] = []
  const skipped: string[] = []

  try {
    // ---- 0. the package itself. `npx <pkg> init` commonly runs before any
    // install, and an import written into a file that cannot resolve is worse
    // than no import at all.
    if (!info.packageInstalled && interactive) {
      const pm = detectPackageManager(info.root)
      const cmd =
        pm === 'yarn'
          ? `yarn add ${PKG}`
          : pm === 'bun'
            ? `bun add ${PKG}`
            : `${pm} install ${PKG}`
      const wants = await ask(`  Install ${PKG}? ${c.dim(`(${cmd})`)}`, true)
      if (wants) {
        if (options.dryRun) {
          console.log(`  ${c.dim('[dry run]')} would run: ${cmd}`)
        } else {
          console.log(`  ${c.dim(`$ ${cmd}`)}`)
          const [bin, ...args] = cmd.split(' ')
          const result = spawnSync(bin as string, args, {
            cwd: info.root,
            stdio: 'inherit',
          })
          if (result.status !== 0) {
            console.error(
              `  ${c.yellow('!')} install failed — run it yourself.`,
            )
          } else {
            applied.push(`installed ${PKG}`)
          }
        }
      }
      console.log()
    }

    // ---- 1. the stylesheet import (the fiddly step this command exists for)
    if (info.alreadyImported) {
      console.log(
        `${c.green('✓')} stylesheet already imported in ${c.cyan(info.alreadyImported)}`,
      )
      skipped.push('stylesheet import')
    } else if (!info.codeEntry) {
      console.log(
        `${c.yellow('!')} could not find an entry file to import the stylesheet into.\n` +
          `  Add this line yourself, once, anywhere that runs on every page:\n\n` +
          `      import '${PKG}/styles.css'\n`,
      )
      skipped.push('stylesheet import')
    } else {
      const path = join(info.root, info.codeEntry)
      const text = readFileSync(path, 'utf8')
      const edit = planStylesheetImport(info.codeEntry, text, quoteStyle(text))
      if (edit) await run(edit, path, text)
    }

    // ---- 2. the optional Tailwind token entry
    if (info.hasTailwind) {
      if (info.alreadyTokens) {
        console.log(
          `${c.green('✓')} design tokens already imported in ${c.cyan(info.alreadyTokens)}`,
        )
      } else if (info.styleEntry) {
        console.log(
          `\n  ${c.bold('Optional:')} add the picker's design tokens to your Tailwind build,\n` +
            `  so ${c.cyan('bg-bdp-primary')} / ${c.cyan('rounded-bdp-lg')} work in your own markup and in\n` +
            `  the pickers' ${c.cyan('classNames')} prop. Not required — the stylesheet is\n` +
            `  self-contained either way.\n`,
        )
        const path = join(info.root, info.styleEntry)
        const text = readFileSync(path, 'utf8')
        const edit = planTokenImport(info.styleEntry, text)
        if (edit) await run(edit, path, text, false)
      }
    } else {
      console.log(
        `\n  ${c.dim('Tailwind is not required — the shipped stylesheet is self-contained.')}`,
      )
      if (interactive) {
        const pm = detectPackageManager(info.root)
        const cmd = installCommand(pm, ['tailwindcss', '@tailwindcss/postcss'])
        const wants = await ask(
          `  Install Tailwind anyway? ${c.dim(`(${cmd})`)}`,
          false,
        )
        if (wants) {
          if (options.dryRun) {
            console.log(`  ${c.dim('[dry run]')} would run: ${cmd}`)
          } else {
            console.log(`  ${c.dim(`$ ${cmd}`)}`)
            const [bin, ...args] = cmd.split(' ')
            const result = spawnSync(bin as string, args, {
              cwd: info.root,
              stdio: 'inherit',
            })
            if (result.status !== 0) {
              console.error(
                `  ${c.yellow('!')} install failed — run it yourself.`,
              )
            } else {
              applied.push('installed Tailwind')
            }
          }
        }
      }
    }
  } finally {
    rl?.close()
  }

  console.log()
  if (options.dryRun) {
    console.log(`${c.yellow('dry run')} — nothing was written.\n`)
    return 0
  }
  if (applied.length === 0 && skipped.length > 0) {
    console.log(`${c.green('Already set up.')} Nothing to change.\n`)
  } else {
    console.log(`${c.green('Done.')}\n`)
    console.log(`  Get started  ${c.cyan(DOCS)}`)
    console.log(`  Styling      ${c.cyan(DOCS_STYLING)}\n`)
  }
  return 0

  async function run(
    edit: Edit,
    path: string,
    text: string,
    defaultYes = true,
  ): Promise<void> {
    console.log(`\n  ${c.bold(edit.title)}`)
    console.log(`  ${c.cyan(edit.file)}\n`)
    console.log(previewEdit(text, edit))
    console.log()
    const ok = options.yes || (await ask('  Apply this edit?', defaultYes))
    if (!ok) {
      console.log(`  ${c.dim('skipped')}`)
      skipped.push(edit.title)
      return
    }
    if (options.dryRun) {
      console.log(`  ${c.dim('[dry run] not written')}`)
      return
    }
    writeFileSync(path, edit.apply(text))
    console.log(`  ${c.green('written')}`)
    applied.push(edit.title)
  }
}

main().then(
  code => {
    process.exit(code)
  },
  (err: unknown) => {
    console.error(`\n${PKG} init failed:`, err)
    process.exit(1)
  },
)
