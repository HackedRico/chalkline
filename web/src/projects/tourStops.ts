import { inDisplayOrder } from './lineStatus.ts'
import { isPinned } from './places.ts'
import { EXTERIOR, type Project } from './schemas.ts'

export function tourStops(project: Project): string[] {
  const pinned = inDisplayOrder(project.lines).filter(isPinned)
  const spaces = [EXTERIOR, ...project.rooms.map((room) => room.id)]
  return spaces.flatMap((space) =>
    pinned.filter((line) => line.space === space).map((line) => line.id),
  )
}
