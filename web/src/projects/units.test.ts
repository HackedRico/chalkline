import { expect, test } from 'vitest'
import { feetToMeters, formatFeet } from './units.ts'

test('converts feet to meters', () => {
  expect(feetToMeters(10)).toBeCloseTo(3.048)
})

test('shows a metric length as whole feet', () => {
  expect(formatFeet(3.048)).toBe('10 ft')
})
