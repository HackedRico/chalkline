import { expect, test } from 'vitest'
import { frontHeading, planHouse, sitePatches } from './house.ts'
import type { Building } from './schemas.ts'

const building: Building = {
  id: 'b_7f3a9c',
  address: '7400 BALTIMORE AVE, COLLEGE PARK, MD, 20740',
  lat: 38.9809,
  lon: -76.938,
  footprint: [
    [-6.1, -4.0],
    [6.1, -4.0],
    [6.1, 4.0],
    [-6.1, 4.0],
  ],
  levels: 2,
  height_m: 6.4,
  roof_shape: 'gable',
  year_built: 1962,
  living_area_sqft: 1840,
  sources: [],
}

test('the contract example becomes a two storey house facing the street with a roof above the eave', () => {
  const plan = planHouse(building)

  expect(plan.walls[plan.frontWall].outward).toEqual([0, 1])
  expect(plan.roof.peakHeight).toBeGreaterThan(6.4)
  expect(plan.bounds.size[1]).toBeCloseTo(plan.roof.peakHeight)
  expect(plan.openings.filter((opening) => opening.kind === 'door')).toHaveLength(1)
  expect(new Set(plan.openings.map((opening) => opening.bottom > 3)).size).toBe(2)
})

test('without a known street the house faces south', () => {
  expect(frontHeading(planHouse({ ...building, street_direction: null }))).toEqual([0, 1])
  expect(frontHeading(planHouse(building))).toEqual([0, 1])
})

test('the front wall, the door and the walk follow the street direction', () => {
  const plan = planHouse({ ...building, street_direction: [-0.97, 0.24] })
  const doors = plan.openings.filter((opening) => opening.kind === 'door')
  const walk = sitePatches(plan, 200).at(-1)

  expect(frontHeading(plan)[0]).toBe(-1)
  expect(doors.map((door) => door.wallIndex)).toEqual([plan.frontWall])
  expect(walk?.polygon.every(([x]) => x < -6.1)).toBe(true)
})

test('a footprint in either winding builds the same house', () => {
  const lShape: Building['footprint'] = [
    [-9, -3.5],
    [9, -3.5],
    [9, 3.5],
    [1, 3.5],
    [1, 8.5],
    [-5, 8.5],
    [-5, 3.5],
    [-9, 3.5],
  ]
  for (const footprint of [building.footprint, lShape]) {
    const forward = planHouse({ ...building, footprint })
    const reversed = planHouse({ ...building, footprint: [...footprint].reverse() })

    expect(reversed.bounds).toEqual(forward.bounds)
    expect(reversed.walls[reversed.frontWall].outward).toEqual(forward.walls[forward.frontWall].outward)
    expect(reversed.openings).toHaveLength(forward.openings.length)
    expect(reversed.roof.peakHeight).toBeCloseTo(forward.roof.peakHeight)
  }
})

test('a flat roof building gets a parapet above its eave', () => {
  const plan = planHouse({ ...building, roof_shape: 'flat', levels: 3, height_m: 10 })

  expect(plan.wallTops.every((top) => top.every((point) => point.y > 10))).toBe(true)
  expect(plan.bounds.size[1]).toBeGreaterThan(10)
})

test('the yard reaches past the front wall to the sidewalk', () => {
  const plan = planHouse(building)

  expect(plan.frontSetback).toBeGreaterThan(5)
})
