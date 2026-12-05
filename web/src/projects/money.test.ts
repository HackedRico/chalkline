import { expect, test } from 'vitest'
import { formatCents, parseDollars } from './money.ts'

test('formats whole dollars without cents', () => {
  expect(formatCents(140000)).toBe('$1,400')
})

test('keeps cents when the amount has them', () => {
  expect(formatCents(650)).toBe('$6.50')
})

test('reads a typed dollar amount as cents', () => {
  expect(parseDollars('$1,400')).toBe(140000)
  expect(parseDollars('450.5')).toBe(45050)
})

test('rejects text that is not a dollar amount', () => {
  expect(parseDollars('about 400')).toBeNull()
  expect(parseDollars('')).toBeNull()
})
