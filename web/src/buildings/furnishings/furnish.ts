import { inStandardPosition, isSideways, turnPoint, turnSide, type RoomWallSide, type Turn } from '../room.ts'
import type { Room, RoomKind } from '../schemas.ts'
import { bathroom } from './bathroom.ts'
import { bedroom } from './bedroom.ts'
import { kitchen } from './kitchen.ts'
import { livingRoom } from './livingRoom.ts'
import type { Fixture, FixturePart } from './parts.ts'

const LAYOUTS: Record<RoomKind, (room: Room) => Fixture[]> = {
  kitchen,
  bathroom,
  bedroom,
  living_room: livingRoom,
  other: () => [],
}

export function furnish(room: Room): Fixture[] {
  const { room: standard, turn } = inStandardPosition(room)
  return LAYOUTS[room.kind](standard).map((fixture) => ({
    ...fixture,
    hidesWith: fixture.hidesWith === null ? null : turnSide(fixture.hidesWith, turn),
    parts: fixture.parts.map((part) => turnPart(part, turn)),
  }))
}

function turnPart(part: FixturePart, turn: Turn): FixturePart {
  const [x, z] = turnPoint([part.center[0], part.center[2]], turn)
  const [width, height, depth] = part.size
  return { ...part, center: [x, part.center[1], z], size: isSideways(turn) ? [depth, height, width] : part.size }
}

export function fixturesInView(fixtures: Fixture[], cutAwayWalls: ReadonlySet<RoomWallSide>): Fixture[] {
  return fixtures.filter((fixture) => fixture.hidesWith === null || !cutAwayWalls.has(fixture.hidesWith))
}
