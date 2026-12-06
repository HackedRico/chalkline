import { expect, test } from 'vitest'
import { normalizedRing, wallSegments } from './footprint.ts'
import { type Point2 } from './geometry.ts'
import { frontWallIndex, planOpenings, windowCenters, WINDOW_WIDTH_M, type Opening } from './openings.ts'

const SOUTH: Point2 = [0, 1]

function facade(ring: Point2[], levels = 2) {
  const walls = wallSegments(normalizedRing(ring))
  const openings = planOpenings({ walls, levels, wallBase: 0.45, levelHeight: 2.9, frontDirection: SOUTH })
  return { walls, openings }
}

const house: Point2[] = [
  [-6.1, -4.0],
  [6.1, -4.0],
  [6.1, 4.0],
  [-6.1, 4.0],
]

test('the front door goes on the longest wall that faces the street', () => {
  const { walls, openings } = facade(house)
  const doors = openings.filter((opening) => opening.kind === 'door')

  expect(doors).toHaveLength(1)
  expect(walls[doors[0].wallIndex].outward).toEqual([0, 1])
  expect(doors[0].bottom).toBe(0.45)
})

test('a wall too narrow for a garage gets none and a wide one gets one beside the door', () => {
  expect(facade(house).openings.some((opening) => opening.kind === 'garage')).toBe(false)

  const wide = facade([
    [-8, -5],
    [8, -5],
    [8, 5],
    [-8, 5],
  ])
  const garage = wide.openings.find((opening) => opening.kind === 'garage')
  const door = wide.openings.find((opening) => opening.kind === 'door')

  expect(garage).toBeDefined()
  expect(door).toBeDefined()
  expect(garage && door && overlaps(garage, door)).toBe(false)
})

test('openings on the same wall and level never overlap and stay off the corners', () => {
  const { walls, openings } = facade([
    [-8, -5],
    [8, -5],
    [8, 5],
    [-8, 5],
  ])

  for (const opening of openings) {
    const wall = walls[opening.wallIndex]
    expect(opening.center - opening.width / 2).toBeGreaterThanOrEqual(0.5)
    expect(opening.center + opening.width / 2).toBeLessThanOrEqual(wall.length - 0.5)
    const neighbours = openings.filter((other) => other !== opening && other.wallIndex === opening.wallIndex)
    expect(neighbours.some((other) => overlaps(opening, other))).toBe(false)
  }
})

test('every level gets windows and upper windows sit above the ground floor openings', () => {
  const { openings } = facade(house, 2)
  const front = openings.filter((opening) => opening.kind === 'door')[0].wallIndex
  const upper = openings.filter((opening) => opening.wallIndex === front && opening.bottom > 3)
  const groundCenters = openings
    .filter((opening) => opening.wallIndex === front && opening.bottom < 3)
    .map((opening) => opening.center)

  expect(upper.length).toBe(groundCenters.length)
  expect(upper.map((opening) => opening.center).sort()).toEqual(groundCenters.sort())
})

test('a short wall gets no window', () => {
  expect(windowCenters([0.75, 1.2])).toEqual([])
  expect(windowCenters([0, WINDOW_WIDTH_M + 0.3])).toHaveLength(1)
})

test('without a south facing wall the door goes on the wall closest to south', () => {
  const rotated = normalizedRing([
    [0, -6],
    [6, 0],
    [0, 6],
    [-6, 0],
  ])
  const walls = wallSegments(rotated)
  const front = walls[frontWallIndex(walls, SOUTH)]

  expect(front.outward[1]).toBeGreaterThan(0.7)
})

function overlaps(a: Opening, b: Opening): boolean {
  const horizontal = Math.abs(a.center - b.center) < (a.width + b.width) / 2
  const vertical = a.bottom < b.bottom + b.height && b.bottom < a.bottom + a.height
  return horizontal && vertical
}
