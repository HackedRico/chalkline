import { expect, test } from 'vitest'
import { chooseKind, roomFromDraft, startRoomDraft, typeFeet, typeName } from './roomDraft.ts'

test('a new draft starts as a kitchen with its name and typical size filled in', () => {
  const draft = startRoomDraft()

  expect(draft.kind).toBe('kitchen')
  expect(draft.name).toBe('Kitchen')
  expect(draft.feet).toEqual({ width: '12', depth: '12', height: '8' })
})

test('choosing a kind fills the name and a typical size for that kind', () => {
  const draft = chooseKind(startRoomDraft(), 'bathroom')

  expect(draft.name).toBe('Bathroom')
  expect(draft.feet).toEqual({ width: '5', depth: '8', height: '8' })
})

test('a bathroom starts smaller than a living room', () => {
  const bathroom = roomFromDraft(startRoomDraft('bathroom'))
  const livingRoom = roomFromDraft(startRoomDraft('living_room'))

  expect(bathroom.width_m * bathroom.depth_m).toBeLessThan(livingRoom.width_m * livingRoom.depth_m)
})

test('choosing a kind keeps a name and sizes the contractor typed', () => {
  const typed = typeFeet(typeName(startRoomDraft(), 'Upstairs bath'), 'width', '7')

  const draft = chooseKind(typed, 'bathroom')

  expect(draft.name).toBe('Upstairs bath')
  expect(draft.feet.width).toBe('7')
})

test('clearing the name lets the next kind fill it again', () => {
  const cleared = typeName(typeName(startRoomDraft(), 'Den'), '')

  expect(chooseKind(cleared, 'bedroom').name).toBe('Bedroom')
})

test('choosing other leaves the name for the contractor to type', () => {
  expect(chooseKind(startRoomDraft(), 'other').name).toBe('')
})

test('the room sent to the API carries the kind and sizes in meters', () => {
  const room = roomFromDraft(typeName(startRoomDraft('bedroom'), '  Guest room '))

  expect(room.name).toBe('Guest room')
  expect(room.kind).toBe('bedroom')
  expect(room.width_m).toBeCloseTo(3.6576)
  expect(room.height_m).toBeCloseTo(2.4384)
})
