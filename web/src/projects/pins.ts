import type { Pin } from '../buildings/index.ts'
import { STATUS_LABELS, type LineNumbers } from './lineStatus.ts'
import { formatCents } from './money.ts'
import type { ScopeLine } from './schemas.ts'

export function pinsInSpace(lines: ScopeLine[], spaceId: string, numbers: LineNumbers): Pin[] {
  return lines.flatMap((line) => {
    if (line.anchor === null || line.space !== spaceId) return []
    const label = String(numbers.get(line.id) ?? line.position)
    return [
      {
        id: line.id,
        label,
        status: line.status,
        position: line.anchor.position,
        normal: line.anchor.normal,
        title: line.title,
        price: line.price_cents === null ? null : formatCents(line.price_cents),
        description: `Line ${label}, ${STATUS_LABELS[line.status]}: ${line.title}`,
      },
    ]
  })
}
