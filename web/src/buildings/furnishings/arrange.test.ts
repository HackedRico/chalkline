import { expect, test } from 'vitest'
import type { Room, RoomLayout } from '../schemas.ts'
import { added, moved, nearestWall, removed } from './arrange.ts'
import { furnish } from './furnish.ts'

const DOOR = { side: 'north', kind: 'door', center: 2.5, bottom: 0, width: 0.76, height: 2.03 } as const
const BATHROOM: Room = { id: 'r_1', name: 'Bathroom', kind: 'bathroom', width_m: 3, depth_m: 2.4, height_m: 2.4, setting: null, layout: null }
const LAYOUT: RoomLayout = {
  openings: [DOOR],
  fixtures: [
    { name: 'tub', side: 'west', span: [0, 1.5] },
    { name: 'toilet', side: 'east', span: [0.2, 0.95] },
  ],
}

test('the nearest wall is measured clockwise from its start', () => {
  expect(nearestWall(BATHROOM, [-1, -1.1])).toEqual({ side: 'north', along: 0.5 })
  expect(nearestWall(BATHROOM, [1.4, 0.2])).toEqual({ side: 'east', along: expect.closeTo(1.4) })
  expect(nearestWall(BATHROOM, [-1.45, 1])).toEqual({ side: 'west', along: expect.closeTo(0.2) })
})

test('a fixture dragged along its wall keeps its length and lands where it was dropped', () => {
  const after = moved(BATHROOM, LAYOUT, { kind: 'fixture', index: 1 }, { side: 'east', along: 1.2 })

  expect(after?.fixtures[1]).toEqual({ name: 'toilet', side: 'east', span: [expect.closeTo(0.825), expect.closeTo(1.575)] })
  expect(after?.fixtures[0]).toEqual(LAYOUT.fixtures[0])
})

test('a fixture dragged onto another wall moves to it', () => {
  const after = moved(BATHROOM, LAYOUT, { kind: 'fixture', index: 1 }, { side: 'south', along: 1.5 })

  expect(after?.fixtures[1].side).toBe('south')
})

test('a fixture dropped on another slides to the nearest clear stretch', () => {
  const after = moved(BATHROOM, LAYOUT, { kind: 'fixture', index: 1 }, { side: 'west', along: 1 })

  expect(after?.fixtures[1].side).toBe('west')
  expect(after?.fixtures[1].span[0]).toBeGreaterThanOrEqual(1.5 - 1e-6)
})

test('a fixture keeps out of the door swing', () => {
  const after = moved(BATHROOM, LAYOUT, { kind: 'fixture', index: 1 }, { side: 'north', along: 2.5 })

  expect(after?.fixtures[1].span[1]).toBeLessThanOrEqual(2.5 - 0.38 - 0.08 + 1e-6)
})

test('a fixture with no room on the wall it is dropped on stays where it was', () => {
  const tooLong = { ...LAYOUT, fixtures: [{ name: 'tub', side: 'west', span: [0, 1.7] }] } satisfies RoomLayout

  expect(moved({ ...BATHROOM, depth_m: 1.6 }, tooLong, { kind: 'fixture', index: 0 }, { side: 'east', along: 0.8 })).toBeNull()
})

test('a sink can sit inside a counter but not inside a fridge', () => {
  const kitchen: Room = { ...BATHROOM, kind: 'kitchen', width_m: 4 }
  const layout: RoomLayout = {
    openings: [],
    fixtures: [
      { name: 'counter', side: 'north', span: [0, 3] },
      { name: 'fridge', side: 'west', span: [0, 0.8] },
      { name: 'sink', side: 'south', span: [1, 1.8] },
    ],
  }

  const intoTheCounter = moved(kitchen, layout, { kind: 'fixture', index: 2 }, { side: 'north', along: 1.5 })
  const ontoTheFridge = moved(kitchen, layout, { kind: 'fixture', index: 2 }, { side: 'west', along: 0.4 })

  expect(intoTheCounter?.fixtures[2]).toEqual({ name: 'sink', side: 'north', span: [expect.closeTo(1.1), expect.closeTo(1.9)] })
  expect(ontoTheFridge?.fixtures[2].span[0]).toBeGreaterThanOrEqual(0.8 - 1e-6)
})

test('a door dragged onto a fixture slides clear of it', () => {
  const after = moved(BATHROOM, LAYOUT, { kind: 'opening', index: 0 }, { side: 'east', along: 0.5 })

  expect(after?.openings[0].side).toBe('east')
  expect(after?.openings[0].center).toBeCloseTo(0.95 + 0.38 + 0.08)
})

test('an added fixture goes as near the middle of the first wall with room for it as it can', () => {
  const after = added(BATHROOM, LAYOUT, { kind: 'fixture', name: 'vanity' })

  expect(after?.fixtures).toHaveLength(3)
  expect(after?.fixtures[2]).toEqual({ name: 'vanity', side: 'north', span: [expect.closeTo(1.05), expect.closeTo(1.95)] })
})

test('an added window takes the size of a window for the room', () => {
  const after = added(BATHROOM, LAYOUT, { kind: 'opening', opening: 'window' })

  expect(after?.openings[1]).toMatchObject({ kind: 'window', width: 0.6, bottom: 1.35 })
})

test('a room with no wall left for a fixture adds nothing', () => {
  const closet: Room = { ...BATHROOM, width_m: 1, depth_m: 1 }

  expect(added(closet, { openings: [], fixtures: [] }, { kind: 'fixture', name: 'bed' })).toBeNull()
})

test('removing a piece leaves the others', () => {
  expect(removed(LAYOUT, { kind: 'fixture', index: 0 }).fixtures).toEqual([LAYOUT.fixtures[1]])
  expect(removed(LAYOUT, { kind: 'opening', index: 0 }).openings).toEqual([])
})

test('a saved layout is what the room draws', () => {
  const fixtures = furnish({ ...BATHROOM, layout: LAYOUT })

  expect(fixtures.map((fixture) => fixture.name)).toEqual(['tub', 'toilet'])
  expect(fixtures[0].parts.every((part) => part.center[0] < -BATHROOM.width_m / 2 + 0.8)).toBe(true)
})
