import { expect, test } from 'vitest'
import { partiesLine } from './parties.ts'
import { sampleProject } from './testing.tsx'

test('names the contractor and the customer in one sentence', () => {
  expect(partiesLine(sampleProject(), ['contractor', 'customer'])).toBe('From Harlan & Sons for Sam Rivera')
})

test('starts with a capital when only the customer has a name', () => {
  expect(partiesLine(sampleProject({ contractor_name: '' }), ['contractor', 'customer'])).toBe('For Sam Rivera')
})

test('says nothing when nobody asked for has a name', () => {
  expect(partiesLine(sampleProject({ customer_name: '' }), ['customer'])).toBeNull()
})
