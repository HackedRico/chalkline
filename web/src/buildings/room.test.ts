import { expect, test } from 'vitest'
import { hiddenSurfaces, newOpening, roomOpenings, roomWalls, wallFrame } from './room.ts'
import type { Room, RoomSetting, RoomWallSide } from './schemas.ts'

const livingRoom: Room = { id: 'r_1', name: 'Living room', kind: 'other', width_m: 5.2, depth_m: 4.1, height_m: 2.6, setting: null, layout: null }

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

const SIDES: RoomWallSide[] = ['north', 'east', 'south', 'west']

function inTheHouse(room: Room, setting: Partial<RoomSetting>): Room {
  return { ...room, setting: { outsideWalls: [], doorWall: 'north', belowGround: false, ...setting } }
}

function wallsWith(room: Room, kind: 'door' | 'window'): RoomWallSide[] {
  return roomOpenings(room)
    .filter((opening) => opening.kind === kind)
    .map((opening) => opening.side)
    .sort()
}

test('a room without a place in the house keeps its door on the north wall and its window on the west', () => {
  expect(roomOpenings(livingRoom).map(({ side, kind }) => `${kind} ${side}`)).toEqual(['door north', 'window west'])
})

test('a corner room has a window on each outside wall and its door on an inside wall', () => {
  const corner = inTheHouse({ ...livingRoom, kind: 'kitchen' }, { outsideWalls: ['north', 'west'], doorWall: 'east' })

  expect(wallsWith(corner, 'window')).toEqual(['north', 'west'])
  expect(wallsWith(corner, 'door')).toEqual(['east'])
})

test('a room in the middle of the house has a door and no window', () => {
  const middle = inTheHouse({ ...livingRoom, kind: 'bathroom' }, { outsideWalls: [], doorWall: 'south' })

  expect(wallsWith(middle, 'window')).toEqual([])
  expect(wallsWith(middle, 'door')).toEqual(['south'])
})

test('a basement room has only small windows up by the ceiling', () => {
  const basement = inTheHouse({ ...livingRoom, kind: 'bedroom' }, { outsideWalls: ['south', 'east'], doorWall: 'north', belowGround: true })
  const windows = roomOpenings(basement).filter((opening) => opening.kind === 'window')

  expect(windows).toHaveLength(2)
  for (const window of windows) {
    expect(window.height).toBeLessThan(0.5)
    expect(window.bottom).toBeGreaterThan(1.7)
    expect(window.bottom + window.height).toBeLessThan(basement.height_m)
  }
})

test('a door or window with no room to be built is left out, so the typical openings can be saved as a layout', () => {
  const rooms: Room[] = [
    { ...livingRoom, kind: 'bathroom', width_m: 0.6, depth_m: 0.7 },
    { ...livingRoom, kind: 'bedroom', height_m: 1 },
    inTheHouse({ ...livingRoom, height_m: 0.6 }, { outsideWalls: ['west'], doorWall: 'east', belowGround: true }),
  ]
  for (const room of rooms) {
    for (const opening of roomOpenings(room)) {
      const wall = wallFrame(room, opening.side)
      expect(opening.width, room.kind).toBeGreaterThan(0)
      expect(opening.height, room.kind).toBeGreaterThan(0)
      expect(opening.bottom, room.kind).toBeGreaterThanOrEqual(0)
      expect(opening.center + opening.width / 2).toBeLessThanOrEqual(wall.length)
      expect(opening.bottom + opening.height).toBeLessThanOrEqual(room.height_m)
    }
  }
  expect(roomOpenings(rooms[0]).map((opening) => opening.kind)).toEqual(['door'])
  expect(newOpening(rooms[0], 'window', 'north')).toBeNull()
})

test('wherever the room sits in the house, its door and windows fit inside their walls', () => {
  const narrow: Room = { ...livingRoom, width_m: 1.52, depth_m: 1.83, height_m: 2.44 }
  const outsideWallChoices: RoomWallSide[][] = [[], ['west'], ['east'], ['south', 'east'], ['north', 'south'], ['north', 'east', 'south']]
  for (const kind of ['kitchen', 'bathroom', 'bedroom', 'living_room', 'other'] as const) {
    for (const base of [livingRoom, narrow]) {
      for (const outsideWalls of outsideWallChoices) {
        for (const doorWall of SIDES.filter((side) => !outsideWalls.includes(side))) {
          const room = inTheHouse({ ...base, kind }, { outsideWalls, doorWall })
          const openings = roomOpenings(room)
          expect(wallsWith(room, 'window'), `${kind} with its door ${doorWall}`).toEqual([...outsideWalls].sort())
          for (const opening of openings) {
            const wall = wallFrame(room, opening.side)
            expect(opening.center - opening.width / 2).toBeGreaterThan(0)
            expect(opening.center + opening.width / 2).toBeLessThan(wall.length)
          }
        }
      }
    }
  }
})

test('the door stands at the end of its wall away from the nearest window wall', () => {
  const windowOnTheLeft = inTheHouse({ ...livingRoom, kind: 'bedroom' }, { outsideWalls: ['west'], doorWall: 'north' })
  const windowOnTheRight = inTheHouse({ ...livingRoom, kind: 'bedroom' }, { outsideWalls: ['east'], doorWall: 'north' })
  const doorOf = (room: Room) => roomOpenings(room).find((opening) => opening.kind === 'door')

  expect(doorOf(windowOnTheLeft)?.center).toBeGreaterThan(livingRoom.width_m / 2)
  expect(doorOf(windowOnTheRight)?.center).toBeLessThan(livingRoom.width_m / 2)
})
