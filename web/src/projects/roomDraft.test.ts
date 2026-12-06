import { expect, test } from 'vitest'
import {
  addLabel,
  chooseFloor,
  chooseKind,
  draftPlace,
  draftProblems,
  moveRoom,
  roomFromDraft,
  sizeInWords,
  startRoomDraft,
  typeFeet,
  typeName,
  type House,
} from './roomDraft.ts'
import { sampleProject, sampleRoom } from './sampleProject.ts'

const { building } = sampleProject()
const emptyHouse: House = { building, rooms: [] }
const cottage: House = {
  building: {
    ...building,
    footprint: [
      [-2.5, -1.8],
      [2.5, -1.8],
      [2.5, 1.8],
      [-2.5, 1.8],
    ],
    levels: 1,
  },
  rooms: [],
}

function whereIs(house: House, draft = startRoomDraft(house)): string {
  return draftPlace(draft, house).description
}

test('a new draft is a kitchen with its name, typical size and usual place in the house filled in', () => {
  const draft = startRoomDraft(emptyHouse)

  expect(draft.kind).toBe('kitchen')
  expect(draft.name).toBe('Kitchen')
  expect(draft.feet).toEqual({ width: '12', depth: '12', height: '8' })
  expect(whereIs(emptyHouse, draft)).toBe('First floor, back left corner of the house')
  expect(roomFromDraft(draft, emptyHouse)).not.toBeNull()
})

test('the draft starts on the next room a house usually has one of', () => {
  const withAKitchen: House = { building, rooms: [sampleRoom()] }
  const withOneOfEach: House = {
    building,
    rooms: [
      sampleRoom(),
      sampleRoom({ id: 'r_2', name: 'Living room', kind: 'living_room' }),
      sampleRoom({ id: 'r_3', name: 'Bathroom', kind: 'bathroom' }),
      sampleRoom({ id: 'r_4', name: 'Bedroom', kind: 'bedroom' }),
    ],
  }

  expect(startRoomDraft(withAKitchen).kind).toBe('living_room')
  expect(startRoomDraft(withOneOfEach).kind).toBe('bedroom')
  expect(startRoomDraft(withOneOfEach).name).toBe('Bedroom 2')
})

test('choosing a kind fills its name, its typical size and its usual place', () => {
  const draft = chooseKind(startRoomDraft(emptyHouse), 'bathroom', emptyHouse)

  expect(draft.name).toBe('Bathroom')
  expect(draft.feet).toEqual({ width: '5', depth: '8', height: '8' })
  expect(whereIs(emptyHouse, draft)).toBe('First floor, back of the house')
})

test('a bedroom starts on the top floor and a living room at the front on the first', () => {
  const bedroom = chooseKind(startRoomDraft(emptyHouse), 'bedroom', emptyHouse)
  const livingRoom = chooseKind(startRoomDraft(emptyHouse), 'living_room', emptyHouse)

  expect(whereIs(emptyHouse, bedroom)).toBe('Second floor, front left corner of the house')
  expect(whereIs(emptyHouse, livingRoom)).toBe('First floor, front right corner of the house')
})

test('a new room starts clear of a room already on that floor', () => {
  const kitchenInTheBackLeft = sampleRoom({ level: 0, center: [-4.27, -2.17], width_m: 3.66, depth_m: 3.66 })
  const house: House = { building, rooms: [kitchenInTheBackLeft] }

  const second = startRoomDraft(house, 'kitchen')

  expect(second.name).toBe('Kitchen 2')
  expect(whereIs(house, second)).toBe('First floor, back right corner of the house')
})

test('choosing a kind keeps a name and sizes the contractor typed', () => {
  const typed = typeFeet(typeName(startRoomDraft(emptyHouse), 'Upstairs bath'), 'width', '7', emptyHouse)

  const draft = chooseKind(typed, 'bathroom', emptyHouse)

  expect(draft.name).toBe('Upstairs bath')
  expect(draft.feet.width).toBe('7')
})

test('clearing the name lets the next kind fill it again', () => {
  const cleared = typeName(typeName(startRoomDraft(emptyHouse), 'Den'), '')

  expect(chooseKind(cleared, 'bedroom', emptyHouse).name).toBe('Bedroom')
})

test('another room has no name until the contractor types one, and says so', () => {
  const other = chooseKind(startRoomDraft(emptyHouse), 'other', emptyHouse)
  const onlySpaces = typeName(other, '   ')

  expect(other.name).toBe('')
  expect(draftProblems(onlySpaces, emptyHouse).name).toBe('Give the room a name, such as Garage.')
  expect(roomFromDraft(onlySpaces, emptyHouse)).toBeNull()
  expect(roomFromDraft(typeName(other, ' Garage '), emptyHouse)?.name).toBe('Garage')
})

test('a room the contractor placed by hand stays there when the kind or the floor changes', () => {
  const placed = moveRoom(startRoomDraft(emptyHouse), [0, 0])

  const asBedroomUpstairs = chooseFloor(chooseKind(placed, 'bedroom', emptyHouse), 1, emptyHouse)

  expect(asBedroomUpstairs.center).toEqual([0, 0])
  expect(whereIs(emptyHouse, asBedroomUpstairs)).toBe('Second floor, middle of the house')
})

test('a floor the contractor chose stays when the kind changes', () => {
  const inTheBasement = chooseFloor(startRoomDraft(emptyHouse), -1, emptyHouse)

  expect(chooseKind(inTheBasement, 'bedroom', emptyHouse).level).toBe(-1)
})

test('the typical size is trimmed to one that fits a small house', () => {
  const livingRoom = startRoomDraft(cottage, 'living_room')

  expect(livingRoom.feet).toEqual({ width: '16', depth: '11', height: '8' })
  expect(draftPlace(livingRoom, cottage).fits).toBe(true)
  expect(sizeInWords(livingRoom)).toContain('This is what fits this house.')
})

test('a size that is not a sensible number of feet names the side to fix', () => {
  const tooNarrow = typeFeet(startRoomDraft(emptyHouse), 'width', '2', emptyHouse)
  const noCeiling = typeFeet(startRoomDraft(emptyHouse), 'height', '', emptyHouse)

  expect(draftProblems(tooNarrow, emptyHouse).size).toBe('Width needs a number from 3 to 200, in feet.')
  expect(draftProblems(noCeiling, emptyHouse).size).toBe('Ceiling height needs a number from 3 to 200, in feet.')
  expect(roomFromDraft(tooNarrow, emptyHouse)).toBeNull()
})

test('a room bigger than the house says how big the house is', () => {
  const tooWide = typeFeet(startRoomDraft(emptyHouse), 'width', '60', emptyHouse)

  expect(draftProblems(tooWide, emptyHouse).size).toBe(
    'That is bigger than this house, which is about 40 ft across the front and 26 ft from front to back. Make the room smaller.',
  )
  expect(roomFromDraft(tooWide, emptyHouse)).toBeNull()
})

test('the room sent to the API carries its kind, its sizes in meters, its floor and a spot inside the house', () => {
  const wanted = moveRoom(typeName(startRoomDraft(emptyHouse, 'bedroom'), '  Guest room '), [50, 50])

  const room = roomFromDraft(wanted, emptyHouse)

  expect(room?.name).toBe('Guest room')
  expect(room?.kind).toBe('bedroom')
  expect(room?.width_m).toBeCloseTo(3.6576)
  expect(room?.height_m).toBeCloseTo(2.4384)
  expect(room?.level).toBe(1)
  expect(room?.center[0]).toBeCloseTo(6.1 - 3.6576 / 2)
  expect(room?.center[1]).toBeCloseTo(4 - 3.6576 / 2)
})

test('the button names the room it will add', () => {
  const kitchen = startRoomDraft(emptyHouse)

  expect(addLabel(kitchen)).toBe('Add the kitchen')
  expect(addLabel(chooseKind(kitchen, 'living_room', emptyHouse))).toBe('Add the living room')
  expect(addLabel(chooseKind(kitchen, 'other', emptyHouse))).toBe('Add the room')
  expect(addLabel(typeName(kitchen, 'Galley'))).toBe('Add Galley')
})
