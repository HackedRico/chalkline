import { expect, test } from 'vitest'
import { SAMPLE_BUILDINGS } from './fixtures.ts'
import { isArrowKey, overlap, planSheet, roomOnPlan, shareOfSheet, spotOnSheet, steppedFrom, windowsNote, STEP_M } from './floorPlan.ts'
import { placeRoom } from './roomPlace.ts'
import type { Building } from './schemas.ts'

const colonial = SAMPLE_BUILDINGS[0].building
const facingWest: Building = { ...colonial, street_direction: [-1, 0] }
const kitchen = { width_m: 12 * STEP_M, depth_m: 12 * STEP_M }

test('the sheet holds the whole house and puts the street below its front wall', () => {
  for (const building of SAMPLE_BUILDINGS.map((sample) => sample.building)) {
    const { box, outline, street } = planSheet(building)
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
  const sheet = planSheet(colonial)

  const { box, place } = roomOnPlan(colonial, sheet, { ...kitchen, center: [-20, -20] }, 0)

  expect(box.x).toBeCloseTo(-6.1)
  expect(box.y).toBeCloseTo(-4)
  expect(box.width).toBeCloseTo(kitchen.width_m)
  expect(place.description).toBe('First floor, back left corner of the house')
})

test('each outside wall of the room gets a window mark lying on that wall, and the door wall gets none', () => {
  const sheet = planSheet(colonial)

  const corner = roomOnPlan(colonial, sheet, { ...kitchen, center: [-20, -20] }, 0)
  const middle = roomOnPlan(colonial, sheet, { width_m: 2, depth_m: 2, center: [0, 0] }, 0)

  const onTheLeftWall = corner.windows.filter((mark) => mark.from[0] === mark.to[0])
  const onTheBackWall = corner.windows.filter((mark) => mark.from[1] === mark.to[1])
  expect(corner.windows).toHaveLength(2)
  expect(onTheLeftWall[0].from[0]).toBeCloseTo(-6.1)
  expect(onTheBackWall[0].from[1]).toBeCloseTo(-4)
  expect(corner.place.outsideWalls).not.toContain(corner.place.doorWall)
  expect(middle.windows).toEqual([])
})

test('a spot on the sheet and its share of the sheet say the same place', () => {
  const sheet = planSheet(colonial)

  expect(spotOnSheet(sheet, ...shareOfSheet(sheet, [2.5, -1]))).toEqual([2.5, -1])
})

test('the bottom of the sheet is the street side of the house, whichever way the house faces', () => {
  const [streetSideX] = spotOnSheet(planSheet(facingWest), 0.5, 1)
  const [, streetSideZ] = spotOnSheet(planSheet(colonial), 0.5, 1)

  expect(streetSideX).toBeLessThan(-6.1)
  expect(streetSideZ).toBeGreaterThan(4)
})

test('an arrow key moves the room one foot the way the arrow points on the plan', () => {
  const sheet = planSheet(colonial)

  expect(steppedFrom(sheet, [0, 0], 'ArrowRight', 1)).toEqual([STEP_M, 0])
  expect(steppedFrom(sheet, [0, 0], 'ArrowLeft', 1)).toEqual([-STEP_M, 0])
  expect(steppedFrom(sheet, [0, 0], 'ArrowDown', 1)).toEqual([0, STEP_M])
  expect(steppedFrom(sheet, [0, 0], 'ArrowUp', 5)).toEqual([0, -5 * STEP_M])
})

test('on a house that faces west, the down arrow still moves the room toward the street', () => {
  const [x, z] = steppedFrom(planSheet(facingWest), [0, 0], 'ArrowDown', 1)

  expect(x).toBeCloseTo(-STEP_M)
  expect(z).toBeCloseTo(0)
})

test('only the four arrows are arrow keys, and any other key leaves the room where it is', () => {
  expect(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].every(isArrowKey)).toBe(true)
  expect(isArrowKey('Enter')).toBe(false)
  expect(steppedFrom(planSheet(colonial), [1, 2], 'Enter', 1)).toEqual([1, 2])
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
