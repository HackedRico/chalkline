import type { Point2 } from '../footprint.ts'
import { newOpening, wallFrame, type RoomWallSide } from '../room.ts'
import type { FixtureName, PlacedFixture, Room, RoomLayout, RoomOpening } from '../schemas.ts'
import { FIXTURES } from './furnish.ts'
import { length, middle, type Box, type Span } from './parts.ts'
import { claim, clearance, exactly, freeSpans, keepClear, slotIn, slotOf, type Profile } from './placement.ts'

export type Piece = { kind: 'fixture'; index: number } | { kind: 'opening'; index: number }
export type WallSpot = { side: RoomWallSide; along: number }
export type Addition = { kind: 'fixture'; name: FixtureName } | { kind: 'opening'; opening: RoomOpening['kind'] }

const SIDES: readonly RoomWallSide[] = ['north', 'east', 'south', 'west']
const SITS_IN_A_COUNTER: ReadonlySet<FixtureName> = new Set(['sink', 'range', 'dishwasher'])

export function nearestWall(room: Room, [x, z]: Point2): WallSpot {
  const distance: Record<RoomWallSide, number> = {
    north: Math.abs(z + room.depth_m / 2),
    south: Math.abs(z - room.depth_m / 2),
    west: Math.abs(x + room.width_m / 2),
    east: Math.abs(x - room.width_m / 2),
  }
  const side = SIDES.reduce((nearest, next) => (distance[next] < distance[nearest] ? next : nearest))
  return { side, along: alongWall(room, side, [x, z]) }
}

export function alongWall(room: Room, side: RoomWallSide, [x, z]: Point2): number {
  const wall = wallFrame(room, side)
  const along = (x - wall.start[0]) * wall.along[0] + (z - wall.start[1]) * wall.along[1]
  return Math.min(Math.max(along, 0), wall.length)
}

export function moved(room: Room, layout: RoomLayout, piece: Piece, spot: WallSpot): RoomLayout | null {
  if (piece.kind === 'fixture') {
    const placed = layout.fixtures[piece.index]
    const others = layout.fixtures.filter((_, index) => index !== piece.index)
    const span = fixtureSpanNear({ ...room, layout: { ...layout, fixtures: others } }, placed.name, length(placed.span), spot)
    return span === null ? null : { ...layout, fixtures: layout.fixtures.map((fixture, index) => (index === piece.index ? { ...placed, side: spot.side, span } : fixture)) }
  }
  const opening = layout.openings[piece.index]
  const others = layout.openings.filter((_, index) => index !== piece.index)
  const center = openingCenterNear({ ...room, layout: { ...layout, openings: others } }, opening, spot)
  return center === null ? null : { ...layout, openings: layout.openings.map((each, index) => (index === piece.index ? { ...opening, side: spot.side, center } : each)) }
}

export function added(room: Room, layout: RoomLayout, addition: Addition): RoomLayout | null {
  const arranged = { ...room, layout }
  const middleOf = (side: RoomWallSide): WallSpot => ({ side, along: wallFrame(room, side).length / 2 })
  if (addition.kind === 'fixture') {
    for (const width of FIXTURES[addition.name].widths) {
      for (const spot of SIDES.map(middleOf)) {
        const span = fixtureSpanNear(arranged, addition.name, width, spot)
        if (span !== null) {
          return { ...layout, fixtures: [...layout.fixtures, { name: addition.name, side: spot.side, span }] }
        }
      }
    }
    return null
  }
  for (const spot of SIDES.map(middleOf)) {
    const opening = newOpening(room, addition.opening, spot.side)
    const center = opening === null ? null : openingCenterNear(arranged, opening, spot)
    if (opening !== null && center !== null) {
      return { ...layout, openings: [...layout.openings, { ...opening, center }] }
    }
  }
  return null
}

export function removed(layout: RoomLayout, piece: Piece): RoomLayout {
  return piece.kind === 'fixture'
    ? { ...layout, fixtures: layout.fixtures.filter((_, index) => index !== piece.index) }
    : { ...layout, openings: layout.openings.filter((_, index) => index !== piece.index) }
}

export function fixtureDepth(room: Room, placed: PlacedFixture): number {
  return Math.max(...FIXTURES[placed.name].profiles(room, placed.span).map((profile) => profile.out[1]))
}

function fixtureSpanNear(arranged: Room, name: FixtureName, width: number, spot: WallSpot): [number, number] | null {
  const others = arranged.layout?.fixtures ?? []
  const taken = [...keepClear(arranged), ...claims(arranged, others.filter((other) => !sharesFloor(name, other.name)))]
  const profiles = FIXTURES[name].profiles(arranged, [0, width])
  return asPair(slotIn(freeSpans(wallFrame(arranged, spot.side), profiles, taken), exactly(width), spot.along))
}

function openingCenterNear(arranged: Room, opening: RoomOpening, spot: WallSpot): number | null {
  const box = clearance({ ...opening, center: 0 })
  const profile: Profile = { out: box.out, up: box.up }
  const taken = [...keepClear(arranged), ...claims(arranged, arranged.layout?.fixtures ?? [])]
  const slot = slotIn(freeSpans(wallFrame(arranged, spot.side), [profile], taken), exactly(length(box.along)), spot.along)
  return slot === null ? null : middle(slot)
}

function claims(room: Room, fixtures: readonly PlacedFixture[]): Box[] {
  return fixtures.flatMap((placed) => claim(slotOf(room, placed), FIXTURES[placed.name].profiles(room, placed.span)))
}

function sharesFloor(first: FixtureName, second: FixtureName): boolean {
  return (first === 'counter' && SITS_IN_A_COUNTER.has(second)) || (second === 'counter' && SITS_IN_A_COUNTER.has(first))
}

function asPair(span: Span | null): [number, number] | null {
  return span === null ? null : [span[0], span[1]]
}
