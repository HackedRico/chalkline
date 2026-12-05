import type { ScopeLine } from './schemas.ts'

export function awaitsAnswer(line: ScopeLine): boolean {
  return line.questions.at(-1)?.author === 'customer'
}

export function countAwaitingAnswer(lines: ScopeLine[]): number {
  return lines.filter(awaitsAnswer).length
}

export function countOf(count: number, one: string, many: string): string {
  return count === 1 ? `1 ${one}` : `${count} ${many}`
}
