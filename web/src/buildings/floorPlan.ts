import type { Point2 } from './geometry.ts'
import type { PlanBox } from './planSheet.ts'
import { alongOf, OUTWARD } from './room.ts'
import { fromHouse, houseFrame, placeRoom, toHouse, type HouseFrame, type PlacedRoom, type RoomPlace } from './roomPlace.ts'
import type { Building, RoomWallSide } from './schemas.ts'

export type PlanLine = { from: Point2; to: Point2 }
export type HousePlan = { frame: HouseFrame; box: PlanBox; outline: Point2[]; street: PlanBox }
export type RoomOnPlan = { box: PlanBox; place: RoomPlace; windows: PlanLine[] }

const MARGIN_M = 1
const YARD_M = 1.4
const STREET_M = 2
const WINDOW_MARK_M = 0.9
const TOUCHING_M = 0.01


export function housePlan(building: Building): HousePlan {
  const frame = houseFrame(building)
  const { left, right, back, front } = frame.bounds
  const box = { x: left - MARGIN_M, y: back - MARGIN_M, width: right - left + MARGIN_M * 2, height: front - back + MARGIN_M + YARD_M + STREET_M }
  return { frame, box, outline: frame.outline, street: { x: box.x, y: front + YARD_M, width: box.width, height: STREET_M } }
}

export function roomOnPlan(building: Building, plan: HousePlan, room: PlacedRoom, level: number): RoomOnPlan {
  const place = placeRoom(building, room, { level, center: room.center })
  const [across, deep] = toHouse(plan.frame, place.center)
  const box = { x: across - room.width_m / 2, y: deep - room.depth_m / 2, width: room.width_m, height: room.depth_m }
  const windowWalls = place.outsideWalls.filter((side) => side !== place.doorWall)
  return { box, place, windows: windowWalls.map((side) => windowMark(box, side)) }
}

function windowMark(box: PlanBox, side: RoomWallSide): PlanLine {
  const [outX, outY] = OUTWARD[side]
  const [alongX, alongY] = alongOf(side)
  const middle: Point2 = [box.x + (box.width * (1 + outX)) / 2, box.y + (box.height * (1 + outY)) / 2]
  const wallLength = outX === 0 ? box.width : box.height
  const half = Math.min(WINDOW_MARK_M, wallLength * 0.6) / 2
  return { from: [middle[0] - alongX * half, middle[1] - alongY * half], to: [middle[0] + alongX * half, middle[1] + alongY * half] }
}

/** Return the spot on the floor under a point of the plan drawing. */
export function spotOnPlan(plan: HousePlan, point: Point2): Point2 {
  return fromHouse(plan.frame, point)
}

/** Return `center` moved `stepM` along `arrow`, a direction on the drawing with the street at the bottom. */
export function steppedFrom(plan: HousePlan, center: Point2, arrow: Point2, stepM: number): Point2 {
  const [across, deep] = toHouse(plan.frame, center)
  return fromHouse(plan.frame, [across + arrow[0] * stepM, deep + arrow[1] * stepM])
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
