import { expect, test } from 'vitest'
import { normalizedRing } from './footprint.ts'
import { type Point2 } from './geometry.ts'
import { planRoof, profileAlong, roofHeightAt, ROOF_PITCH } from './roof.ts'

const rectangle: Point2[] = normalizedRing([
  [-6.1, -4.0],
  [6.1, -4.0],
  [6.1, 4.0],
  [-6.1, 4.0],
])

const lShape: Point2[] = normalizedRing([
  [0, 0],
  [0, 10],
  [6, 10],
  [6, 4],
  [12, 4],
  [12, 0],
])

test('a gable roof has one ridge along the long axis at the middle', () => {
  const roof = planRoof({ ring: rectangle, shape: 'gable', eaveHeight: 6.4 })

  expect(roof.faces).toHaveLength(2)
  expect(roof.ridges).toHaveLength(1)
  const [[x1, y1, z1], [x2, y2, z2]] = roof.ridges[0]
  expect(z1).toBeCloseTo(0)
  expect(z2).toBeCloseTo(0)
  expect(Math.abs(x2 - x1)).toBeGreaterThan(12.2)
  expect(y1).toBeCloseTo(6.4 + 4 * ROOF_PITCH)
  expect(y2).toBeCloseTo(y1)
})

test('a gable end wall rises to the ridge and a long wall stays at the eave', () => {
  const roof = planRoof({ ring: rectangle, shape: 'gable', eaveHeight: 6.4 })

  const endWall = profileAlong(roof.planes, [6.1, -4], [6.1, 4])
  const longWall = profileAlong(roof.planes, [-6.1, -4], [6.1, -4])

  expect(endWall.map((point) => point.y)).toEqual([
    expect.closeTo(6.4),
    expect.closeTo(6.4 + 4 * ROOF_PITCH),
    expect.closeTo(6.4),
  ])
  expect(longWall.map((point) => point.y)).toEqual([expect.closeTo(6.4), expect.closeTo(6.4)])
})

test('a hip roof keeps every wall at the eave and peaks inside the footprint', () => {
  const roof = planRoof({ ring: rectangle, shape: 'hip', eaveHeight: 3 })

  expect(roof.faces).toHaveLength(4)
  for (const [index, start] of rectangle.entries()) {
    const end = rectangle[(index + 1) % rectangle.length]
    expect(profileAlong(roof.planes, start, end).every((point) => Math.abs(point.y - 3) < 1e-6)).toBe(true)
  }
  expect(roof.peakHeight).toBeCloseTo(3 + 4 * ROOF_PITCH)
  expect(roof.ridges).toHaveLength(5)
})

test('a roof overhangs the walls and dips below the eave at its edge', () => {
  const roof = planRoof({ ring: rectangle, shape: 'hip', eaveHeight: 3 })

  expect(Math.max(...roof.outline.map(([x]) => x))).toBeGreaterThan(6.1)
  expect(roofHeightAt(roof.planes, [0, -4.4])).toBeLessThan(3)
})

test('a flat roof is one level face over the footprint without overhang', () => {
  const roof = planRoof({ ring: rectangle, shape: 'flat', eaveHeight: 9 })

  expect(roof.faces).toHaveLength(1)
  expect(roof.outline).toEqual(rectangle)
  expect(roof.peakHeight).toBeCloseTo(9)
  expect(roof.ridges).toHaveLength(0)
})

test('an irregular footprint still gets a closed roof that covers it', () => {
  for (const shape of ['gable', 'hip'] as const) {
    const roof = planRoof({ ring: lShape, shape, eaveHeight: 3 })
    const coveredArea = roof.faces.reduce((sum, face) => sum + polygonArea(face.polygon), 0)

    expect(roof.faces.length).toBeGreaterThanOrEqual(2)
    expect(coveredArea).toBeCloseTo(polygonArea(roof.outline), 3)
    expect(roof.peakHeight).toBeGreaterThan(3)
    expect(roof.peakHeight).toBeLessThan(3 + 4.3)
  }
})

test('a very wide building gets a gentler pitch so the roof stays a plausible height', () => {
  const warehouse: Point2[] = normalizedRing([
    [-40, -30],
    [40, -30],
    [40, 30],
    [-40, 30],
  ])

  const roof = planRoof({ ring: warehouse, shape: 'gable', eaveHeight: 8 })

  expect(roof.peakHeight - 8).toBeLessThanOrEqual(4.2 + 1e-6)
})

function polygonArea(polygon: Point2[]): number {
  let twice = 0
  polygon.forEach(([x, z], index) => {
    const [nx, nz] = polygon[(index + 1) % polygon.length]
    twice += x * nz - nx * z
  })
  return Math.abs(twice / 2)
}
