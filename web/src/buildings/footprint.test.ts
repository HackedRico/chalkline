import { expect, test } from 'vitest'
import { isConvex, normalizedRing, offsetRing, orientedBoundingBox, ringCentroid, shoelaceArea, wallSegments } from './footprint.ts'
import { type Point2 } from './geometry.ts'

const contractExample: Point2[] = [
  [-6.1, -4.0],
  [6.1, -4.0],
  [6.1, 4.0],
  [-6.1, 4.0],
]

const lShape: Point2[] = [
  [0, 0],
  [0, 10],
  [6, 10],
  [6, 4],
  [12, 4],
  [12, 0],
]

test('a ring in either winding comes out with the same winding and no closing point', () => {
  const reversed = [...contractExample].reverse()
  const closed = [...contractExample, contractExample[0]]

  expect(normalizedRing(reversed)).toHaveLength(4)
  expect(shoelaceArea(normalizedRing(reversed))).toBeCloseTo(97.6)
  expect(normalizedRing(closed)).toHaveLength(4)
})

test('every wall normal points out of the footprint', () => {
  for (const ring of [contractExample, lShape].map(normalizedRing)) {
    for (const wall of wallSegments(ring)) {
      const middle: Point2 = [(wall.start[0] + wall.end[0]) / 2, (wall.start[1] + wall.end[1]) / 2]
      const step = (sign: number): Point2 => [middle[0] + wall.outward[0] * 0.1 * sign, middle[1] + wall.outward[1] * 0.1 * sign]
      expect(contains(ring, step(1))).toBe(false)
      expect(contains(ring, step(-1))).toBe(true)
    }
  }
})

test('the centroid of a rectangle is its middle', () => {
  const [x, z] = ringCentroid(normalizedRing(contractExample))

  expect(x).toBeCloseTo(0)
  expect(z).toBeCloseTo(0)
})

function contains(ring: Point2[], [x, z]: Point2): boolean {
  let inside = false
  ring.forEach(([x1, z1], index) => {
    const [x2, z2] = ring[(index + 1) % ring.length]
    if (z1 > z !== z2 > z && x < ((x2 - x1) * (z - z1)) / (z2 - z1) + x1) {
      inside = !inside
    }
  })
  return inside
}

test('the north wall of the contract example faces north', () => {
  const north = wallSegments(normalizedRing(contractExample)).find((wall) => wall.start[1] === -4 && wall.end[1] === -4)

  expect(north?.outward).toEqual([0, -1])
  expect(north?.length).toBeCloseTo(12.2)
})

test('the oriented box of a rotated rectangle follows its long side', () => {
  const angle = Math.PI / 6
  const rotate = ([x, z]: Point2): Point2 => [x * Math.cos(angle) - z * Math.sin(angle), x * Math.sin(angle) + z * Math.cos(angle)]
  const box = orientedBoundingBox(normalizedRing(contractExample.map(rotate)))

  expect(box.halfLength).toBeCloseTo(6.1)
  expect(box.halfWidth).toBeCloseTo(4)
  expect(Math.abs(box.majorAxis[0] * Math.cos(angle) + box.majorAxis[1] * Math.sin(angle))).toBeCloseTo(1)
})

test('a rectangle is convex and an L shape is not', () => {
  expect(isConvex(normalizedRing(contractExample))).toBe(true)
  expect(isConvex(normalizedRing(lShape))).toBe(false)
})

test('offsetting a rectangle grows each side by the offset', () => {
  const grown = offsetRing(normalizedRing(contractExample), 0.5)

  expect(shoelaceArea(grown)).toBeCloseTo(13.2 * 9)
})
