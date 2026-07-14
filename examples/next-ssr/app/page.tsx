/**
 * SERVER component (no 'use client'): imports the /core entry and runs the
 * engine during render. If any client file leaked into this graph, or a
 * 'use client' directive were lost from dist, `next build` fails here —
 * that is exactly what this example exists to catch.
 */
import {
  createAvailabilityEngine,
  formatDayTimeLabel,
} from 'availability-datetime-picker/core'

import { Pickers } from './pickers'

export default function Page() {
  const engine = createAvailabilityEngine([], { timeZone: 'UTC' })
  const fallback = engine.defaultRange()
  const serverNote = fallback
    ? `Server-side engine: first bookable window starts ${formatDayTimeLabel(fallback.pickup, 'UTC')} UTC`
    : 'Server-side engine: no bookable window in horizon'

  return (
    <main style={{ maxWidth: 640, margin: '0 auto', padding: 32 }}>
      <h1>datetime-picker — Next SSR smoke test</h1>
      <p data-testid='server-note'>{serverNote}</p>
      <Pickers />
    </main>
  )
}
