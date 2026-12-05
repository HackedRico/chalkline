import type { Point2 } from './footprint.ts'
import type { Room, Vec3 } from './schemas.ts'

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

export function roomOpenings(room: Room): RoomOpening[] {
  const doorWidth = Math.min(0.9, room.width_m - 0.4)
  const windowWidth = Math.min(1.4, room.depth_m - 0.8)
  const windowHeight = Math.min(1.3, room.height_m - 1.2)
  return [
    { side: 'north', kind: 'door', center: room.width_m * 0.72, bottom: 0, width: doorWidth, height: Math.min(2.05, room.height_m - 0.2) },
    { side: 'west', kind: 'window', center: room.depth_m / 2, bottom: 0.9, width: windowWidth, height: windowHeight },
  ]
}
