import { expect, test } from 'vitest'
import { numberLines } from './lineStatus.ts'
import { pinsInSpace } from './pins.ts'
import { sampleLine } from './sampleProject.ts'

test('a pinned line becomes a pin labeled with its number in the list', () => {
  const line = sampleLine({ id: 'l_3', position: 3, status: 'excluded', price_cents: null })

  expect(pinsInSpace([line], 'exterior', numberLines([line]))).toEqual([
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

test('a line without an anchor has no pin', () => {
  const unpinned = sampleLine({ anchor: null })

  expect(pinsInSpace([unpinned], 'exterior', numberLines([unpinned]))).toEqual([])
})

test('a line pinned in a room has no pin outside', () => {
  const inKitchen = sampleLine({ space: 'r_1' })

  const numbers = numberLines([inKitchen])

  expect(pinsInSpace([inKitchen], 'exterior', numbers)).toEqual([])
  expect(pinsInSpace([inKitchen], 'r_1', numbers)).toMatchObject([{ price: '$450' }])
})
