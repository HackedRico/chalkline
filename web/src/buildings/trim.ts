import { type WallSegment } from './footprint.ts'
import { cross, normalize, type Point2 } from './geometry.ts'

export const DOOR_FACE_INSET_M = 0.075
export const CORNER_BOARD_M = 0.15
const CORNER_BOARD_OUTSET_M = 0.05
const MIN_BOARDED_TURN = 0.2

export type CornerBoard = { center: Point2; outerEdge: Point2 }

export function cornerFacing(before: WallSegment, after: WallSegment): Point2 {
  return normalize([before.outward[0] + after.outward[0], before.outward[1] + after.outward[1]])
}

export function cornerBoard(before: WallSegment, after: WallSegment): CornerBoard | null {
  if (cross(before.direction, after.direction) < MIN_BOARDED_TURN) {
    return null
  }
  const facing = cornerFacing(before, after)
  const center: Point2 = [
    after.start[0] + facing[0] * CORNER_BOARD_OUTSET_M,
    after.start[1] + facing[1] * CORNER_BOARD_OUTSET_M,
  ]
  const half = CORNER_BOARD_M / 2
  return {
    center,
    outerEdge: [
      center[0] + (after.outward[0] - after.direction[0]) * half,
      center[1] + (after.outward[1] - after.direction[1]) * half,
    ],
  }
}
