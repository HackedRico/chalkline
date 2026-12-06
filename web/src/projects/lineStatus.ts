import type { LineStatus, ScopeLine } from './schemas.ts'

export const STATUS_ORDER: readonly LineStatus[] = ['included', 'excluded', 'done']

export const STATUS_LABELS: Record<LineStatus, string> = {
  included: 'In the price',
  excluded: 'Not in the price',
  done: 'Already done',
}

export const STATUS_HINTS: Record<LineStatus, string> = {
  included: 'The price pays for these.',
  excluded: 'Not part of this job and not paid for.',
  done: 'Finished earlier. Nothing to do and no charge.',
}

export type LineGroup = { status: LineStatus; lines: ScopeLine[] }

export function groupByStatus(lines: readonly ScopeLine[]): LineGroup[] {
  return STATUS_ORDER.map((status) => ({
    status,
    lines: lines.filter((line) => line.status === status),
  }))
}

export function inDisplayOrder(lines: readonly ScopeLine[]): ScopeLine[] {
  return groupByStatus(lines).flatMap((group) => group.lines)
}

export type LineNumbers = ReadonlyMap<string, number>

export function numberLines(lines: readonly ScopeLine[]): LineNumbers {
  return new Map(inDisplayOrder(lines).map((line, index) => [line.id, index + 1]))
}
