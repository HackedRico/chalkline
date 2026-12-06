import { expect, test } from 'vitest'
import { fitWithin } from './shrinkPhoto.ts'

test('a wide phone photo comes down to 1600 on its long side and keeps its shape', () => {
  expect(fitWithin({ width: 4032, height: 3024 }, 1600)).toEqual({ width: 1600, height: 1200 })
})

test('a tall photo is limited by its height', () => {
  expect(fitWithin({ width: 3024, height: 4032 }, 1600)).toEqual({ width: 1200, height: 1600 })
})

test('a photo that is already small keeps its size', () => {
  expect(fitWithin({ width: 800, height: 600 }, 1600)).toEqual({ width: 800, height: 600 })
})

test('a very thin photo keeps at least one pixel on its short side', () => {
  expect(fitWithin({ width: 8000, height: 2 }, 1600)).toEqual({ width: 1600, height: 1 })
})
