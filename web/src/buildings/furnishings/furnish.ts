import type { RoomWallSide } from '../room.ts'
import type { Room, RoomKind } from '../schemas.ts'
import { bathroom } from './bathroom.ts'
import { bedroom } from './bedroom.ts'
import { kitchen } from './kitchen.ts'
import { livingRoom } from './livingRoom.ts'
import type { Fixture } from './parts.ts'

const LAYOUTS: Record<RoomKind, (room: Room) => Fixture[]> = {
  kitchen,
  bathroom,
  bedroom,
  living_room: livingRoom,
  other: () => [],
}

export function furnish(room: Room): Fixture[] {
  return LAYOUTS[room.kind](room)
}

export function fixturesInView(fixtures: Fixture[], cutAwayWalls: ReadonlySet<RoomWallSide>): Fixture[] {
  return fixtures.filter((fixture) => fixture.hidesWith === null || !cutAwayWalls.has(fixture.hidesWith))
}
