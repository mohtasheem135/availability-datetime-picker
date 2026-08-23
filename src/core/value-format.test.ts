/**
 * Value-format codec contract. Like the engine matrix, every assertion must
 * hold under any runtime zone (`npm run test:tz`) — the codecs only ever
 * use the zone passed as an argument.
 */
import { describe, expect, it } from 'vitest'

import {
  decodeDay,
  decodeInstant,
  encodeDay,
  encodeInstant,
} from './value-format'

const INSTANT = Date.UTC(2026, 6, 17, 10, 30) // 2026-07-17T10:30:00.000Z

describe('encodeInstant / decodeInstant', () => {
  it('epoch-ms is the identity', () => {
    expect(encodeInstant(INSTANT, 'epoch-ms')).toBe(INSTANT)
    expect(decodeInstant(INSTANT, 'epoch-ms')).toBe(INSTANT)
  })

  it('epoch-seconds round-trips on-grid instants losslessly', () => {
    const encoded = encodeInstant(INSTANT, 'epoch-seconds')
    expect(encoded).toBe(INSTANT / 1000)
    expect(decodeInstant(encoded, 'epoch-seconds')).toBe(INSTANT)
  })

  it('iso encodes as UTC ISO-8601 and round-trips', () => {
    const encoded = encodeInstant(INSTANT, 'iso')
    expect(encoded).toBe('2026-07-17T10:30:00.000Z')
    expect(decodeInstant(encoded, 'iso')).toBe(INSTANT)
  })

  it('iso decodes offset timestamps to the same instant', () => {
    expect(decodeInstant('2026-07-17T16:00:00+05:30', 'iso')).toBe(INSTANT)
  })

  it('throws on unparseable input instead of emitting NaN', () => {
    expect(() => decodeInstant('not-a-date', 'iso')).toThrow(/cannot decode/)
    expect(() => decodeInstant('abc', 'epoch-seconds')).toThrow(/cannot decode/)
  })
})

describe('encodeDay / decodeDay', () => {
  it('day-key is the identity', () => {
    expect(encodeDay('2026-07-17', 'day-key', 'Asia/Kolkata')).toBe(
      '2026-07-17',
    )
    expect(decodeDay('2026-07-17', 'day-key', 'Asia/Kolkata')).toBe(
      '2026-07-17',
    )
  })

  it('instant formats encode the day START in the given zone', () => {
    // Kolkata is UTC+5:30 — local midnight Jul 17 is 18:30Z on Jul 16.
    expect(encodeDay('2026-07-17', 'iso', 'Asia/Kolkata')).toBe(
      '2026-07-16T18:30:00.000Z',
    )
    expect(encodeDay('2026-07-17', 'epoch-ms', 'UTC')).toBe(
      Date.UTC(2026, 6, 17),
    )
    expect(encodeDay('2026-07-17', 'epoch-seconds', 'UTC')).toBe(
      Date.UTC(2026, 6, 17) / 1000,
    )
  })

  it('round-trips through every instant format, zone-sensitively', () => {
    for (const zone of [
      'UTC',
      'Asia/Kolkata',
      'Pacific/Kiritimati',
      'America/New_York',
    ]) {
      for (const format of ['epoch-ms', 'epoch-seconds', 'iso'] as const) {
        const encoded = encodeDay('2026-07-17', format, zone)
        expect(decodeDay(encoded, format, zone)).toBe('2026-07-17')
      }
    }
  })

  it('an instant decodes to different day keys in different zones', () => {
    // 20:00Z on Jul 16 is already Jul 17 in Kiritimati (UTC+14).
    const eveningUtc = Date.UTC(2026, 6, 16, 20, 0)
    expect(decodeDay(eveningUtc, 'epoch-ms', 'UTC')).toBe('2026-07-16')
    expect(decodeDay(eveningUtc, 'epoch-ms', 'Pacific/Kiritimati')).toBe(
      '2026-07-17',
    )
  })
})
