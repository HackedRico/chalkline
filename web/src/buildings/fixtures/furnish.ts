import { inStandardPosition, isSideways, turnPoint, turnSide, typicalOpenings, wallLength, type RoomTurn, type RoomWallSide } from '../room.ts'
import type { FixtureName, PlacedFixture, Room, RoomKind, RoomLayout } from '../schemas.ts'
import { BATHROOM_FIXTURES, planBathroom } from './bathroom.ts'
import { BEDROOM_FIXTURES, planBedroom } from './bedroom.ts'
import { KITCHEN_FIXTURES, planKitchen } from './kitchen.ts'
import { LIVING_ROOM_FIXTURES, planLivingRoom } from './livingRoom.ts'
import type { Fixture, FixturePart } from './parts.ts'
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
  if (room.layout !== null) return drawn(room, room.layout.fixtures)
  const { room: standard, turn } = inStandardPosition(room)
  return drawn(standard, PLANS[room.kind](standard)).map((fixture) => ({
    ...fixture,
    hidesWith: fixture.hidesWith === null ? null : turnSide(fixture.hidesWith, turn),
    parts: fixture.parts.map((part) => turnPart(part, turn)),
  }))
}

function drawn(room: Room, fixtures: PlacedFixture[]): Fixture[] {
  return fixtures.flatMap((placed) => FIXTURES[placed.name].build(room, slotOf(room, placed), fixtures))
}

function turnPart(part: FixturePart, turn: RoomTurn): FixturePart {
  const [x, z] = turnPoint([part.center[0], part.center[2]], turn)
  const [width, height, depth] = part.size
  return { ...part, center: [x, part.center[1], z], size: isSideways(turn) ? [depth, height, width] : part.size }
}

export function fixturesInView(fixtures: Fixture[], cutAwayWalls: ReadonlySet<RoomWallSide>): Fixture[] {
  return fixtures.filter((fixture) => fixture.hidesWith === null || !cutAwayWalls.has(fixture.hidesWith))
}
