import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { ViewControls, type ViewState } from './ViewControls.tsx'

const AT_START: ViewState = { outlook: 'front', fromAbove: false, atStart: true }
const OUTSIDE = { kind: 'exterior', frontFacesStreet: true, aerialPhoto: true } as const

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function showControls(changes: Partial<Parameters<typeof ViewControls>[0]> = {}) {
  const moves = { onTurn: vi.fn(), onZoom: vi.fn(), onShowAbove: vi.fn(), onShowStart: vi.fn() }
  render(<ViewControls setting={OUTSIDE} view={AT_START} {...moves} {...changes} />)
  return moves
}

function control(name: string) {
  return screen.getByRole('button', { name })
}

function lookAround() {
  return screen.getByRole('group', { name: 'Look around' })
}

test('the controls are one named group of six named buttons', () => {
  showControls()

  const buttons = within(lookAround()).getAllByRole('button')

  expect(buttons.map((button) => button.textContent)).toEqual(['Turn left', 'Turn right', 'Zoom out', 'Zoom in', 'Aerial photo', 'Start view'])
})

test('a click on each control asks for its own move once', async () => {
  const user = userEvent.setup()
  const moves = showControls()

  await user.click(control('Turn left'))
  await user.click(control('Turn right'))
  await user.click(control('Zoom in'))
  await user.click(control('Zoom out'))
  await user.click(control('Aerial photo'))
  await user.click(control('Start view'))

  expect(moves.onTurn.mock.calls).toEqual([['left'], ['right']])
  expect(moves.onZoom.mock.calls).toEqual([['in'], ['out']])
  expect(moves.onShowAbove).toHaveBeenCalledTimes(1)
  expect(moves.onShowStart).toHaveBeenCalledTimes(1)
})

test('the keyboard reaches the controls in order and Enter and Space press them', async () => {
  const user = userEvent.setup()
  const moves = showControls()

  await user.tab()
  expect(document.activeElement).toBe(control('Turn left'))
  await user.keyboard('{Enter}')
  await user.tab()
  await user.keyboard(' ')
  await user.tab()
  await user.tab()
  await user.keyboard('{Enter}')

  expect(moves.onTurn.mock.calls).toEqual([['left'], ['right']])
  expect(moves.onZoom.mock.calls).toEqual([['in']])
})

test('holding Turn left keeps turning until the button is let go', () => {
  vi.useFakeTimers()
  const moves = showControls()

  fireEvent.pointerDown(control('Turn left'), { button: 0 })
  expect(moves.onTurn).toHaveBeenCalledTimes(1)

  vi.advanceTimersByTime(1500)
  const turnsWhileHeld = moves.onTurn.mock.calls.length
  expect(turnsWhileHeld).toBeGreaterThan(3)

  fireEvent.pointerUp(control('Turn left'))
  vi.advanceTimersByTime(1500)
  expect(moves.onTurn).toHaveBeenCalledTimes(turnsWhileHeld)
})

test('holding Start view goes there once', () => {
  vi.useFakeTimers()
  const moves = showControls()

  fireEvent.pointerDown(control('Start view'), { button: 0 })
  vi.advanceTimersByTime(1500)

  expect(moves.onShowStart).toHaveBeenCalledTimes(1)
})

test('the controls say which side of the house is in view', () => {
  showControls({ view: { outlook: 'back_left_corner', fromAbove: false, atStart: false } })

  expect(within(lookAround()).getByText('Looking at the back left corner')).toBeTruthy()
})

test('the front is called the street side when the model knows where the street is', () => {
  showControls()
  expect(within(lookAround()).getByText('Looking at the front, from the street')).toBeTruthy()
  cleanup()

  showControls({ setting: { kind: 'exterior', frontFacesStreet: false, aerialPhoto: false } })
  expect(within(lookAround()).getByText('Looking at the front')).toBeTruthy()
})

test('the view the model is on is marked as the current one', () => {
  showControls()
  expect(control('Start view').getAttribute('aria-current')).toBe('true')
  expect(control('Aerial photo').getAttribute('aria-current')).toBeNull()
  cleanup()

  showControls({ view: { outlook: 'front', fromAbove: true, atStart: false } })
  expect(control('Aerial photo').getAttribute('aria-current')).toBe('true')
  expect(control('Start view').getAttribute('aria-current')).toBeNull()
  expect(within(lookAround()).getByText('Looking down from above')).toBeTruthy()
})

test('the top view promises an aerial photo only where the building has one', () => {
  showControls({ setting: { kind: 'exterior', frontFacesStreet: true, aerialPhoto: false } })

  expect(control('From above')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Aerial photo' })).toBeNull()
})

test('in a room the top view is plain From above and the controls name no side of a house', () => {
  showControls({ setting: { kind: 'room' }, view: { outlook: 'right', fromAbove: false, atStart: false } })

  expect(control('From above')).toBeTruthy()
  expect(within(lookAround()).queryByText(/^Looking at/)).toBeNull()
})
