import { expect, test } from 'vitest'
import { placeOnBuilding } from '../buildings/index.ts'
import { numberLines } from './lineStatus.ts'
import { pinsInSpace } from './pins.ts'
import { sampleLine, sampleProject } from './sampleProject.ts'
import type { ScopeLine } from './schemas.ts'

function pinsOf(lines: ScopeLine[], spaceId: string) {
  return pinsInSpace(sampleProject({ lines }), spaceId, numberLines(lines))
}

test('a pinned line becomes a pin labeled with its number in the list', () => {
  const line = sampleLine({ id: 'l_3', position: 3, status: 'excluded', price_cents: null })

  expect(pinsOf([line], 'exterior')).toEqual([
    {
      id: 'l_3',
      label: '1',
      status: 'excluded',
      position: [-6.1, 5.9, 4],
      normal: [0, 0, 1],
      title: 'Replace the corner trim',
      price: null,
      description: 'Line 1, Not in the price: Replace the corner trim',
    },
  ])
})

test('a line with no clicked spot and no named place has no pin', () => {
  expect(pinsOf([sampleLine({ anchor: null })], 'exterior')).toEqual([])
})

test('a line placed by name gets a pin on that part of the building', () => {
  const atTheDoor = sampleLine({ anchor: null, place: 'front_door' })
  const door = placeOnBuilding(sampleProject().building, 'front_door')

  expect(pinsOf([atTheDoor], 'exterior')).toMatchObject([
    { id: 'l_1', position: door.position, normal: door.normal },
  ])
})

test('a clicked spot wins over a named place', () => {
  const refined = sampleLine({ place: 'roof' })

  expect(pinsOf([refined], 'exterior')).toMatchObject([{ position: [-6.1, 5.9, 4] }])
})

test('a line pinned in a room has no pin outside', () => {
  const inKitchen = sampleLine({ space: 'r_1' })

  expect(pinsOf([inKitchen], 'exterior')).toEqual([])
  expect(pinsOf([inKitchen], 'r_1')).toMatchObject([{ price: '$450' }])
})
