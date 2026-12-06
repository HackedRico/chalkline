import { dot, type Point2 } from './geometry.ts'
import { wallSideSchema, type Room, type RoomKind, type RoomOpening, type RoomSetting, type RoomWallSide, type Vec3 } from './schemas.ts'

export type { RoomOpening, RoomWallSide } from './schemas.ts'

export type RoomWall = {
  side: RoomWallSide
  center: Vec3
  outward: Point2
  length: number
  height: number
}

export const WALL_SIDES: readonly RoomWallSide[] = wallSideSchema.options
export const OUTWARD: Record<RoomWallSide, Point2> = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] }
export const OPPOSITE: Record<RoomWallSide, RoomWallSide> = { north: 'south', south: 'north', east: 'west', west: 'east' }
export const WALL_WORDS: Record<RoomWallSide, string> = { north: 'back', east: 'right', south: 'front', west: 'left' }
export const ROOM_WALL_M = 0.14

export function alongOf(side: RoomWallSide): Point2 {
  const outward = OUTWARD[side]
  return [-outward[1], outward[0]]
}

export function roomWalls(room: Room): RoomWall[] {
  const halfWidth = room.width_m / 2
  const halfDepth = room.depth_m / 2
  return WALL_SIDES.map((side) => {
    const outward = OUTWARD[side]
    const alongX = outward[0] === 0
    return {
      side,
      outward,
      center: [outward[0] * halfWidth, room.height_m / 2, outward[1] * halfDepth],
      length: alongX ? room.width_m : room.depth_m,
      height: room.height_m,
    }
  })
}

export function hiddenSurfaces(room: Room, camera: Vec3): { walls: Set<RoomWallSide>; ceiling: boolean } {
  const walls = roomWalls(room).filter((wall) => {
    const toCamera: Point2 = [camera[0] - wall.center[0], camera[2] - wall.center[2]]
    return dot(wall.outward, toCamera) > 0
  })
  return { walls: new Set(walls.map((wall) => wall.side)), ceiling: camera[1] > room.height_m }
}

export type WallFrame = {
  side: RoomWallSide
  start: Point2
  along: Point2
  inward: Point2
  length: number
  reach: number
  height: number
}

export function wallFrame(room: Room, side: RoomWallSide): WallFrame {
  const outward = OUTWARD[side]
  const along = alongOf(side)
  const runsAlongWidth = outward[0] === 0
  const length = runsAlongWidth ? room.width_m : room.depth_m
  return {
    side,
    along,
    inward: [-outward[0], -outward[1]],
    start: [(outward[0] * room.width_m - along[0] * length) / 2, (outward[1] * room.depth_m - along[1] * length) / 2],
    length,
    reach: runsAlongWidth ? room.depth_m : room.width_m,
    height: room.height_m,
  }
}

export type RoomTurn = { quarterTurns: number; mirrored: boolean }

const DOOR_WALL_WHEN_STANDARD: RoomWallSide = 'north'

function turnOf(setting: RoomSetting | null): RoomTurn {
  if (setting === null) {
    return { quarterTurns: 0, mirrored: false }
  }
  const quarterTurns = WALL_SIDES.indexOf(setting.doorWall)
  const windowWalls = setting.outsideWalls.filter((side) => side !== setting.doorWall).map((side) => turnedBy(side, -quarterTurns))
  return { quarterTurns, mirrored: windowWalls.includes('east') && !windowWalls.includes('west') }
}

function turnedBy(side: RoomWallSide, quarterTurns: number): RoomWallSide {
  return WALL_SIDES[(WALL_SIDES.indexOf(side) + quarterTurns + WALL_SIDES.length) % WALL_SIDES.length]
}

function mirrored(side: RoomWallSide): RoomWallSide {
  return WALL_SIDES[(WALL_SIDES.length - WALL_SIDES.indexOf(side)) % WALL_SIDES.length]
}

export function turnSide(side: RoomWallSide, turn: RoomTurn): RoomWallSide {
  return turnedBy(turn.mirrored ? mirrored(side) : side, turn.quarterTurns)
}

function standardSide(side: RoomWallSide, turn: RoomTurn): RoomWallSide {
  const unturned = turnedBy(side, -turn.quarterTurns)
  return turn.mirrored ? mirrored(unturned) : unturned
}

export function turnPoint([x, z]: Point2, turn: RoomTurn): Point2 {
  let turned: Point2 = [turn.mirrored ? -x : x, z]
  for (let quarter = 0; quarter < turn.quarterTurns; quarter += 1) {
    turned = [-turned[1], turned[0]]
  }
  return turned
}

export function isSideways(turn: RoomTurn): boolean {
  return turn.quarterTurns % 2 === 1
}

export function inStandardPosition(room: Room): { room: Room; turn: RoomTurn } {
  const turn = turnOf(room.setting)
  if (room.setting === null) {
    return { room, turn }
  }
  const [width_m, depth_m] = isSideways(turn) ? [room.depth_m, room.width_m] : [room.width_m, room.depth_m]
  const setting: RoomSetting = {
    ...room.setting,
    doorWall: DOOR_WALL_WHEN_STANDARD,
    outsideWalls: room.setting.outsideWalls.map((side) => standardSide(side, turn)),
  }
  return { room: { ...room, width_m, depth_m, setting }, turn }
}

type WindowRule = { sill: number; maxWidth: number; maxHeight: number; center: (wallLength: number, width: number) => number }

const MIDDLE_OF_THE_WALL = (wallLength: number) => wallLength / 2
const PLAIN_WINDOW: WindowRule = { sill: 0.9, maxWidth: 1.4, maxHeight: 1.3, center: MIDDLE_OF_THE_WALL }
const HEAD_ROOM_ABOVE_WINDOW_M = 0.3
const CORNER_TO_DOOR_M = 0.15
const BASEMENT_WINDOW_HEIGHT_M = 0.45
const BASEMENT_WINDOW_WIDTH_M = 0.8
const WINDOW_WALLS_WHEN_STANDARD: readonly RoomWallSide[] = ['west', 'south', 'east']
const WALL_WITH_THE_FITTED_WINDOW: RoomWallSide = 'west'

const WINDOWS: Record<RoomKind, WindowRule> = {
  other: PLAIN_WINDOW,
  living_room: PLAIN_WINDOW,
  kitchen: { sill: 1.2, maxWidth: 1.2, maxHeight: 1, center: MIDDLE_OF_THE_WALL },
  bathroom: { sill: 1.35, maxWidth: 0.6, maxHeight: 0.7, center: (depth) => depth * 0.4 },
  bedroom: { sill: 0.9, maxWidth: 1.2, maxHeight: 1.3, center: (depth, width) => Math.max(depth / 2, depth - 0.75 - width / 2) },
}

const DOOR_WIDTHS: Record<RoomKind, number> = { other: 0.9, living_room: 0.9, kitchen: 0.9, bedroom: 0.9, bathroom: 0.76 }

export function roomOpenings(room: Room): RoomOpening[] {
  return room.layout?.openings ?? typicalOpenings(room)
}

export function typicalOpenings(room: Room): RoomOpening[] {
  const { room: standard, turn } = inStandardPosition(room)
  return [roomDoor(standard), ...windowWalls(standard).map((side) => windowOn(standard, side))].filter(canBeBuilt).map((opening) => ({
    ...opening,
    side: turnSide(opening.side, turn),
    center: turn.mirrored ? wallLength(standard, opening.side) - opening.center : opening.center,
  }))
}

function canBeBuilt(opening: RoomOpening): boolean {
  return opening.width > 0 && opening.height > 0 && opening.bottom >= 0
}

function windowWalls(standard: Room): RoomWallSide[] {
  const { setting } = standard
  return setting === null ? [WALL_WITH_THE_FITTED_WINDOW] : WINDOW_WALLS_WHEN_STANDARD.filter((side) => setting.outsideWalls.includes(side))
}

export function wallLength(room: Room, side: RoomWallSide): number {
  return OUTWARD[side][0] === 0 ? room.width_m : room.depth_m
}

function roomDoor(room: Room): RoomOpening {
  const width = Math.min(DOOR_WIDTHS[room.kind], room.width_m - 0.4)
  const byTheCorner = room.width_m - CORNER_TO_DOOR_M - width / 2
  const center = room.kind === 'other' ? Math.min(room.width_m * 0.72, byTheCorner) : byTheCorner
  return { side: DOOR_WALL_WHEN_STANDARD, kind: 'door', center, bottom: 0, width, height: Math.min(2.05, room.height_m - 0.2) }
}

function windowRule(room: Room): WindowRule {
  if (room.setting?.belowGround !== true) {
    return WINDOWS[room.kind]
  }
  const sill = room.height_m - HEAD_ROOM_ABOVE_WINDOW_M - BASEMENT_WINDOW_HEIGHT_M
  return { sill, maxWidth: BASEMENT_WINDOW_WIDTH_M, maxHeight: BASEMENT_WINDOW_HEIGHT_M, center: MIDDLE_OF_THE_WALL }
}

function windowOn(room: Room, side: RoomWallSide): RoomOpening {
  const rule = windowRule(room)
  const length = wallLength(room, side)
  const width = Math.min(rule.maxWidth, length - 0.8)
  const height = Math.min(rule.maxHeight, room.height_m - rule.sill - HEAD_ROOM_ABOVE_WINDOW_M)
  const center = side === WALL_WITH_THE_FITTED_WINDOW ? rule.center(length, width) : length / 2
  return { side, kind: 'window', center, bottom: rule.sill, width, height }
}

export function newOpening(room: Room, kind: RoomOpening['kind'], side: RoomWallSide): RoomOpening | null {
  const length = wallLength(room, side)
  const opening: RoomOpening =
    kind === 'door'
      ? { side, kind, center: length / 2, bottom: 0, width: Math.min(DOOR_WIDTHS[room.kind], length - 0.4), height: Math.min(2.05, room.height_m - 0.2) }
      : windowOn(room, side)
  return canBeBuilt(opening) ? opening : null
}
