import { inStandardPosition, turnSide, typicalOpenings, wallLength, type RoomWallSide } from '../room.ts'
import type { FixtureName, PlacedFixture, Room, RoomKind, RoomLayout } from '../schemas.ts'
import { BATHROOM_FIXTURES, planBathroom } from './bathroom.ts'
import { BEDROOM_FIXTURES, planBedroom } from './bedroom.ts'
import { KITCHEN_FIXTURES, planKitchen } from './kitchen.ts'
import { LIVING_ROOM_FIXTURES, planLivingRoom } from './livingRoom.ts'
import type { Fixture } from './parts.ts'
import { slotOf, type FixtureKind } from './placement.ts'

export const FIXTURES: Record<FixtureName, FixtureKind> = { ...KITCHEN_FIXTURES, ...BATHROOM_FIXTURES, ...BEDROOM_FIXTURES, ...LIVING_ROOM_FIXTURES }

const PLANS: Record<RoomKind, (room: Room) => PlacedFixture[]> = {
  kitchen: planKitchen,
  bathroom: planBathroom,
  bedroom: planBedroom,
  living_room: planLivingRoom,
  other: () => [],
}

export function typicalLayout(room: Room): RoomLayout {
  const typical = { ...room, layout: null }
  const { room: standard, turn } = inStandardPosition(typical)
  const fixtures = PLANS[room.kind](standard).map((placed) => {
    const length = wallLength(standard, placed.side)
    const span: [number, number] = turn.mirrored ? [length - placed.span[1], length - placed.span[0]] : placed.span
    return { ...placed, side: turnSide(placed.side, turn), span }
  })
  return { openings: typicalOpenings(typical), fixtures }
}

export function roomLayout(room: Room): RoomLayout {
  return room.layout ?? typicalLayout(room)
}

export function furnish(room: Room): Fixture[] {
  const { fixtures } = roomLayout(room)
  return fixtures.flatMap((placed) => FIXTURES[placed.name].build(room, slotOf(room, placed), fixtures))
}

export function fixturesInView(fixtures: Fixture[], cutAwayWalls: ReadonlySet<RoomWallSide>): Fixture[] {
  return fixtures.filter((fixture) => fixture.hidesWith === null || !cutAwayWalls.has(fixture.hidesWith))
}
