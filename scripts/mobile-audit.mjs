/**
 * Guard: the mobile sheets must stay usable on a phone.
 *
 * Every assertion here corresponds to a defect measured on the pre-1.2 mobile
 * surface, where the drawer sized itself to its content and stacked the
 * calendar and the time-slot list into one scroll region. None of it is
 * reachable from the engine test suite — `vitest.config.ts` runs
 * `src/core/**` in a `node` environment, so nothing else in the repo renders
 * these components at all.
 *
 * The harness is built here rather than checked in: it bundles the real
 * `dist/` against the package's own React, so the audit exercises what a
 * consumer installs, not a re-implementation of it.
 *
 * Playwright is deliberately NOT a dependency — it would add ~300MB of
 * browsers to every `npm install` for a check that runs in CI and locally on
 * demand. The script resolves it from wherever it exists and SKIPS cleanly
 * when it does not, so `npm run build` never breaks on a missing browser.
 *
 *   node scripts/mobile-audit.mjs            # all profiles
 *   node scripts/mobile-audit.mjs --headed   # watch it run
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync, copyFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname
const require = createRequire(import.meta.url)

/** Minimum hit area, per WCAG 2.5.5 (AAA) and the iOS HIG. */
const MIN_TOUCH_PX = 44

const DEVICES = ['iPhone SE', 'iPhone 13', 'Pixel 5', 'Galaxy S9+']

// ─────────────────────────────────────────────────────────────────────────────
// Resolve Playwright, or skip.
// ─────────────────────────────────────────────────────────────────────────────
function loadPlaywright() {
  for (const id of ['playwright', 'playwright-core']) {
    try {
      return require(id)
    } catch {
      /* try the next one */
    }
  }
  return null
}

const pw = loadPlaywright()
if (!pw) {
  console.log(
    'mobile-audit: SKIPPED — no playwright/playwright-core resolvable.\n' +
      '  Install one (npm i -D playwright && npx playwright install chromium)\n' +
      '  or run with NODE_PATH pointing at an existing install.',
  )
  process.exit(0)
}

// ─────────────────────────────────────────────────────────────────────────────
// Build a throwaway harness around dist/.
// ─────────────────────────────────────────────────────────────────────────────
// Under node_modules, not the system temp dir: esbuild resolves `react` and
// `react-dom` by walking up from the entry file, so a harness built outside
// the package tree cannot find them.
const dir = join(ROOT, 'node_modules/.cache/adp-mobile-audit')
rmSync(dir, { recursive: true, force: true })
mkdirSync(dir, { recursive: true })

// A fixed `now` and fixed blocks: the assertions are geometric, and a moving
// clock would make "the first selectable day" drift across runs.
const ENTRY = `
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import {
  DateTimeRangePicker,
  SingleDateTimePicker,
} from ${JSON.stringify(join(ROOT, 'dist/index.js'))}

const NOW = new Date('2026-08-24T09:00:00Z').getTime()
const DAY = 86400000
const BLOCKS = [
  { id: 'b1', startMs: NOW + 2 * DAY, endMs: NOW + 4 * DAY, kind: 'booking', label: 'Booked' },
  { id: 'b2', startMs: NOW + 15 * DAY, endMs: NOW + 17 * DAY, kind: 'booking', label: 'Booked' },
]

function App() {
  const blocks = React.useMemo(() => BLOCKS, [])
  const config = React.useMemo(() => ({ now: NOW }), [])
  const [range, setRange] = React.useState({ pickup: null, ret: null })
  const [single, setSingle] = React.useState(null)
  return (
    <div style={{ padding: 16, fontFamily: 'system-ui, sans-serif' }}>
      <div id="range-host">
        <DateTimeRangePicker
          blocks={blocks} config={config} timeZone="America/Chicago"
          value={range} onChange={setRange} />
      </div>
      <div id="single-host" style={{ marginTop: 24 }}>
        <SingleDateTimePicker
          blocks={blocks} config={config} timeZone="America/Chicago"
          label="Appointment" value={single} onChange={setSingle} />
      </div>
      <div id="pinned-host" style={{ marginTop: 24 }}>
        <SingleDateTimePicker
          blocks={blocks} config={config} timeZone="America/Chicago"
          label="Pinned" value={null} onChange={() => {}}
          mobile={{ fullScreen: true }} />
      </div>
    </div>
  )
}
createRoot(document.getElementById('root')).render(<App />)
`

writeFileSync(join(dir, 'entry.jsx'), ENTRY)
writeFileSync(
  join(dir, 'index.html'),
  `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="stylesheet" href="./styles.css"><style>body{margin:0}</style>
</head><body><div id="root"></div><script src="./bundle.js"></script></body></html>`,
)
copyFileSync(join(ROOT, 'dist/styles.css'), join(dir, 'styles.css'))

execFileSync(
  join(ROOT, 'node_modules/.bin/esbuild'),
  [
    join(dir, 'entry.jsx'),
    '--bundle',
    `--outfile=${join(dir, 'bundle.js')}`,
    '--loader:.jsx=jsx',
    '--jsx=automatic',
    '--format=iife',
    '--define:process.env.NODE_ENV="development"',
  ],
  { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] },
)

// ─────────────────────────────────────────────────────────────────────────────
// Assertions.
// ─────────────────────────────────────────────────────────────────────────────
const failures = []
const notes = []
/**
 * Every band in a sheet is inset by the same `sheet-gutter`, so their left
 * edges must agree. A 1px tolerance covers sub-pixel rounding in the
 * `min()`/`max()` the gutter is built from.
 */
const sameEdge = edges => {
  const xs = Object.values(edges)
  return xs.length > 1 && Math.max(...xs) - Math.min(...xs) <= 1
}
const describeEdges = edges =>
  Object.entries(edges)
    .map(([k, x]) => `${k} ${x}px`)
    .join(', ')

const check = (device, name, ok, detail) => {
  if (!ok) failures.push(`${device} · ${name}${detail ? ` — ${detail}` : ''}`)
}

const DATE_SHEET = '[data-surface="drawer"][data-step="date"]'
const TIME_SHEET = '[data-surface="drawer"][data-step="time"]'

/** Geometry of one sheet, measured in the page. Null when it is not open. */
const evalProbe = (page, sel) =>
  page.evaluate(sheetSel => {
    const d = document.querySelector(sheetSel)
    if (!d) return null
    const r = d.getBoundingClientRect()
    const rect = el => {
      const b = el.getBoundingClientRect()
      return {
        top: +b.top.toFixed(1),
        bottom: +b.bottom.toFixed(1),
        w: +b.width.toFixed(1),
        h: +b.height.toFixed(1),
      }
    }
    const shortestSide = els =>
      els.reduce((min, el) => {
        const b = el.getBoundingClientRect()
        return Math.min(min, b.width, b.height)
      }, Infinity)

    const scrollers = [...d.querySelectorAll('*')].filter(el => {
      const s = getComputedStyle(el)
      return (
        (s.overflowY === 'auto' || s.overflowY === 'scroll') &&
        el.scrollHeight > el.clientHeight + 1
      )
    })
    const days = [...d.querySelectorAll('.bdp-day')]
    const slots = [...d.querySelectorAll('.bdp-slot')]
    const months = [...d.querySelectorAll('.bdp-month')]
    const grid = d.querySelector('table')
    const list = d.querySelector('.bdp-slot-list')
    const footer = d.querySelector('.bdp-footer')
    const labelId = d.getAttribute('aria-labelledby')

    return {
      height: +r.height.toFixed(1),
      innerH: window.innerHeight,
      scrollerCount: scrollers.length,
      hasSafeBottom: [...d.classList].some(c => c.includes('safe-bottom')),
      smallestDay: days.length ? +shortestSide(days).toFixed(1) : null,
      smallestSlot: slots.length ? +shortestSide(slots).toFixed(1) : null,
      monthCount: months.length,
      // Every month must start below the previous one. False here means the
      // grid went horizontal — the `sm:flex-row` trap on a landscape phone.
      monthsStacked:
        months.length < 2
          ? null
          : months.every(
              (m, i) =>
                i === 0 ||
                m.getBoundingClientRect().top >
                  months[i - 1].getBoundingClientRect().top,
            ),
      gridFill: grid
        ? +((grid.getBoundingClientRect().width / r.width) * 100).toFixed(1)
        : null,
      slotList: list ? rect(list) : null,
      footer: footer ? rect(footer) : null,
      title: labelId
        ? (document.getElementById(labelId)?.textContent ?? null)
        : null,
      presentation: d.getAttribute('data-presentation'),
      summaryControls: [...d.querySelectorAll('.bdp-summary-control')].map(
        el => {
          const b = el.getBoundingClientRect()
          return {
            part: el.getAttribute('data-part'),
            active: el.hasAttribute('data-active'),
            disabled: el.disabled,
            text: (el.textContent || '').trim(),
            h: +b.height.toFixed(1),
          }
        },
      ),
      resizeControls: d.querySelectorAll('.bdp-sheet-resize').length,
      // Nothing may reach past the sheet's own edges.
      overflowingX: [...d.querySelectorAll('*')].filter(el => {
        const bb = el.getBoundingClientRect()
        return bb.right > r.right + 1 || bb.left < r.left - 1
      }).length,
      stepTextOccurrences: [...d.querySelectorAll('p,h1,h2,h3')]
        .map(e => (e.textContent || '').trim())
        .filter(t => /^(Pickup|Return) (date|time)$/.test(t)).length,
      // Every band in the sheet must start at the same x. A calendar inset
      // differently from the summary above it is what `sheet-gutter` exists
      // to prevent — it read as the grid overflowing its container.
      // One pinned row per sheet, never one per rendered month.
      weekdayCells: d.querySelectorAll('.bdp-weekday').length,
      // The list must open on a day that can be picked. A month grid starts
      // on the 1st, so today's month front-loads past days — 22 of them on
      // the audit's fixed clock, enough to push today off a 320px screen.
      opensOnActionableDay: (() => {
        const scroller = scrollers[0]
        if (!scroller) return null
        const first = d.querySelector(
          ".bdp-day:not([data-status='past']):not([aria-disabled='true'])",
        )
        if (!first) return null
        const box = first.getBoundingClientRect()
        const view = scroller.getBoundingClientRect()
        return box.top >= view.top - 1 && box.bottom <= view.bottom + 1
      })(),
      bandEdges: Object.fromEntries(
        [
          // The summary's own content edge, not its first child: a single
          // endpoint renders no caption, so `.bdp-summary-label` is absent
          // there and would silently drop the band from the comparison.
          ['summary', '.bdp-summary'],
          ['grid', 'table'],
          ['month', '.bdp-month-label'],
          ['slots', '.bdp-slot'],
          ['footer', '.bdp-footer'],
        ]
          .map(([k, sel2]) => {
            const el = d.querySelector(sel2)
            if (!el) return null
            const b = el.getBoundingClientRect()
            const pad = parseFloat(getComputedStyle(el).paddingLeft) || 0
            return [k, +(b.left + pad).toFixed(1)]
          })
          .filter(Boolean),
      ),
    }
  }, sel)

const swipe = async (page, x, y, dy, steps = 12) => {
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(x, y + (dy * i) / steps)
    await page.waitForTimeout(16)
  }
  await page.mouse.up()
  await page.waitForTimeout(600)
}

const browser = await pw.chromium.launch({
  headless: !process.argv.includes('--headed'),
})

try {
  for (const name of DEVICES) {
    const device = pw.devices[name]
    if (!device) {
      notes.push(`unknown device profile "${name}" — skipped`)
      continue
    }
    const ctx = await browser.newContext({ ...device, hasTouch: true })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(`file://${join(dir, 'index.html')}`, { waitUntil: 'load' })
    await page.waitForTimeout(500)

    // ── Step 1: the date sheet ────────────────────────────────────────────
    await page.locator('#range-host .bdp-trigger').first().click()
    await page.waitForTimeout(500)
    const openHeight = (await evalProbe(page, DATE_SHEET))?.height

    const dateSheet = await evalProbe(page, DATE_SHEET)
    check(name, 'date sheet opens', dateSheet !== null)
    if (dateSheet) {
      check(
        name,
        'one scroll region in the date sheet',
        dateSheet.scrollerCount === 1,
        `found ${dateSheet.scrollerCount}`,
      )
      check(
        name,
        'day cells meet the touch minimum',
        dateSheet.smallestDay >= MIN_TOUCH_PX,
        `smallest ${dateSheet.smallestDay}px < ${MIN_TOUCH_PX}px`,
      )
      check(
        name,
        'month grid fills the sheet width',
        dateSheet.gridFill >= 90,
        `only ${dateSheet.gridFill}%`,
      )
      check(
        name,
        'months are stacked vertically, never side by side',
        dateSheet.monthsStacked !== false,
      )
      check(
        name,
        'the month list renders a page, not the whole horizon',
        dateSheet.monthCount === 2,
        `${dateSheet.monthCount} month(s)`,
      )
      check(
        name,
        'nothing overflows the sheet horizontally',
        dateSheet.overflowingX === 0,
        `${dateSheet.overflowingX} element(s) past the edge`,
      )
      check(
        name,
        'the list opens on a day that can be picked',
        dateSheet.opensOnActionableDay === true,
        'the first selectable day is off screen on open',
      )
      check(
        name,
        'one weekday row per sheet, not one per month',
        dateSheet.weekdayCells === 7,
        `${dateSheet.weekdayCells} weekday cells (expected 7)`,
      )
      check(
        name,
        'every band shares one horizontal edge',
        sameEdge(dateSheet.bandEdges),
        describeEdges(dateSheet.bandEdges),
      )
      check(
        name,
        'the sheet height is the prop, so no resize control ships',
        dateSheet.resizeControls === 0,
        `${dateSheet.resizeControls} resize control(s)`,
      )
      check(
        name,
        'the summary shows a date and a time per endpoint',
        dateSheet.summaryControls.length === 4,
        `${dateSheet.summaryControls.length} control(s)`,
      )
      check(
        name,
        'summary controls meet the touch minimum',
        dateSheet.summaryControls.every(c => c.h >= MIN_TOUCH_PX),
        dateSheet.summaryControls.map(c => `${c.part} ${c.h}px`).join(', '),
      )
      check(
        name,
        'sheet reserves the home-indicator inset',
        dateSheet.hasSafeBottom,
      )
      check(
        name,
        'footer is on screen',
        dateSheet.footer !== null &&
          dateSheet.footer.bottom <= dateSheet.innerH + 1,
        dateSheet.footer &&
          `footer bottom ${dateSheet.footer.bottom} > ${dateSheet.innerH}`,
      )
      check(
        name,
        'date sheet announces its own step',
        dateSheet.title === 'Pickup date',
        `announced "${dateSheet.title}"`,
      )
      check(
        name,
        'step text is not duplicated',
        dateSheet.stepTextOccurrences <= 1,
        `"Pickup date" appears ${dateSheet.stepTextOccurrences}×`,
      )
    }

    // ── Step 2: picking a date opens the time sheet ───────────────────────
    await page
      .locator(
        `${DATE_SHEET} .bdp-day[data-status="available"]:not([aria-disabled])`,
      )
      .first()
      .click()
    await page.waitForTimeout(600)

    const afterPick = await evalProbe(page, DATE_SHEET)
    check(
      name,
      'date sheet height is unchanged by a selection',
      afterPick && Math.abs(afterPick.height - openHeight) < 1,
      afterPick && `${openHeight} -> ${afterPick.height}`,
    )

    const timeSheet = await evalProbe(page, TIME_SHEET)
    check(name, 'picking a date opens the time sheet', timeSheet !== null)
    if (timeSheet) {
      check(
        name,
        'one scroll region in the time sheet',
        timeSheet.scrollerCount === 1,
        `found ${timeSheet.scrollerCount}`,
      )
      check(
        name,
        'the slot list is fully on screen',
        timeSheet.slotList !== null &&
          timeSheet.slotList.top >= -1 &&
          timeSheet.slotList.bottom <= timeSheet.innerH + 1,
        timeSheet.slotList &&
          `top ${timeSheet.slotList.top}, bottom ${timeSheet.slotList.bottom}, viewport ${timeSheet.innerH}`,
      )
      check(
        name,
        'slot rows meet the touch minimum',
        timeSheet.smallestSlot >= MIN_TOUCH_PX,
        `smallest ${timeSheet.smallestSlot}px < ${MIN_TOUCH_PX}px`,
      )
      check(
        name,
        'time sheet announces its own step',
        timeSheet.title === 'Pickup time',
        `announced "${timeSheet.title}"`,
      )

      // ── The regression that cost a selection: a downward swipe inside the
      //    slot list used to dismiss the sheet outright.
      const box = await page
        .locator(`${TIME_SHEET} .bdp-slot-list`)
        .boundingBox()
      await page.evaluate(s => {
        document.querySelector(s + ' .bdp-slot-list').scrollTop = 0
      }, TIME_SHEET)
      await swipe(page, box.x + box.width / 2, box.y + box.height / 2, 200)
      const survived = await evalProbe(page, TIME_SHEET)
      check(
        name,
        'swiping down inside the slot list does not dismiss the sheet',
        survived !== null,
      )
    }

    // ── Default height, and nothing in the sheet can change it ───────────
    const timeDefault = await evalProbe(page, TIME_SHEET)
    check(
      name,
      'the time sheet defaults to the partial height',
      timeDefault?.presentation === 'sheet' && timeDefault.resizeControls === 0,
      `presentation ${timeDefault?.presentation}, ${timeDefault?.resizeControls} resize control(s)`,
    )

    // ── Reaching a time WITHOUT re-picking its date ───────────────────────
    await page.locator(`${TIME_SHEET} .bdp-sheet-back`).click()
    await page.waitForTimeout(600)
    await page
      .locator(`${DATE_SHEET} .bdp-summary-control[data-part="time"]`)
      .first()
      .click()
    await page.waitForTimeout(600)
    const viaSummary = await evalProbe(page, TIME_SHEET)
    check(
      name,
      'tapping a time in the summary opens that time step directly',
      viaSummary !== null && viaSummary.title === 'Pickup time',
      `announced "${viaSummary?.title}"`,
    )

    // ── Dismissal: the header's close control, then Escape ────────────────
    // Escape unwinds one sheet per press, so each needs to clear the exit
    // animation before the next — 300ms raced it and left the date sheet up.
    check(
      name,
      'the time sheet offers a close control',
      (await page.locator(`${TIME_SHEET} .bdp-sheet-close`).count()) === 1,
    )
    await page.keyboard.press('Escape')
    await page.waitForTimeout(700)
    check(
      name,
      'Escape closes the time step, not the whole picker',
      (await evalProbe(page, TIME_SHEET)) === null &&
        (await evalProbe(page, DATE_SHEET)) !== null,
    )

    await page.locator(`${DATE_SHEET} .bdp-sheet-close`).click()
    await page.waitForTimeout(700)
    check(
      name,
      'the close control dismisses the date sheet',
      (await evalProbe(page, DATE_SHEET)) === null,
    )

    // ── The single picker must not borrow the range picker's title ────────
    await page.locator('#single-host .bdp-trigger').first().click()
    await page.waitForTimeout(500)
    const single = await evalProbe(page, DATE_SHEET)
    check(
      name,
      'each picker announces its own sheet title',
      single !== null && single.title === 'Appointment',
      `announced "${single?.title}"`,
    )

    // ── `mobile.fullScreen` is the height, and it holds ───────────────────
    await page.keyboard.press('Escape')
    await page.waitForTimeout(700)
    await page.locator('#pinned-host .bdp-trigger').first().click()
    await page.waitForTimeout(500)
    const pinned = await evalProbe(page, DATE_SHEET)
    check(
      name,
      'mobile.fullScreen:true opens the sheet at the full viewport height',
      pinned !== null &&
        pinned.presentation === 'full' &&
        Math.abs(pinned.height - pinned.innerH) <= 1,
      pinned === null
        ? 'the sheet did not open'
        : `presentation ${pinned.presentation}, ${pinned.height}/${pinned.innerH}px`,
    )
    check(
      name,
      'a full-screen sheet is still a complete sheet',
      pinned !== null &&
        pinned.weekdayCells === 7 &&
        pinned.resizeControls === 0 &&
        (await page.locator(`${DATE_SHEET} .bdp-sheet-close`).count()) === 1,
      pinned === null
        ? 'the sheet did not open'
        : `weekdays ${pinned.weekdayCells}, resize ${pinned.resizeControls}`,
    )
    await page.keyboard.press('Escape')
    await page.waitForTimeout(700)

    check(name, 'no page errors', errors.length === 0, errors.join('; '))
    await ctx.close()
    console.log(`  ${name} — checked`)
  }
} finally {
  await browser.close()
  rmSync(dir, { recursive: true, force: true })
}

for (const n of notes) console.log(`mobile-audit: note — ${n}`)

if (failures.length > 0) {
  console.error(`\nmobile-audit: ${failures.length} failure(s):\n`)
  for (const f of failures) console.error(`  - ${f}`)
  process.exit(1)
}
console.log(
  `\nmobile-audit: all checks passed across ${DEVICES.length} device profiles.`,
)
