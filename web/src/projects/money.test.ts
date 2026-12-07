import { expect, test } from 'vitest'
import { formatCents, MAX_PRICE_CENTS, parseDollars } from './money.ts'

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

test('takes the highest price the API accepts and nothing above it', () => {
  expect(parseDollars('$10,000,000')).toBe(MAX_PRICE_CENTS)
  expect(parseDollars('10000000.01')).toBeNull()
  expect(parseDollars('99999999999999999999')).toBeNull()
})
