import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { PlaceBar } from './PlaceBar.tsx'
import { sampleProject, sampleRoom } from './sampleProject.ts'
import type { ProjectRoom, Role } from './schemas.ts'

afterEach(cleanup)

const kitchen = sampleRoom({ id: 'r_1', name: 'Kitchen', level: 0, center: [-20, -20] })
const bedroom = sampleRoom({ id: 'r_2', name: 'Bedroom', kind: 'bedroom', level: 1, center: [20, 20] })
const laundry = sampleRoom({ id: 'r_3', name: 'Laundry', kind: 'other', level: -1, center: [0, 0] })
const shed = sampleRoom({ id: 'r_4', name: 'Shed', kind: 'other' })

function showBar(options: { rooms?: ProjectRoom[]; openRoom?: ProjectRoom | null; role?: Role; arrangement?: ReactNode } = {}) {
  const handlers = { onOpenSpace: vi.fn(), onAddRoom: vi.fn(), onRemoveRoom: vi.fn(), onArrange: vi.fn() }
  render(
    <PlaceBar
      building={sampleProject().building}
      rooms={options.rooms ?? [kitchen, bedroom, laundry, shed]}
      openRoom={options.openRoom ?? null}
      role={options.role ?? 'contractor'}
      showPlan
      arrangement={options.arrangement ?? null}
      {...handlers}
    />,
  )
  return handlers
}

function bar() {
  return within(screen.getByRole('navigation', { name: 'Where you are in the building' }))
}

test('outside, the bar says so and how many rooms are inside, and keeps the rooms folded away', () => {
  showBar()

  expect(bar().getByRole('button', { name: /^Looking at/ }).textContent).toBe('Looking atOutside4 rooms insideChange')
  expect(bar().queryByRole('button', { name: 'Kitchen' })).toBeNull()
})

test('adding a room is a button of its own beside the place, and only the contractor has it', () => {
  const handlers = showBar()

  bar().getByRole('button', { name: 'Add a room' }).click()

  expect(handlers.onAddRoom).toHaveBeenCalledTimes(1)
  cleanup()
  showBar({ role: 'customer' })
  expect(bar().queryByRole('button', { name: 'Add a room' })).toBeNull()
})

test('the list of places groups the rooms by floor, from the first floor up, then the basement', async () => {
  const user = userEvent.setup()
  showBar()

  await user.click(bar().getByRole('button', { name: /^Looking at/ }))

  const places = bar().getByRole('group', { name: 'Places in the building' })
  expect(places.textContent).toBe('OutsideYou are hereFirst floorKitchenSecond floorBedroomBasementLaundryFloor not givenShed')
  expect(within(places).getAllByRole('button')).toHaveLength(5)
})

test('choosing a room goes there and folds the list away', async () => {
  const user = userEvent.setup()
  const handlers = showBar()

  await user.click(bar().getByRole('button', { name: /^Looking at/ }))
  await user.click(bar().getByRole('button', { name: 'Bedroom' }))

  expect(handlers.onOpenSpace).toHaveBeenCalledWith('r_2')
  expect(bar().queryByRole('button', { name: 'Kitchen' })).toBeNull()
})

test('in a room, the bar names it, says where in the house it is and draws it on a small plan', () => {
  showBar({ openRoom: kitchen })

  expect(bar().getByRole('button', { name: /^Looking at/ }).textContent).toBe('Looking atKitchenFirst floor, back left corner of the houseChange')
  expect(bar().getByRole('img').getAttribute('aria-label')).toBe(
    'Plan of the first floor, with the street at the bottom. Kitchen: First floor, back left corner of the house.',
  )
})

test('a room that was never placed in the house says so and has no plan', () => {
  showBar({ openRoom: shed })

  expect(bar().getByRole('button', { name: /^Looking at/ }).textContent).toContain('No place in the house given')
  expect(bar().queryByRole('img')).toBeNull()
})

test('in a room, the contractor can open the arrangement, which then takes the place of the small plan', async () => {
  const user = userEvent.setup()
  const handlers = showBar({ openRoom: kitchen })

  await user.click(bar().getByRole('button', { name: 'Arrange the room' }))
  cleanup()
  showBar({ openRoom: kitchen, arrangement: <p>The arrangement</p> })

  expect(handlers.onArrange).toHaveBeenCalledOnce()
  expect(bar().getByText('The arrangement')).toBeTruthy()
  expect(bar().queryByRole('img')).toBeNull()
})

test('the customer cannot arrange a room, and reads that the contractor placed a saved layout', () => {
  showBar({ openRoom: { ...kitchen, layout: { openings: [], fixtures: [] } }, role: 'customer' })

  expect(bar().queryByRole('button', { name: 'Arrange the room' })).toBeNull()
  expect(bar().getByText('The doors, windows and fixtures are where the contractor placed them.')).toBeTruthy()
})

test('the open list marks the room you are in and offers to remove it, to the contractor only', async () => {
  const user = userEvent.setup()
  const handlers = showBar({ openRoom: kitchen })

  await user.click(bar().getByRole('button', { name: /^Looking at/ }))

  expect(bar().getByRole('button', { name: /^Kitchen\s*You are here$/ }).getAttribute('aria-current')).toBe('true')

  await user.click(bar().getByRole('button', { name: 'Remove this room' }))

  expect(handlers.onRemoveRoom).toHaveBeenCalledTimes(1)
  cleanup()
  showBar({ openRoom: kitchen, role: 'customer' })
  await user.click(bar().getByRole('button', { name: /^Looking at/ }))
  expect(bar().queryByRole('button', { name: 'Remove this room' })).toBeNull()
})

test('escape folds the list away and puts the keyboard back on the bar', async () => {
  const user = userEvent.setup()
  showBar()
  const current = bar().getByRole('button', { name: /^Looking at/ })

  await user.click(current)
  await user.keyboard('{Escape}')

  expect(bar().queryByRole('button', { name: 'Kitchen' })).toBeNull()
  expect(document.activeElement).toBe(current)
})

test('ten rooms are all one press away in the list', async () => {
  const user = userEvent.setup()
  const tenRooms = Array.from({ length: 10 }, (_, index) => sampleRoom({ id: `r_${index}`, name: `Room ${index + 1}`, level: index % 2, center: [0, 0] }))
  showBar({ rooms: tenRooms })

  await user.click(bar().getByRole('button', { name: /^Looking at/ }))

  expect(bar().getAllByRole('button', { name: /^Room \d+$/ })).toHaveLength(10)
})

test('a house with no rooms yet has nowhere else to go, so the place is not a button', () => {
  showBar({ rooms: [] })

  expect(bar().queryByRole('button', { name: /^Looking at/ })).toBeNull()
  expect(bar().getByText('No rooms added yet')).toBeDefined()
  expect(bar().getByRole('button', { name: 'Add a room' })).toBeDefined()
})
