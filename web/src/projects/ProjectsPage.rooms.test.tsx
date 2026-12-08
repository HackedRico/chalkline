import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { apiResponds, customerView, goInto, openProject, sampleProject, sampleRoom, sentBody } from './testing.tsx'

vi.mock(import('../buildings/index.ts'), async (importOriginal) => ({
  ...(await importOriginal()),
  SpaceViewer: (await import('./testing.tsx')).FakeSpaceViewer,
}))

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
  window.localStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

test('a room whose name is only spaces is not added, and the form says what is missing', async () => {
  const fetchMock = apiResponds(sampleProject())
  await openProject('/p/p_1#key=k_1')
  await userEvent.click(await screen.findByRole('button', { name: 'Add a room' }))

  await userEvent.clear(screen.getByLabelText('Room name'))
  await userEvent.type(screen.getByLabelText('Room name'), '   ')
  await userEvent.click(screen.getByRole('button', { name: 'Add the kitchen' }))

  expect(screen.getByRole('alert').textContent).toBe('Give the room a name, such as Garage.')
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('closing Add a room puts focus back on the button that opened it', async () => {
  apiResponds(sampleProject())
  await openProject('/p/p_1#key=k_1')
  const addRoom = await screen.findByRole('button', { name: 'Add a room' })

  await userEvent.click(addRoom)
  expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true)
  await userEvent.keyboard('{Escape}')

  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(addRoom)
})

test('a room added with no changes goes where its kind usually is, and the contractor lands in it', async () => {
  const kitchen = sampleRoom({ level: 0, center: [-4.27, -2.17], width_m: 3.6576, depth_m: 3.6576 })
  const fetchMock = apiResponds(sampleProject(), sampleProject({ rooms: [kitchen] }))
  await openProject('/p/p_1#key=k_1')

  await userEvent.click(await screen.findByRole('button', { name: 'Add a room' }))
  await userEvent.click(screen.getByRole('button', { name: 'Add the kitchen' }))

  const bar = await screen.findByRole('navigation', { name: 'Where you are in the building' })
  expect(sentBody(fetchMock, 1)).toMatchObject({ name: 'Kitchen', kind: 'kitchen', level: 0 })
  expect(bar.textContent).toContain('Kitchen')
  expect(bar.textContent).toContain('First floor, back left corner of the house')
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('a customer can walk from the outside into a room and back', async () => {
  apiResponds(customerView({ rooms: [sampleRoom({ level: 1, center: [0, 0] })] }))
  await openProject('/p/p_1')

  await goInto('Kitchen')
  const bar = screen.getByRole('navigation', { name: 'Where you are in the building' })
  expect(bar.textContent).toContain('Second floor, middle of the house')

  await goInto('Outside')
  expect(bar.textContent).toContain('1 room inside')
})

test('the room plan editor stays closed on coming back to the room it was open in', async () => {
  apiResponds(sampleProject({ rooms: [sampleRoom()] }))
  await openProject('/p/p_1#key=k_1')
  await goInto('Kitchen')
  await userEvent.click(screen.getByRole('button', { name: 'Arrange the room' }))
  expect(screen.getByRole('heading', { name: 'Arrange Kitchen' })).toBeDefined()

  await goInto('Outside')
  await goInto('Kitchen')

  expect(screen.queryByRole('heading', { name: 'Arrange Kitchen' })).toBeNull()
})
