import { expect, test } from 'vitest'
import { HttpError } from '../shared/http.ts'
import { nearFrom } from './api.ts'

const NEAR = { lon: -76.9378, lat: 38.9897, pinpoints: 'street' }

test('reads the rough point from a lookup that found no building', () => {
  expect(nearFrom(new HttpError('Check the street number and city.', 422, { detail: 'Check the street number and city.', near: NEAR }))).toEqual(NEAR)
})

test('finds no rough point in any other failure', () => {
  expect(nearFrom(new HttpError('Check the street number and city.', 422, { detail: 'Check the street number and city.', near: null }))).toBeNull()
  expect(nearFrom(new HttpError('Try again.', 503, { near: NEAR }))).toBeNull()
  expect(nearFrom(new Error('offline'))).toBeNull()
})
