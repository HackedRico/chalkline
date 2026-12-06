import { expect, test } from 'vitest'
import { agreedOn } from './agreement.ts'

const HALF_PAST_MIDNIGHT_UTC = '2026-12-06T00:30:00Z'

test('the agreed date is the day it was where the reader is', () => {
  expect(agreedOn(HALF_PAST_MIDNIGHT_UTC, 'America/New_York')).toBe('December 5')
  expect(agreedOn(HALF_PAST_MIDNIGHT_UTC, 'Asia/Tokyo')).toBe('December 6')
})
