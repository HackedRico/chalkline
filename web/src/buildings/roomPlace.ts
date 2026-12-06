import { distanceToSegment, isInsideRing, normalizedRing, ringCentroid, wallSegments, type WallSegment } from './footprint.ts'
import { cross, distance, dot, subtract, type Point2 } from './geometry.ts'
import { SOUTH } from './house.ts'
import { frontWallIndex } from './openings.ts'
import type { Building, Room, RoomWallSide } from './schemas.ts'

export const BASEMENT_LEVEL = -1

export type RoomSize = { width_m: number; depth_m: number }
export type RoomSpot = { level: number; center: Point2 }
export type PlacedRoom = RoomSize & { center: Point2 }
export type RoomRecord = Omit<Room, 'setting'> & { level: number | null; center: Point2 | null }

export type HouseSpot = 'front_left' | 'front' | 'front_right' | 'left' | 'middle' | 'right' | 'back_left' | 'back' | 'back_right'

export type RoomPlace = RoomSpot & {
  fits: boolean
  outsideWalls: RoomWallSide[]
  doorWall: RoomWallSide
  where: HouseSpot
  description: string
}

type Third = 0 | 1 | 2
type Bounds = { left: number; right: number; back: number; front: number }
type Line = { point: Point2; direction: Point2 }

export type HouseFrame = {
  right: Point2
  front: Point2
  outline: Point2[]
  walls: WallSegment[]
  bounds: Bounds
  middle: Point2
}

const TOUCHING_M = 1e-4
const SNAP_TO_WALL_M = 0.25
const OUTSIDE_WALL_REACH_M = 0.25
const FACING_THE_SAME_WAY = Math.cos((20 * Math.PI) / 180)
const SAMPLES_ALONG_A_WALL = 24
const SHARE_ON_THE_OUTLINE = 0.5
const PARALLEL = 1e-9
const TIE = 1e-6

const OUTWARD: Record<RoomWallSide, Point2> = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] }
const DOOR_WALLS_IN_ORDER: readonly RoomWallSide[] = ['north', 'west', 'east', 'south']
const DOOR_WALL_OF_A_WHOLE_FLOOR: RoomWallSide = 'south'
const SNAP_DIRECTIONS: readonly Point2[] = [OUTWARD.west, OUTWARD.east, OUTWARD.north, OUTWARD.south]

const SPOTS_FROM_BACK_LEFT: readonly (readonly HouseSpot[])[] = [
  ['back_left', 'back', 'back_right'],
  ['left', 'middle', 'right'],
  ['front_left', 'front', 'front_right'],
]

const SPOT_WORDS: Record<HouseSpot, string> = {
  front_left: 'front left',
  front: 'front',
  front_right: 'front right',
  left: 'left side',
  middle: 'middle',
  right: 'right side',
  back_left: 'back left',
  back: 'back',
  back_right: 'back right',
}

const CORNER_WALLS: Partial<Record<HouseSpot, readonly [RoomWallSide, RoomWallSide]>> = {
  front_left: ['south', 'west'],
  front_right: ['south', 'east'],
  back_left: ['north', 'west'],
  back_right: ['north', 'east'],
}

const FLOOR_NAMES = ['First floor', 'Second floor', 'Third floor', 'Fourth floor', 'Fifth floor']

export function floorName(level: number): string {
  if (level < 0) {
    return 'Basement'
  }
  return FLOOR_NAMES[level] ?? `Floor ${level + 1}`
}

export function floorsOf(building: Building): number[] {
  return [BASEMENT_LEVEL, ...Array.from({ length: building.levels }, (_, level) => level)]
}

export function houseFrame(building: Building): HouseFrame {
  const ring = normalizedRing(building.footprint)
  const streetWalls = wallSegments(ring)
  const front = streetWalls[frontWallIndex(streetWalls, building.street_direction ?? SOUTH)].outward
  const right: Point2 = [front[1], -front[0]]
  const outline = ring.map((point): Point2 => [dot(point, right), dot(point, front)])
  const across = outline.map(([u]) => u)
  const deep = outline.map(([, v]) => v)
  return {
    right,
    front,
    outline,
    walls: wallSegments(outline),
    bounds: { left: Math.min(...across), right: Math.max(...across), back: Math.min(...deep), front: Math.max(...deep) },
    middle: ringCentroid(outline),
  }
}

export function toHouse(frame: HouseFrame, point: Point2): Point2 {
  return [dot(point, frame.right), dot(point, frame.front)]
}

export function fromHouse(frame: HouseFrame, [across, deep]: Point2): Point2 {
  return [across * frame.right[0] + deep * frame.front[0], across * frame.right[1] + deep * frame.front[1]]
}

export function houseSize(building: Building): RoomSize {
  const { bounds } = houseFrame(building)
  return { width_m: bounds.right - bounds.left, depth_m: bounds.front - bounds.back }
}

export function placeRoom(building: Building, size: RoomSize, wanted: RoomSpot): RoomPlace {
  const frame = houseFrame(building)
  const half = halfOf(size)
  const fitted = nearestFit(frame, toHouse(frame, wanted.center), half)
  const center = fitted === null ? frame.middle : snappedToWalls(frame, fitted, half)
  const outsideWalls = wallsOnTheOutline(frame, center, half)
  const where = spotOf(frame, center, half, outsideWalls)
  return {
    level: wanted.level,
    center: fromHouse(frame, center),
    fits: fitted !== null,
    outsideWalls,
    doorWall: wallFacingInside(frame, center, outsideWalls),
    where,
    description: `${floorName(wanted.level)}, ${wordsFor(where, outsideWalls)}`,
  }
}

export function roomInHouse(building: Building, room: RoomRecord): Room {
  if (room.level === null || room.center === null) {
    return { ...room, setting: null }
  }
  const { outsideWalls, doorWall } = placeRoom(building, room, { level: room.level, center: room.center })
  return { ...room, setting: { outsideWalls, doorWall, belowGround: room.level < 0 } }
}

export function startingSpot(building: Building, size: RoomSize, preferences: readonly HouseSpot[], taken: readonly PlacedRoom[]): Point2 {
  const frame = houseFrame(building)
  const half = halfOf(size)
  const occupied = taken.map((room) => ({ center: toHouse(frame, room.center), half: halfOf(room) }))
  const spots = preferences.map((spot) => nearestFit(frame, cornerOf(frame.bounds, half, spot), half) ?? frame.middle)
  const floorShared = (center: Point2) => occupied.reduce((area, other) => area + sharedArea(center, half, other.center, other.half), 0)
  const leastShared = spots.reduce<Point2>((best, center) => (floorShared(center) < floorShared(best) - TOUCHING_M ? center : best), spots[0] ?? frame.middle)
  return fromHouse(frame, leastShared)
}

function halfOf(size: RoomSize): Point2 {
  return [size.width_m / 2, size.depth_m / 2]
}

function cornerOf(bounds: Bounds, half: Point2, spot: HouseSpot): Point2 {
  const fromBack = SPOTS_FROM_BACK_LEFT.findIndex((row) => row.includes(spot))
  const fromLeft = SPOTS_FROM_BACK_LEFT[fromBack].indexOf(spot)
  const partWay = (from: number, to: number, thirds: number) => from + ((to - from) * thirds) / 2
  return [partWay(bounds.left + half[0], bounds.right - half[0], fromLeft), partWay(bounds.back + half[1], bounds.front - half[1], fromBack)]
}

function sharedArea(first: Point2, firstHalf: Point2, second: Point2, secondHalf: Point2): number {
  const shared = (axis: 0 | 1) => Math.max(0, firstHalf[axis] + secondHalf[axis] - Math.abs(first[axis] - second[axis]))
  return shared(0) * shared(1)
}

function fitsAt(frame: HouseFrame, center: Point2, half: Point2): boolean {
  const inner: Point2 = [half[0] - TOUCHING_M, half[1] - TOUCHING_M]
  return isInsideRing(center, frame.outline) && !frame.walls.some((wall) => passesThrough(wall, center, inner))
}

function passesThrough(wall: WallSegment, center: Point2, half: Point2): boolean {
  let enters = 0
  let leaves = 1
  for (const axis of [0, 1] as const) {
    const from = wall.start[axis] - center[axis]
    const travel = wall.end[axis] - wall.start[axis]
    if (Math.abs(travel) < PARALLEL) {
      if (Math.abs(from) >= half[axis]) {
        return false
      }
      continue
    }
    const first = (-half[axis] - from) / travel
    const second = (half[axis] - from) / travel
    enters = Math.max(enters, Math.min(first, second))
    leaves = Math.min(leaves, Math.max(first, second))
  }
  return leaves - enters > PARALLEL
}

function nearestFit(frame: HouseFrame, wanted: Point2, half: Point2): Point2 | null {
  if (fitsAt(frame, wanted, half)) {
    return wanted
  }
  const lines = limitLines(frame, half)
  const ontoALimit = lines.map((line) => projectOnto(line, wanted))
  const whereLimitsMeet = lines.flatMap((first, index) => lines.slice(index + 1).flatMap((second) => crossing(first, second)))
  return (
    [...ontoALimit, ...whereLimitsMeet]
      .map((candidate) => ({ candidate, away: distance(candidate, wanted) }))
      .sort((first, second) => first.away - second.away)
      .find(({ candidate }) => fitsAt(frame, candidate, half))?.candidate ?? null
  )
}

function limitLines(frame: HouseFrame, half: Point2): Line[] {
  const flushWithAWall = frame.walls.map((wall): Line => {
    const reach = Math.abs(wall.outward[0]) * half[0] + Math.abs(wall.outward[1]) * half[1]
    return { point: [wall.start[0] - wall.outward[0] * reach, wall.start[1] - wall.outward[1] * reach], direction: wall.direction }
  })
  const aroundAnInsideCorner = frame.walls
    .filter((wall, index) => cross(frame.walls[(index + frame.walls.length - 1) % frame.walls.length].direction, wall.direction) < -PARALLEL)
    .flatMap(({ start }): Line[] => [
      { point: [start[0] - half[0], start[1]], direction: [0, 1] },
      { point: [start[0] + half[0], start[1]], direction: [0, 1] },
      { point: [start[0], start[1] - half[1]], direction: [1, 0] },
      { point: [start[0], start[1] + half[1]], direction: [1, 0] },
    ])
  return [...flushWithAWall, ...aroundAnInsideCorner]
}

function projectOnto(line: Line, point: Point2): Point2 {
  const along = dot(subtract(point, line.point), line.direction)
  return [line.point[0] + line.direction[0] * along, line.point[1] + line.direction[1] * along]
}

function crossing(first: Line, second: Line): Point2[] {
  const turn = cross(first.direction, second.direction)
  if (Math.abs(turn) < PARALLEL) {
    return []
  }
  const along = cross(subtract(second.point, first.point), second.direction) / turn
  return [[first.point[0] + first.direction[0] * along, first.point[1] + first.direction[1] * along]]
}

function snappedToWalls(frame: HouseFrame, center: Point2, half: Point2): Point2 {
  return SNAP_DIRECTIONS.reduce((spot, direction) => {
    const pushed: Point2 = [spot[0] + direction[0] * SNAP_TO_WALL_M, spot[1] + direction[1] * SNAP_TO_WALL_M]
    const stopped = nearestFit(frame, pushed, half)
    return stopped !== null && distance(stopped, spot) < SNAP_TO_WALL_M - TOUCHING_M ? stopped : spot
  }, center)
}

function wallsOnTheOutline(frame: HouseFrame, center: Point2, half: Point2): RoomWallSide[] {
  const sides: RoomWallSide[] = ['north', 'east', 'south', 'west']
  return sides.filter((side) => {
    const outward = OUTWARD[side]
    const along: Point2 = [-outward[1], outward[0]]
    const reach = Math.abs(outward[0]) * half[0] + Math.abs(outward[1]) * half[1]
    const halfLength = Math.abs(along[0]) * half[0] + Math.abs(along[1]) * half[1]
    const onTheOutline = Array.from({ length: SAMPLES_ALONG_A_WALL + 1 }, (_, index) => {
      const offset = (index / SAMPLES_ALONG_A_WALL) * 2 - 1
      const point: Point2 = [center[0] + outward[0] * reach + along[0] * halfLength * offset, center[1] + outward[1] * reach + along[1] * halfLength * offset]
      return frame.walls.some((wall) => dot(wall.outward, outward) >= FACING_THE_SAME_WAY && distanceToSegment(point, wall) <= OUTSIDE_WALL_REACH_M)
    })
    return onTheOutline.filter(Boolean).length >= onTheOutline.length * SHARE_ON_THE_OUTLINE
  })
}

function wallFacingInside(frame: HouseFrame, center: Point2, outsideWalls: readonly RoomWallSide[]): RoomWallSide {
  const insideWalls = DOOR_WALLS_IN_ORDER.filter((side) => !outsideWalls.includes(side))
  if (insideWalls.length === 0) {
    return DOOR_WALL_OF_A_WHOLE_FLOOR
  }
  const towardTheMiddle = subtract(frame.middle, center)
  return insideWalls.reduce((best, side) => (dot(OUTWARD[side], towardTheMiddle) > dot(OUTWARD[best], towardTheMiddle) + TIE ? side : best))
}

function spotOf(frame: HouseFrame, center: Point2, half: Point2, outsideWalls: readonly RoomWallSide[]): HouseSpot {
  const { bounds } = frame
  const touches = (side: RoomWallSide) => outsideWalls.includes(side)
  const fromLeft = thirdOf(touches('west'), touches('east'), shareOfTheWay(center[0], bounds.left + half[0], bounds.right - half[0]))
  const fromBack = thirdOf(touches('north'), touches('south'), shareOfTheWay(center[1], bounds.back + half[1], bounds.front - half[1]))
  return SPOTS_FROM_BACK_LEFT[fromBack][fromLeft]
}

function shareOfTheWay(value: number, from: number, to: number): number {
  return to - from < TOUCHING_M ? 0.5 : (value - from) / (to - from)
}

function thirdOf(touchesLow: boolean, touchesHigh: boolean, share: number): Third {
  if (touchesLow !== touchesHigh) {
    return touchesLow ? 0 : 2
  }
  if (share < 1 / 3) {
    return 0
  }
  return share > 2 / 3 ? 2 : 1
}

function wordsFor(where: HouseSpot, outsideWalls: readonly RoomWallSide[]): string {
  const corner = CORNER_WALLS[where]
  const inTheCorner = corner !== undefined && corner.every((side) => outsideWalls.includes(side))
  return `${SPOT_WORDS[where]}${inTheCorner ? ' corner' : ''} of the house`
}
