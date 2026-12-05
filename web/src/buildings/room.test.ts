import { expect, test } from 'vitest'
import { hiddenSurfaces, roomOpenings, roomWalls, wallFrame } from './room.ts'
import type { Room } from './schemas.ts'

const livingRoom: Room = { id: 'r_1', name: 'Living room', kind: 'other', width_m: 5.2, depth_m: 4.1, height_m: 2.6 }

test('walls sit on the edges of the floor with their real lengths', () => {
  const walls = roomWalls(livingRoom)
  const north = walls.find((wall) => wall.side === 'north')
  const east = walls.find((wall) => wall.side === 'east')

  expect(north?.center).toEqual([0, 1.3, -2.05])
  expect(north?.length).toBe(5.2)
  expect(east?.center[0]).toBe(2.6)
  expect(east?.length).toBe(4.1)
})

test('from the front right and above, the near walls and the ceiling are cut away', () => {
  const hidden = hiddenSurfaces(livingRoom, [6, 5, 7])

  expect([...hidden.walls].sort()).toEqual(['east', 'south'])
  expect(hidden.ceiling).toBe(true)
})

test('from inside the room nothing is cut away', () => {
  const hidden = hiddenSurfaces(livingRoom, [0, 1.6, 0])

  expect(hidden.walls.size).toBe(0)
  expect(hidden.ceiling).toBe(false)
})

test('the door and window fit inside their walls', () => {
  const small: Room = { ...livingRoom, width_m: 2, depth_m: 2 }
  for (const room of [livingRoom, small]) {
    for (const opening of roomOpenings(room)) {
      const wall = roomWalls(room).find((candidate) => candidate.side === opening.side)
      expect(opening.center - opening.width / 2).toBeGreaterThan(0)
      expect(opening.center + opening.width / 2).toBeLessThan(wall?.length ?? 0)
      expect(opening.bottom + opening.height).toBeLessThan(room.height_m)
    }
  }
})

test('every kind of room keeps its door and window inside their walls, down to a 5 ft bathroom', () => {
  const narrow: Room = { ...livingRoom, width_m: 1.52, depth_m: 1.83, height_m: 2.44 }
  for (const kind of ['kitchen', 'bathroom', 'bedroom', 'living_room'] as const) {
    for (const room of [
      { ...livingRoom, kind },
      { ...narrow, kind },
    ]) {
      for (const opening of roomOpenings(room)) {
        const wall = wallFrame(room, opening.side)
        expect(opening.center - opening.width / 2).toBeGreaterThan(0)
        expect(opening.center + opening.width / 2).toBeLessThan(wall.length)
        expect(opening.bottom + opening.height).toBeLessThan(room.height_m)
      }
    }
  }
})

test('a kitchen window sits above the counter', () => {
  const window = roomOpenings({ ...livingRoom, kind: 'kitchen' }).find((opening) => opening.kind === 'window')

  expect(window?.bottom).toBeGreaterThan(0.91)
})

test('a wall frame measures along the wall and out into the room', () => {
  const west = wallFrame(livingRoom, 'west')

  expect(west.start).toEqual([-2.6, 2.05])
  expect(west.along).toEqual([-0, -1])
  expect(west.inward).toEqual([1, -0])
  expect([west.length, west.reach, west.height]).toEqual([4.1, 5.2, 2.6])
})
