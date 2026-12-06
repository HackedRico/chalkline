import type { Point2 } from './footprint.ts'
import { fromHouse, houseFrame, placeRoom, toHouse, type HouseFrame, type PlacedRoom, type RoomPlace } from './roomPlace.ts'
import type { Building, RoomWallSide } from './schemas.ts'

export type PlanBox = { x: number; y: number; width: number; height: number }
export type PlanLine = { from: Point2; to: Point2 }
export type PlanSheet = { frame: HouseFrame; box: PlanBox; outline: Point2[]; street: PlanBox }
export type RoomOnPlan = { box: PlanBox; place: RoomPlace; windows: PlanLine[] }

export const STEP_M = 0.3048
const MARGIN_M = 1
const YARD_M = 1.4
const STREET_M = 2
const WINDOW_MARK_M = 0.9
const TOUCHING_M = 0.01

const ARROWS: Record<string, Point2> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
const OUTWARD: Record<RoomWallSide, Point2> = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] }

export function planSheet(building: Building): PlanSheet {
  const frame = houseFrame(building)
  const { left, right, back, front } = frame.bounds
  const box = { x: left - MARGIN_M, y: back - MARGIN_M, width: right - left + MARGIN_M * 2, height: front - back + MARGIN_M + YARD_M + STREET_M }
  return { frame, box, outline: frame.outline, street: { x: box.x, y: front + YARD_M, width: box.width, height: STREET_M } }
}

export function roomOnPlan(building: Building, sheet: PlanSheet, room: PlacedRoom, level: number): RoomOnPlan {
  const place = placeRoom(building, room, { level, center: room.center })
  const [across, deep] = toHouse(sheet.frame, place.center)
  const box = { x: across - room.width_m / 2, y: deep - room.depth_m / 2, width: room.width_m, height: room.depth_m }
  const windowWalls = place.outsideWalls.filter((side) => side !== place.doorWall)
  return { box, place, windows: windowWalls.map((side) => windowMark(box, side)) }
}

function windowMark(box: PlanBox, side: RoomWallSide): PlanLine {
  const [outX, outY] = OUTWARD[side]
  const middle: Point2 = [box.x + (box.width * (1 + outX)) / 2, box.y + (box.height * (1 + outY)) / 2]
  const wallLength = outX === 0 ? box.width : box.height
  const half = Math.min(WINDOW_MARK_M, wallLength * 0.6) / 2
  return { from: [middle[0] + outY * half, middle[1] - outX * half], to: [middle[0] - outY * half, middle[1] + outX * half] }
}

export function spotOnSheet(sheet: PlanSheet, shareAcross: number, shareDown: number): Point2 {
  return fromHouse(sheet.frame, [sheet.box.x + sheet.box.width * shareAcross, sheet.box.y + sheet.box.height * shareDown])
}

export function shareOfSheet(sheet: PlanSheet, [x, y]: Point2): Point2 {
  return [(x - sheet.box.x) / sheet.box.width, (y - sheet.box.y) / sheet.box.height]
}

export function isArrowKey(key: string): boolean {
  return key in ARROWS
}

export function steppedFrom(sheet: PlanSheet, center: Point2, key: string, steps: number): Point2 {
  const [across, deep] = toHouse(sheet.frame, center)
  const [stepAcross, stepDeep] = ARROWS[key] ?? [0, 0]
  return fromHouse(sheet.frame, [across + stepAcross * STEP_M * steps, deep + stepDeep * STEP_M * steps])
}

export function overlap(first: PlanBox, second: PlanBox): boolean {
  const apart = (from: number, length: number, otherFrom: number, otherLength: number) => from + length <= otherFrom + TOUCHING_M || otherFrom + otherLength <= from + TOUCHING_M
  return !apart(first.x, first.width, second.x, second.width) && !apart(first.y, first.height, second.y, second.height)
}

export function windowsNote(place: RoomPlace): string {
  const count = place.outsideWalls.filter((side) => side !== place.doorWall).length
  const window = place.level < 0 ? 'small basement window' : 'window'
  if (count === 0) {
    return 'No outside wall here, so the sketch has no window.'
  }
  return count === 1 ? `One outside wall, so the sketch gets a ${window} there.` : `${count} outside walls, so the sketch gets a ${window} on each.`
}
