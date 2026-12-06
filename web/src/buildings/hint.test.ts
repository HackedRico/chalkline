import { beforeEach, expect, test } from 'vitest'
import { lookAroundHint, movedThisSession, rememberMoved } from './hint.ts'

const FIRST_LOOK = { placing: false, touch: false, keyboard: false, hasMoved: false, pinSelected: false }

beforeEach(() => window.sessionStorage.clear())

test('with a mouse the hint teaches dragging and scrolling', () => {
  expect(lookAroundHint(FIRST_LOOK)).toEqual({ text: 'Drag to turn the model. Scroll to zoom.', shown: true })
})

test('on a touch screen the hint teaches one finger and a pinch', () => {
  expect(lookAroundHint({ ...FIRST_LOOK, touch: true })).toEqual({ text: 'Drag with one finger to turn. Pinch to zoom.', shown: true })
})

test('with the keyboard on the model the hint teaches the keys', () => {
  expect(lookAroundHint({ ...FIRST_LOOK, keyboard: true })).toEqual({ text: 'Arrow keys turn and tilt the model. Plus and minus zoom. Home goes back to the start view.', shown: true })
})

test('the hint leaves once the person has moved the model', () => {
  expect(lookAroundHint({ ...FIRST_LOOK, hasMoved: true }).shown).toBe(false)
  expect(lookAroundHint({ ...FIRST_LOOK, touch: true, hasMoved: true }).shown).toBe(false)
})

test('the hint steps aside while a pin shows its label', () => {
  expect(lookAroundHint({ ...FIRST_LOOK, pinSelected: true }).shown).toBe(false)
})

test('while a pin is being placed the hint says how to drop it, even after the model has moved', () => {
  expect(lookAroundHint({ ...FIRST_LOOK, placing: true, hasMoved: true })).toEqual({ text: 'Click a surface to drop the pin.', shown: true })
  expect(lookAroundHint({ ...FIRST_LOOK, placing: true, touch: true })).toEqual({ text: 'Tap a surface to drop the pin.', shown: true })
})

test('a move is remembered for the rest of the session', () => {
  expect(movedThisSession()).toBe(false)

  rememberMoved()

  expect(movedThisSession()).toBe(true)
})
