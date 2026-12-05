import { expect, test } from 'vitest'
import { displayAddress } from './address.ts'

test('an all capitals census address reads like a mailing address', () => {
  expect(displayAddress('7403 DARTMOUTH AVE, COLLEGE PARK, MD, 20740')).toBe(
    '7403 Dartmouth Ave, College Park, MD 20740',
  )
})

test('an address that already has lower case letters is left alone', () => {
  expect(displayAddress('12 Main St, Springfield')).toBe('12 Main St, Springfield')
})

test('a compass direction keeps its capitals and a numbered street does not', () => {
  expect(displayAddress('100 NW 5TH ST, HYATTSVILLE, MD, 20781')).toBe(
    '100 NW 5th St, Hyattsville, MD 20781',
  )
})
