import { expect, test } from 'vitest'
import { roomsByFloor, roomsOnFloor, whatIsInside, whereRoomIs } from './roomList.ts'
import { sampleProject, sampleRoom } from './sampleProject.ts'

const { building } = sampleProject()
const rooms = [
  sampleRoom({ id: 'r_1', name: 'Laundry', level: -1, center: [0, 0] }),
  sampleRoom({ id: 'r_2', name: 'Bedroom', level: 1, center: [0, 0] }),
  sampleRoom({ id: 'r_3', name: 'Shed' }),
  sampleRoom({ id: 'r_4', name: 'Kitchen', level: 0, center: [-20, -20] }),
  sampleRoom({ id: 'r_5', name: 'Bathroom', level: 1, center: [3, 0] }),
]

test('rooms are listed floor by floor from the first floor up, then the basement, then rooms with no floor', () => {
  const listed = roomsByFloor(rooms).map((group) => [group.floor, ...group.rooms.map((room) => room.name)])

  expect(listed).toEqual([
    ['First floor', 'Kitchen'],
    ['Second floor', 'Bedroom', 'Bathroom'],
    ['Basement', 'Laundry'],
    ['Floor not given', 'Shed'],
  ])
})

test('the plan of a floor gets only the rooms placed on it', () => {
  expect(roomsOnFloor(rooms, 1).map((room) => room.name)).toEqual(['Bedroom', 'Bathroom'])
})

test('a placed room is described by its floor and its place in the house', () => {
  expect(whereRoomIs(building, rooms[3])).toBe('First floor, back left corner of the house')
  expect(whereRoomIs(building, rooms[2])).toBe('No place in the house given')
})

test('outside, the bar counts the rooms, and tells only the contractor when there are none', () => {
  expect(whatIsInside(1, 'customer')).toBe('1 room inside')
  expect(whatIsInside(10, 'contractor')).toBe('10 rooms inside')
  expect(whatIsInside(0, 'contractor')).toBe('No rooms added yet')
  expect(whatIsInside(0, 'customer')).toBeNull()
})
