import { expect, test } from 'vitest'
import { arrowOf, CLICK_SLOP_PX, isClick, shareUnder } from './input.ts'

test('a pointer that moves no further than the slop clicks, and one that moves further drags', () => {
  const down = { clientX: 100, clientY: 100 }

  expect(isClick(down, { clientX: 100 + CLICK_SLOP_PX, clientY: 100 })).toBe(true)
  expect(isClick(down, { clientX: 100 + CLICK_SLOP_PX, clientY: 101 })).toBe(false)
})

test('the share under the pointer runs from the top left corner of the element', () => {
  const element = document.createElement('div')
  element.getBoundingClientRect = () => new DOMRect(10, 20, 200, 100)

  expect(shareUnder(element, { clientX: 60, clientY: 95 })).toEqual([0.25, 0.75])
})

test('an element with no size has no share under the pointer', () => {
  expect(shareUnder(document.createElement('div'), { clientX: 5, clientY: 5 })).toBeNull()
})

test('the arrow keys point right and down positive, and other keys point nowhere', () => {
  expect(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].map(arrowOf)).toEqual([
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ])
  expect(arrowOf('Enter')).toBeNull()
})
