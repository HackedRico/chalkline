import { expect, test } from 'vitest'
import { SAMPLE_BUILDINGS } from './samples.ts'
import { distanceToRing, shoelaceArea } from './footprint.ts'
import { type Point2 } from './geometry.ts'
import { planHouse } from './house.ts'
import { PLACES, placeOnBuilding, placeOnPlan, type Place } from './places.ts'
import { roofHeightAt } from './roof.ts'
import type { Building, Placement, Vec3 } from './schemas.ts'

const [colonial, ranch, shop] = SAMPLE_BUILDINGS.map((sample) => sample.building)
const gableEndToStreet: Building = {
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
  height_m: 8.93,
}
const CORNER_BOARD_REACH_M = 0.11
const DIAGONAL = Math.SQRT1_2
const THIRTY_DEGREES = Math.PI / 6

function expectPlacement(actual: Placement, expected: Placement) {
  actual.position.forEach((value, axis) => expect(value).toBeCloseTo(expected.position[axis], 2))
  actual.normal.forEach((value, axis) => expect(value).toBeCloseTo(expected.normal[axis], 2))
}

function turned([x, z]: Point2, angle: number): Point2 {
  return [x * Math.cos(angle) - z * Math.sin(angle), x * Math.sin(angle) + z * Math.cos(angle)]
}

function turnedVec3([x, y, z]: Vec3, angle: number): Vec3 {
  const [turnedX, turnedZ] = turned([x, z], angle)
  return [turnedX, y, turnedZ]
}

function turnedBuilding(building: Building, angle: number): Building {
  const footprint = building.footprint.map(([x, z]): [number, number] => {
    const [turnedX, turnedZ] = turned([x, z], angle)
    return [turnedX, turnedZ]
  })
  return { ...building, footprint }
}

test.each<[Place, Placement]>([
  ['front_wall', { position: [0, 3.375, 4], normal: [0, 0, 1] }],
  ['back_wall', { position: [0, 3.375, -4], normal: [0, 0, -1] }],
  ['left_wall', { position: [-6.1, 3.375, 0], normal: [-1, 0, 0] }],
  ['right_wall', { position: [6.1, 3.375, 0], normal: [1, 0, 0] }],
])('on a house that faces south, the %s pin sits mid height on that wall', (place, expected) => {
  expectPlacement(placeOnBuilding(colonial, place), expected)
})

test.each<[Place, Point2, Point2]>([
  ['front_left_corner', [-6.1, 4], [-1, 1]],
  ['front_right_corner', [6.1, 4], [1, 1]],
  ['back_left_corner', [-6.1, -4], [-1, -1]],
  ['back_right_corner', [6.1, -4], [1, -1]],
])('the %s pin sits a meter up on the outer edge of that corner board', (place, corner, [outX, outZ]) => {
  expectPlacement(placeOnBuilding(colonial, place), {
    position: [corner[0] + outX * CORNER_BOARD_REACH_M, 1, corner[1] + outZ * CORNER_BOARD_REACH_M],
    normal: [outX * DIAGONAL, 0, outZ * DIAGONAL],
  })
})

test('the front door pin sits on the door slab, set back from the wall face', () => {
  expectPlacement(placeOnBuilding(colonial, 'front_door'), { position: [0, 1.4, 3.925], normal: [0, 0, 1] })
})

test('the roof pin lies on the slope that faces the street, between the eave and the ridge', () => {
  expectPlacement(placeOnBuilding(colonial, 'roof'), {
    position: [0, 6.764, 3.3375],
    normal: [0, 0.876, 0.482],
  })
})

test('the roof pin on a flat roof sits toward the street, clear of the equipment in the middle', () => {
  expectPlacement(placeOnBuilding(shop, 'roof'), { position: [0, 10.2, 3], normal: [0, 1, 0] })
})

test.each<[Place, Placement]>([
  ['left_wall', { position: [-9, 1.725, 0], normal: [-1, 0, 0] }],
  ['right_wall', { position: [9, 1.725, 0], normal: [1, 0, 0] }],
  ['back_wall', { position: [0, 1.725, -3.5], normal: [0, 0, -1] }],
  ['front_left_corner', { position: [-5.11, 1, 8.61], normal: [-DIAGONAL, 0, DIAGONAL] }],
  ['front_right_corner', { position: [9.11, 1, 3.61], normal: [DIAGONAL, 0, DIAGONAL] }],
  ['back_left_corner', { position: [-9.11, 1, -3.61], normal: [-DIAGONAL, 0, -DIAGONAL] }],
  ['back_right_corner', { position: [9.11, 1, -3.61], normal: [DIAGONAL, 0, -DIAGONAL] }],
  ['front_door', { position: [5, 1.4, 3.425], normal: [0, 0, 1] }],
])('on a footprint with a wing, the %s pin takes the longest wall or the furthest corner on that side', (place, expected) => {
  expectPlacement(placeOnBuilding(ranch, place), expected)
})

test('on a one storey house the front wall pin stands beside the door, clear of the windows', () => {
  const wallPin = placeOnBuilding(ranch, 'front_wall')
  const doorPin = placeOnBuilding(ranch, 'front_door')

  expect(wallPin.position[2]).toBeCloseTo(3.5)
  expect(Math.abs(wallPin.position[0] - doorPin.position[0])).toBeCloseTo(1.094, 2)
})

test('the roof pin on a footprint with a wing lies on the street side slope over the wing', () => {
  const { position, normal } = placeOnBuilding(ranch, 'roof')
  const [x, y, z] = position

  expect(y).toBeCloseTo(roofHeightAt(planHouse(ranch).roof.planes, [x, z]))
  expect(y).toBeGreaterThan(ranch.height_m)
  expect(x).toBeGreaterThan(-5)
  expect(x).toBeLessThan(1)
  expect(z).toBeGreaterThan(3.5)
  expect(z).toBeLessThan(8.5)
  expect(normal[1]).toBeGreaterThan(0.8)
  expect(normal[2]).toBeGreaterThan(0.4)
})

test('when the gable end faces the street, the roof pin lies on the larger of the two slopes', () => {
  const { roof } = planHouse(gableEndToStreet)
  const larger = roof.faces.reduce((best, face) =>
    Math.abs(shoelaceArea(face.polygon)) > Math.abs(shoelaceArea(best.polygon)) ? face : best,
  )
  const [x, y, z] = placeOnBuilding(gableEndToStreet, 'roof').position

  expect(y).toBeCloseTo(larger.plane.a * x + larger.plane.b * z + larger.plane.c)
  expect(y).toBeCloseTo(roofHeightAt(roof.planes, [x, z]))
  expect(y).toBeGreaterThan(gableEndToStreet.height_m)
})

test('on a footprint with twelve corners, the walls and corners are the ones furthest out on each side', () => {
  expectPlacement(placeOnBuilding(gableEndToStreet, 'left_wall'), {
    position: [-5.08, 4.64, -2.48],
    normal: [-0.96, 0, -0.28],
  })
  expectPlacement(placeOnBuilding(gableEndToStreet, 'right_wall'), {
    position: [4.51, 4.64, 0.38],
    normal: [0.96, 0, 0.28],
  })
  expectPlacement(placeOnBuilding(gableEndToStreet, 'back_left_corner'), {
    position: [-1.95, 1, -7.38],
    normal: [-0.48, 0, -0.88],
  })
  expectPlacement(placeOnBuilding(gableEndToStreet, 'front_right_corner'), {
    position: [1.1, 1, 7.94],
    normal: [0.48, 0, 0.88],
  })
})

test.each([
  ...SAMPLE_BUILDINGS.map((sample): [string, Building] => [sample.label, sample.building]),
  ['Twelve corners, gable end to the street', gableEndToStreet],
])(
  '%s: every wall, corner and door pin touches the outside of the footprint',
  (_, building) => {
    const ring = planHouse(building).ring
    const onTheWalls = PLACES.filter((place) => place !== 'roof')

    for (const place of onTheWalls) {
      const [x, , z] = placeOnBuilding(building, place).position
      expect(distanceToRing([x, z], ring), place).toBeLessThan(0.16)
    }
  },
)

test('left and right follow the front wall, as seen from the street', () => {
  const plan = planHouse(colonial)
  const eastWall = plan.walls.findIndex((wall) => wall.outward[0] === 1)
  const facingEast = { ...plan, frontWall: eastWall }

  expectPlacement(placeOnPlan(facingEast, 'front_wall'), { position: [6.1, 3.375, 0], normal: [1, 0, 0] })
  expectPlacement(placeOnPlan(facingEast, 'left_wall'), { position: [0, 3.375, 4], normal: [0, 0, 1] })
  expectPlacement(placeOnPlan(facingEast, 'right_wall'), { position: [0, 3.375, -4], normal: [0, 0, -1] })
  expectPlacement(placeOnPlan(facingEast, 'back_wall'), { position: [-6.1, 3.375, 0], normal: [-1, 0, 0] })
  expectPlacement(placeOnPlan(facingEast, 'front_left_corner'), {
    position: [6.1 + CORNER_BOARD_REACH_M, 1, 4 + CORNER_BOARD_REACH_M],
    normal: [DIAGONAL, 0, DIAGONAL],
  })
})

test.each(PLACES)('turning the lot turns the %s pin with the house', (place) => {
  const straight = placeOnBuilding(ranch, place)

  expectPlacement(placeOnBuilding(turnedBuilding(ranch, THIRTY_DEGREES), place), {
    position: turnedVec3(straight.position, THIRTY_DEGREES),
    normal: turnedVec3(straight.normal, THIRTY_DEGREES),
  })
})
