import { expect, test } from 'vitest'
import { feetToMeters } from '../shared/units.ts'
import { housePlan, overlap, roomOnPlan, spotOnPlan, steppedFrom, windowsNote, type HousePlan } from './floorPlan.ts'
import type { Point2 } from './geometry.ts'
import { SAMPLE_BUILDINGS } from './samples.ts'
import { placeRoom } from './roomPlace.ts'
import type { Building } from './schemas.ts'

const colonial = SAMPLE_BUILDINGS[0].building
const facingWest: Building = { ...colonial, street_direction: [-1, 0] }
const FOOT_M = feetToMeters(1)
const kitchen = { width_m: 12 * FOOT_M, depth_m: 12 * FOOT_M }

test('the plan holds the whole house and puts the street below its front wall', () => {
  for (const building of SAMPLE_BUILDINGS.map((sample) => sample.building)) {
    const { box, outline, street } = housePlan(building)
    const frontWall = Math.max(...outline.map(([, deep]) => deep))

    for (const [across, deep] of outline) {
      expect(across).toBeGreaterThan(box.x)
      expect(across).toBeLessThan(box.x + box.width)
      expect(deep).toBeGreaterThan(box.y)
    }
    expect(street.y).toBeGreaterThan(frontWall)
    expect(street.y + street.height).toBeCloseTo(box.y + box.height)
  }
})

test('a room in the back left corner is drawn in the top left of the house', () => {
  const plan = housePlan(colonial)

  const { box, place } = roomOnPlan(colonial, plan, { ...kitchen, center: [-20, -20] }, 0)

  expect(box.x).toBeCloseTo(-6.1)
  expect(box.y).toBeCloseTo(-4)
  expect(box.width).toBeCloseTo(kitchen.width_m)
  expect(place.description).toBe('First floor, back left corner of the house')
})

test('each outside wall of the room gets a window mark lying on that wall, and the door wall gets none', () => {
  const plan = housePlan(colonial)

  const corner = roomOnPlan(colonial, plan, { ...kitchen, center: [-20, -20] }, 0)
  const middle = roomOnPlan(colonial, plan, { width_m: 2, depth_m: 2, center: [0, 0] }, 0)

  const onTheLeftWall = corner.windows.filter((mark) => mark.from[0] === mark.to[0])
  const onTheBackWall = corner.windows.filter((mark) => mark.from[1] === mark.to[1])
  expect(corner.windows).toHaveLength(2)
  expect(onTheLeftWall[0].from[0]).toBeCloseTo(-6.1)
  expect(onTheBackWall[0].from[1]).toBeCloseTo(-4)
  expect(corner.place.outsideWalls).not.toContain(corner.place.doorWall)
  expect(middle.windows).toEqual([])
})

test('the bottom of the plan is the street side of the house, whichever way the house faces', () => {
  const bottomMiddle = ({ box }: HousePlan): Point2 => [box.x + box.width / 2, box.y + box.height]
  const west = housePlan(facingWest)
  const south = housePlan(colonial)

  expect(spotOnPlan(west, bottomMiddle(west))[0]).toBeLessThan(-6.1)
  expect(spotOnPlan(south, bottomMiddle(south))[1]).toBeGreaterThan(4)
})

test('an arrow moves the room the way it points on the plan', () => {
  const plan = housePlan(colonial)

  expect(steppedFrom(plan, [0, 0], [1, 0], FOOT_M)).toEqual([FOOT_M, 0])
  expect(steppedFrom(plan, [0, 0], [0, -1], 5 * FOOT_M)).toEqual([0, -5 * FOOT_M])
})

test('on a house that faces west, the down arrow still moves the room toward the street', () => {
  const [x, z] = steppedFrom(housePlan(facingWest), [0, 0], [0, 1], FOOT_M)

  expect(x).toBeCloseTo(-FOOT_M)
  expect(z).toBeCloseTo(0)
})

test('rooms that share a wall do not overlap, and rooms that share floor do', () => {
  const room = { x: 0, y: 0, width: 3, height: 3 }

  expect(overlap(room, { x: 3, y: 0, width: 2, height: 3 })).toBe(false)
  expect(overlap(room, { x: 0, y: 3, width: 3, height: 2 })).toBe(false)
  expect(overlap(room, { x: 2, y: 2, width: 3, height: 3 })).toBe(true)
  expect(overlap(room, { x: 1, y: 1, width: 1, height: 1 })).toBe(true)
})

test('the note under the plan says how many windows the sketch gets from the outside walls', () => {
  const inTheMiddle = placeRoom(colonial, { width_m: 2, depth_m: 2 }, { level: 0, center: [0, 0] })
  const atTheFront = placeRoom(colonial, kitchen, { level: 0, center: [0, 20] })
  const inTheCorner = placeRoom(colonial, kitchen, { level: 0, center: [-20, -20] })
  const inTheBasementCorner = placeRoom(colonial, kitchen, { level: -1, center: [-20, -20] })

  expect(windowsNote(inTheMiddle)).toBe('No outside wall here, so the sketch has no window.')
  expect(windowsNote(atTheFront)).toBe('One outside wall, so the sketch gets a window there.')
  expect(windowsNote(inTheCorner)).toBe('2 outside walls, so the sketch gets a window on each.')
  expect(windowsNote(inTheBasementCorner)).toBe('2 outside walls, so the sketch gets a small basement window on each.')
})
