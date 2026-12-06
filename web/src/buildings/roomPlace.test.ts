import { expect, test } from 'vitest'
import { isInsideRing } from './footprint.ts'
import { type Point2 } from './geometry.ts'
import { frontHeading, planHouse } from './house.ts'
import { floorName, floorsOf, houseFrame, houseSize, placeRoom, roomInHouse, startingSpot, type RoomRecord } from './roomPlace.ts'
import type { Building } from './schemas.ts'

const FOOT_M = 0.3048

const colonial: Building = {
  id: 'b_colonial',
  address: '7400 BALTIMORE AVE, COLLEGE PARK, MD, 20740',
  lat: 38.9809,
  lon: -76.938,
  footprint: [
    [-6.1, -4],
    [6.1, -4],
    [6.1, 4],
    [-6.1, 4],
  ],
  levels: 2,
  height_m: 6.4,
  roof_shape: 'gable',
  year_built: 1962,
  living_area_sqft: 1840,
  sources: [],
}

const facingWest: Building = { ...colonial, street_direction: [-1, 0] }

const ranchWithAWing: Building = {
  ...colonial,
  footprint: [
    [-9, -3.5],
    [9, -3.5],
    [9, 3.5],
    [1, 3.5],
    [1, 8.5],
    [-5, 8.5],
    [-5, 3.5],
    [-9, 3.5],
  ],
  levels: 1,
}

const dartmouthAve: Building = {
  ...colonial,
  footprint: [
    [-5.63, -0.63],
    [-3.88, -0.11],
    [-4.9, 3.34],
    [-3.9, 3.63],
    [-4.64, 6.11],
    [1.03, 7.8],
    [1.78, 5.28],
    [2.96, 5.63],
    [6.07, -4.87],
    [-1.88, -7.24],
    [-2.88, -3.84],
    [-4.54, -4.34],
  ],
  street_direction: [-0.9598, -0.2808],
}

const kitchen = { width_m: 12 * FOOT_M, depth_m: 12 * FOOT_M }

function cornersOf(building: Building, size: { width_m: number; depth_m: number }, center: Point2, shrinkBy = 0.01): Point2[] {
  const { right, front } = houseFrame(building)
  const halfWidth = size.width_m / 2 - shrinkBy
  const halfDepth = size.depth_m / 2 - shrinkBy
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([across, deep]) => [
    center[0] + right[0] * halfWidth * across + front[0] * halfDepth * deep,
    center[1] + right[1] * halfWidth * across + front[1] * halfDepth * deep,
  ])
}

test('a room asked for outside the house is pulled into the nearest corner', () => {
  const place = placeRoom(colonial, kitchen, { level: 0, center: [-20, -20] })

  expect(place.fits).toBe(true)
  expect(place.center[0]).toBeCloseTo(-6.1 + kitchen.width_m / 2)
  expect(place.center[1]).toBeCloseTo(-4 + kitchen.depth_m / 2)
  expect([...place.outsideWalls].sort()).toEqual(['north', 'west'])
  expect(place.description).toBe('First floor, back left corner of the house')
})

test('a room in the middle of the house stays where it is asked for and touches no outside wall', () => {
  const place = placeRoom(colonial, { width_m: 2, depth_m: 2 }, { level: 1, center: [0.4, -0.3] })

  expect(place.center).toEqual([0.4, -0.3])
  expect(place.outsideWalls).toEqual([])
  expect(place.description).toBe('Second floor, middle of the house')
})

test('a room within a hand of an outside wall sits flush against it', () => {
  const nearlyAtTheFront = 4 - kitchen.depth_m / 2 - 0.1

  const place = placeRoom(colonial, kitchen, { level: 0, center: [0, nearlyAtTheFront] })

  expect(place.center[1]).toBeCloseTo(4 - kitchen.depth_m / 2)
  expect(place.outsideWalls).toEqual(['south'])
  expect(place.description).toBe('First floor, front of the house')
})

test('one step of a foot away from an outside wall takes the room off it', () => {
  const aFootFromTheFront = 4 - kitchen.depth_m / 2 - FOOT_M

  const place = placeRoom(colonial, kitchen, { level: 0, center: [0, aFootFromTheFront] })

  expect(place.center[1]).toBeCloseTo(aFootFromTheFront)
  expect(place.outsideWalls).toEqual([])
})

test('front, left and right are told from the street, and the width runs along the front wall', () => {
  const wideAndShallow = { width_m: 4, depth_m: 2 }

  const place = placeRoom(facingWest, wideAndShallow, { level: 0, center: [-30, -30] })

  expect(place.center[0]).toBeCloseTo(-6.1 + wideAndShallow.depth_m / 2)
  expect(place.center[1]).toBeCloseTo(-4 + wideAndShallow.width_m / 2)
  expect(place.description).toBe('First floor, front left corner of the house')
  expect([...place.outsideWalls].sort()).toEqual(['south', 'west'])
})

test('the front of the plan is the wall the model gives the front door', () => {
  for (const building of [colonial, facingWest, ranchWithAWing, dartmouthAve]) {
    expect(houseFrame(building).front).toEqual(frontHeading(planHouse(building)))
  }
})

test('a room asked for in the notch beside a wing moves to the nearest place inside', () => {
  const size = { width_m: 3, depth_m: 3 }

  const place = placeRoom(ranchWithAWing, size, { level: 0, center: [6, 7] })

  expect(place.center[0]).toBeCloseTo(6)
  expect(place.center[1]).toBeCloseTo(2)
  expect(place.outsideWalls).toEqual(['south'])
  expect(place.description).toBe('First floor, front right of the house')
})

test('on a real, turned outline every placed room stays inside the walls', () => {
  const sizes = [kitchen, { width_m: 5 * FOOT_M, depth_m: 8 * FOOT_M }, { width_m: 16 * FOOT_M, depth_m: 14 * FOOT_M }]
  for (const size of sizes) {
    for (let x = -9; x <= 9; x += 1.5) {
      for (let z = -9; z <= 9; z += 1.5) {
        const place = placeRoom(dartmouthAve, size, { level: 0, center: [x, z] })
        const outside = cornersOf(dartmouthAve, size, place.center).filter((corner) => !isInsideRing(corner, dartmouthAve.footprint))

        expect(place.fits, `${size.width_m} wide at ${x}, ${z}`).toBe(true)
        expect(outside, `${size.width_m} wide at ${x}, ${z}`).toEqual([])
      }
    }
  }
})

test('placing a room where it was already placed leaves it there', () => {
  for (const wanted of [
    [-20, -20],
    [3, 9],
    [0.2, 0.1],
  ] as const) {
    const once = placeRoom(dartmouthAve, kitchen, { level: 0, center: wanted })
    const twice = placeRoom(dartmouthAve, kitchen, once)

    expect(twice.center[0]).toBeCloseTo(once.center[0], 4)
    expect(twice.center[1]).toBeCloseTo(once.center[1], 4)
    expect(twice.outsideWalls).toEqual(once.outsideWalls)
  }
})

test('a room wider than the house does not fit', () => {
  const place = placeRoom(colonial, { width_m: 14, depth_m: 3 }, { level: 0, center: [0, 0] })

  expect(place.fits).toBe(false)
})

test('the house is measured across its front and from front to back', () => {
  const size = houseSize(facingWest)

  expect(size.width_m).toBeCloseTo(8)
  expect(size.depth_m).toBeCloseTo(12.2)
})

test('the door goes on a wall that faces the inside of the house', () => {
  const backLeft = placeRoom(colonial, kitchen, { level: 0, center: [-20, -20] })
  const frontRight = placeRoom(colonial, kitchen, { level: 0, center: [20, 20] })
  const middle = placeRoom(colonial, { width_m: 2, depth_m: 2 }, { level: 0, center: [0, 0] })

  expect(backLeft.doorWall).toBe('east')
  expect(frontRight.doorWall).toBe('west')
  expect(middle.doorWall).toBe('north')
})

test('a room that fills the whole floor gets its door on the street side', () => {
  const place = placeRoom(colonial, { width_m: 12.2, depth_m: 8 }, { level: 0, center: [0, 0] })

  expect([...place.outsideWalls].sort()).toEqual(['east', 'north', 'south', 'west'])
  expect(place.doorWall).toBe('south')
})

test('floors are named the way a homeowner says them', () => {
  expect(floorsOf(colonial).map(floorName)).toEqual(['Basement', 'First floor', 'Second floor'])
  expect(floorName(7)).toBe('Floor 8')
  expect(placeRoom(colonial, kitchen, { level: -1, center: [20, -20] }).description).toBe('Basement, back right corner of the house')
})

test('a new room starts at the first wanted spot that no other room has taken', () => {
  const backLeft = startingSpot(colonial, kitchen, ['back_left', 'back_right'], [])
  const next = startingSpot(colonial, kitchen, ['back_left', 'back_right'], [{ ...kitchen, center: backLeft }])
  const whenFull = startingSpot(colonial, kitchen, ['back_left'], [{ ...kitchen, center: backLeft }])

  expect(placeRoom(colonial, kitchen, { level: 0, center: backLeft }).where).toBe('back_left')
  expect(placeRoom(colonial, kitchen, { level: 0, center: next }).where).toBe('back_right')
  expect(whenFull).toEqual(backLeft)
})

test('a room with a place in the house learns its outside walls, and one without keeps none', () => {
  const record: RoomRecord = { id: 'r_1', name: 'Kitchen', kind: 'kitchen', ...kitchen, height_m: 2.44, level: null, center: null, layout: null }

  const unplaced = roomInHouse(colonial, record)
  const inTheBasement = roomInHouse(colonial, { ...record, level: -1, center: [-20, 20] })

  expect(unplaced.setting).toBeNull()
  expect([...(inTheBasement.setting?.outsideWalls ?? [])].sort()).toEqual(['south', 'west'])
  expect(inTheBasement.setting?.doorWall).toBe('east')
  expect(inTheBasement.setting?.belowGround).toBe(true)
})
