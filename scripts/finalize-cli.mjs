/**
 * Makes dist/cli/index.js actually runnable.
 *
 * `tsc` emits neither a shebang nor an executable bit, so without this the
 * `bin` entry resolves to a file the shell cannot start. npm creates the
 * symlink regardless, so the failure only shows up when a user runs
 * `npx availability-datetime-picker` — i.e. never in our own CI unless asserted.
 */
import { chmodSync, readFileSync, writeFileSync, existsSync } from 'node:fs'

const ENTRY = new URL('../dist/cli/index.js', import.meta.url).pathname
const SHEBANG = '#!/usr/bin/env node'

if (!existsSync(ENTRY)) {
  console.error('finalize-cli: dist/cli/index.js missing — did build:js run?')
  process.exit(1)
}

const source = readFileSync(ENTRY, 'utf8')
if (!source.startsWith(SHEBANG)) {
  writeFileSync(ENTRY, `${SHEBANG}\n${source}`)
}
chmodSync(ENTRY, 0o755)
console.log('finalize-cli: shebang + executable bit on dist/cli/index.js')
