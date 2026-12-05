import { placeOnBuilding, type Building, type Pin, type Placement } from '../buildings/index.ts'
import { STATUS_LABELS, type LineNumbers } from './lineStatus.ts'
import { formatCents } from './money.ts'
import type { Project, ScopeLine } from './schemas.ts'

function spotOf(line: ScopeLine, building: Building): Placement | null {
  if (line.anchor !== null) return line.anchor
  return line.place === null ? null : placeOnBuilding(building, line.place)
}

export function pinsInSpace(project: Project, spaceId: string, numbers: LineNumbers): Pin[] {
  return project.lines.flatMap((line) => {
    const spot = line.space === spaceId ? spotOf(line, project.building) : null
    if (spot === null) return []
    const label = String(numbers.get(line.id) ?? line.position)
    return [
      {
        id: line.id,
        label,
        status: line.status,
        position: spot.position,
        normal: spot.normal,
        title: line.title,
        price: line.price_cents === null ? null : formatCents(line.price_cents),
        description: `Line ${label}, ${STATUS_LABELS[line.status]}: ${line.title}`,
      },
    ]
  })
}
