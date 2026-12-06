import type { Point2 } from './footprint.ts'
import type { Room, RoomKind, Vec3 } from './schemas.ts'

export type RoomWallSide = 'north' | 'east' | 'south' | 'west'

export type RoomWall = {
  side: RoomWallSide
  center: Vec3
  outward: Point2
  length: number
  height: number
}

export type RoomOpening = { side: RoomWallSide; kind: 'door' | 'window'; center: number; bottom: number; width: number; height: number }

const OUTWARD: Record<RoomWallSide, Point2> = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] }

export function roomWalls(room: Room): RoomWall[] {
  const halfWidth = room.width_m / 2
  const halfDepth = room.depth_m / 2
  const sides: RoomWallSide[] = ['north', 'east', 'south', 'west']
  return sides.map((side) => {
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
    return wall.outward[0] * toCamera[0] + wall.outward[1] * toCamera[1] > 0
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
  const along: Point2 = [-outward[1], outward[0]]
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

type WindowRule = { sill: number; maxWidth: number; maxHeight: number; center: (depth: number, width: number) => number }

const MIDDLE_OF_THE_WALL = (depth: number) => depth / 2
const PLAIN_WINDOW: WindowRule = { sill: 0.9, maxWidth: 1.4, maxHeight: 1.3, center: MIDDLE_OF_THE_WALL }
const HEAD_ROOM_ABOVE_WINDOW_M = 0.3
const CORNER_TO_DOOR_M = 0.15

const WINDOWS: Record<RoomKind, WindowRule> = {
  other: PLAIN_WINDOW,
  living_room: PLAIN_WINDOW,
  kitchen: { sill: 1.2, maxWidth: 1.2, maxHeight: 1, center: MIDDLE_OF_THE_WALL },
  bathroom: { sill: 1.35, maxWidth: 0.6, maxHeight: 0.7, center: (depth) => depth * 0.4 },
  bedroom: { sill: 0.9, maxWidth: 1.2, maxHeight: 1.3, center: (depth, width) => Math.max(depth / 2, depth - 0.75 - width / 2) },
}

const DOOR_WIDTHS: Record<RoomKind, number> = { other: 0.9, living_room: 0.9, kitchen: 0.9, bedroom: 0.9, bathroom: 0.76 }

export function roomOpenings(room: Room): RoomOpening[] {
  return [roomDoor(room), roomWindow(room)]
}

function roomDoor(room: Room): RoomOpening {
  const width = Math.min(DOOR_WIDTHS[room.kind], room.width_m - 0.4)
  const center = room.kind === 'other' ? room.width_m * 0.72 : room.width_m - CORNER_TO_DOOR_M - width / 2
  return { side: 'north', kind: 'door', center, bottom: 0, width, height: Math.min(2.05, room.height_m - 0.2) }
}

function roomWindow(room: Room): RoomOpening {
  const rule = WINDOWS[room.kind]
  const width = Math.min(rule.maxWidth, room.depth_m - 0.8)
  const height = Math.min(rule.maxHeight, room.height_m - rule.sill - HEAD_ROOM_ABOVE_WINDOW_M)
  return { side: 'west', kind: 'window', center: rule.center(room.depth_m, width), bottom: rule.sill, width, height }
}
