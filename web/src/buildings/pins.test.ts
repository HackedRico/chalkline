import { expect, test } from 'vitest'
import { placementFromHit, spreadBadges } from './pins.ts'

test('a placement keeps a normal that faces the viewer', () => {
  const placement = placementFromHit({ point: [1, 2, 3], normal: [0, 0, -2], rayDirection: [0, 0, -1] })

  expect(placement.normal).toEqual([0, 0, 1])
})

test('a placement rounds to the millimeter', () => {
  const placement = placementFromHit({ point: [1.23456, 0.0004, -6.10049], normal: [0, 1, 0], rayDirection: [0, -1, 0] })

  expect(placement.position).toEqual([1.235, 0, -6.1])
  expect(placement.normal).toEqual([0, 1, 0])
})

test('two badges that crowd each other move apart along the line between them', () => {
  const [left, right, far] = spreadBadges([
    [100, 100],
    [110, 100],
    [400, 300],
  ])

  expect(left).toEqual([91, 100])
  expect(right).toEqual([119, 100])
  expect(far).toEqual([400, 300])
})

test('two badges on the same spot still separate', () => {
  const [first, second] = spreadBadges([
    [50, 50],
    [50, 50],
  ])

  expect(Math.hypot(second[0] - first[0], second[1] - first[1])).toBeCloseTo(18)
})
