import { expect, test } from 'vitest'
import { feetToMeters } from '../shared/units.ts'
import { arrowStepM, middleOf, pointUnder, type PlanBox } from './planSheet.ts'

const VIEW_BOX: PlanBox = { x: -2, y: -1, width: 4, height: 2 }

test('an arrow key steps a foot, and five feet with Shift', () => {
  expect(arrowStepM(false)).toBeCloseTo(feetToMeters(1))
  expect(arrowStepM(true)).toBeCloseTo(feetToMeters(5))
})

test('the point under the pointer and the middle of a box agree on where things are', () => {
  const sheet = document.createElement('div')
  sheet.getBoundingClientRect = () => new DOMRect(0, 0, 400, 200)

  expect(pointUnder(sheet, VIEW_BOX, { clientX: 300, clientY: 50 })).toEqual([1, -0.5])
  expect(middleOf(VIEW_BOX, { x: 0.5, y: -1, width: 1, height: 1 })).toEqual({ left: '75%', top: '25%' })
})

test('a sheet that is not laid out has no point under the pointer', () => {
  expect(pointUnder(null, VIEW_BOX, { clientX: 1, clientY: 1 })).toBeNull()
})
