import { expect, test } from 'vitest'
import { whereInWords } from './places.ts'
import { sampleLine } from './sampleProject.ts'

test('a line placed by name says the place in words', () => {
  const placed = sampleLine({ anchor: null, place: 'front_left_corner' })

  expect(whereInWords(placed, 'Outside')).toBe('Outside, front left corner')
})

test('a line pinned by a click names only its space, even when it once had a place', () => {
  expect(whereInWords(sampleLine({ place: 'roof' }), 'Outside')).toBe('Outside')
  expect(whereInWords(sampleLine({ space: 'r_1' }), 'Kitchen')).toBe('Kitchen')
})

test('a line with no pin says so', () => {
  expect(whereInWords(sampleLine({ anchor: null }), 'Outside')).toBe('Outside, not pinned')
})
