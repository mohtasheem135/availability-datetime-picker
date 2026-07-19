/**
 * Block parsing and interval normalization.
 *
 * CONTRACT: blocks are half-open `[start, end)` — `end` is the exact
 * instant availability resumes. If a backend means "blocked through the
 * whole end day", the consumer's mapping layer must extend `end` to that
 * zone's end-of-day — the engine semantics stay half-open.
 */
import {
  AvailabilityBlock,
  BlockParseIssue,
  MergedInterval,
  RawBlockInput,
} from './types'

export interface ParsedBlocks {
  blocks: AvailabilityBlock[]
  issues: BlockParseIssue[]
}

/**
 * Validate untrusted input. Malformed entries are never silently dropped:
 * every anomaly produces an issue the caller can report (case 16). Inverted
 * ranges are swapped rather than discarded — over-blocking is safer than
 * offering a booked resource.
 */
export function parseRawBlocks(raw: RawBlockInput[]): ParsedBlocks {
  const blocks: AvailabilityBlock[] = []
  const issues: BlockParseIssue[] = []

  for (const input of raw) {
    if (
      input == null ||
      typeof input.startMs !== 'number' ||
      typeof input.endMs !== 'number'
    ) {
      issues.push({
        id: input?.id ?? null,
        problem: 'missing-field',
        raw: input,
      })
      continue
    }
    if (!Number.isFinite(input.startMs) || !Number.isFinite(input.endMs)) {
      issues.push({ id: input.id ?? null, problem: 'non-finite', raw: input })
      continue
    }

    let { startMs: start, endMs: end } = input
    if (end < start) {
      issues.push({ id: input.id ?? null, problem: 'inverted', raw: input })
      ;[start, end] = [end, start]
    } else if (end === start) {
      // Zero-length block: no instant is blocked, but flag the anomaly.
      issues.push({ id: input.id ?? null, problem: 'inverted', raw: input })
      continue
    }

    blocks.push({
      id: input.id,
      start,
      end,
      kind: input.kind ?? 'unknown',
      label: input.label,
    })
  }

  blocks.sort((a, b) => a.start - b.start || a.end - b.end)
  return { blocks, issues }
}

/**
 * Merge overlapping or touching blocks into sorted disjoint intervals,
 * keeping every source block for reason attribution (case 13). Input must be
 * sorted by start (as `parseRawBlocks` returns).
 */
export function mergeBlocks(blocks: AvailabilityBlock[]): MergedInterval[] {
  const merged: MergedInterval[] = []
  for (const block of blocks) {
    const last = merged[merged.length - 1]
    if (last && block.start <= last.end) {
      last.end = Math.max(last.end, block.end)
      last.blocks.push(block)
    } else {
      merged.push({ start: block.start, end: block.end, blocks: [block] })
    }
  }
  return merged
}
