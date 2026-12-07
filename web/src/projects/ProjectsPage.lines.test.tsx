import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { CLICKED_SPOT, apiResponds, customerView, goInto, openProject, sampleLine, sampleProject, sampleRoom, sentBody, sentEditKey } from './testing.tsx'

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

test('a new line is pinned where the contractor clicks the model', async () => {
  const unpinned = sampleLine({ anchor: null })
  const fetchMock = apiResponds(
    sampleProject({ lines: [], included_total_cents: 0 }),
    sampleProject({ lines: [unpinned] }),
    sampleProject(),
  )
  await openProject('/p/p_1#key=k_1')

  await userEvent.click(await screen.findByRole('button', { name: 'Add a line' }))
  await userEvent.type(screen.getByLabelText('What is the work?'), 'Replace the corner trim')
  await userEvent.type(screen.getByLabelText('Price for this line'), '450')
  await userEvent.click(screen.getByRole('button', { name: 'Add, then pin it' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Model surface' }))

  expect(await screen.findByRole('button', { name: /^Pin: Line 1/ })).toBeDefined()
  expect(sentBody(fetchMock, 1)).toMatchObject({
    title: 'Replace the corner trim',
    status: 'included',
    price_cents: 45000,
    space: 'exterior',
  })
  expect(sentBody(fetchMock, 2)).toEqual({ anchor: CLICKED_SPOT, space: 'exterior' })
  expect(sentEditKey(fetchMock, 1)).toBe('k_1')
})

test('a price above what the API takes is not sent, and the form says the limit', async () => {
  const fetchMock = apiResponds(sampleProject({ lines: [], included_total_cents: 0 }))
  await openProject('/p/p_1#key=k_1')

  await userEvent.click(await screen.findByRole('button', { name: 'Add a line' }))
  await userEvent.type(screen.getByLabelText('What is the work?'), 'Replace the corner trim')
  await userEvent.type(screen.getByLabelText('Price for this line'), '20,000,000')
  await userEvent.click(screen.getByRole('button', { name: 'Add, then pin it' }))

  expect(screen.getByRole('alert').textContent).toContain('up to $10,000,000')
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('clicking a pin shows that line and its reason', async () => {
  apiResponds(customerView())
  await openProject('/p/p_1')

  await userEvent.click(await screen.findByRole('button', { name: /^Pin: Line 1/ }))

  expect(screen.getByText('The photo shows rot along the bottom edge.')).toBeDefined()
  expect(screen.getByLabelText('Ask about this line')).toBeDefined()
})

test('a line that failed to save keeps what the contractor typed', async () => {
  const fetchMock = apiResponds(sampleProject({ lines: [], included_total_cents: 0 }))
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify({ detail: 'The server is busy.' }), { status: 503 }),
  )
  await openProject('/p/p_1#key=k_1')

  await userEvent.click(await screen.findByRole('button', { name: 'Add a line' }))
  await userEvent.type(screen.getByLabelText('What is the work?'), 'Replace the corner trim')
  await userEvent.click(screen.getByRole('button', { name: 'Add, then pin it' }))

  expect((await screen.findByRole('alert')).textContent).toContain('The server is busy.')
  expect(screen.getByLabelText('What is the work?')).toHaveProperty(
    'value',
    'Replace the corner trim',
  )
})

test('removing a line asks first', async () => {
  const fetchMock = apiResponds(sampleProject(), sampleProject({ lines: [], included_total_cents: 0 }))
  await openProject('/p/p_1#key=k_1')

  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Remove' }))

  expect(fetchMock).toHaveBeenCalledTimes(1)

  await userEvent.click(screen.getByRole('button', { name: 'Yes, remove it' }))

  expect(await screen.findByText(/No lines yet/)).toBeDefined()
})

test('a line placed by name is added already pinned, with no click on the model', async () => {
  const placed = sampleLine({ anchor: null, place: 'front_left_corner' })
  const fetchMock = apiResponds(
    sampleProject({ lines: [], included_total_cents: 0 }),
    sampleProject({ lines: [placed] }),
  )
  await openProject('/p/p_1#key=k_1')

  await userEvent.click(await screen.findByRole('button', { name: 'Add a line' }))
  await userEvent.type(screen.getByLabelText('What is the work?'), 'Replace the corner trim')
  await userEvent.selectOptions(screen.getByLabelText('Where on the building?'), 'Front left corner')
  await userEvent.click(screen.getByRole('button', { name: 'Add the line' }))

  expect(await screen.findByRole('button', { name: /^Pin: Line 1/ })).toBeDefined()
  expect(sentBody(fetchMock, 1)).toMatchObject({
    place: 'front_left_corner',
    anchor: null,
    space: 'exterior',
  })
  expect(screen.queryByRole('button', { name: 'Model surface' })).toBeNull()
  expect(screen.getByRole('button', { name: /^Replace the corner trim/ }).textContent).toContain(
    'Front left corner',
  )
  expect(screen.queryByText('Not pinned')).toBeNull()
  expect(screen.queryByText(/not pinned to the model yet/)).toBeNull()
})

test('a line with no clicked spot and no named place is called out as not pinned', async () => {
  apiResponds(sampleProject({ lines: [sampleLine({ anchor: null })] }))

  await openProject('/p/p_1#key=k_1')

  expect(await screen.findByText('Not pinned')).toBeDefined()
  expect(screen.getByText(/1 line is not pinned to the model yet/)).toBeDefined()
})

test('moving the pin of a line placed by name swaps the place for the clicked spot', async () => {
  const placed = sampleLine({ anchor: null, place: 'front_left_corner' })
  const fetchMock = apiResponds(sampleProject({ lines: [placed] }), sampleProject())
  await openProject('/p/p_1#key=k_1')

  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Move the pin' }))
  await userEvent.click(screen.getByRole('button', { name: 'Model surface' }))

  expect(sentBody(fetchMock, 1)).toEqual({ anchor: CLICKED_SPOT, space: 'exterior' })
  expect(
    (await screen.findByRole('button', { name: /^Replace the corner trim/ })).textContent,
  ).not.toContain('Front left corner')
})

test('editing a line can move its pin to a named place', async () => {
  const fetchMock = apiResponds(
    sampleProject(),
    sampleProject({ lines: [sampleLine({ anchor: null, place: 'roof' })] }),
  )
  await openProject('/p/p_1#key=k_1')

  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
  await userEvent.selectOptions(screen.getByLabelText('Where on the building?'), 'Roof')
  await userEvent.click(screen.getByRole('button', { name: 'Save the line' }))

  expect(
    (await screen.findByRole('button', { name: /^Replace the corner trim/ })).textContent,
  ).toContain('Roof')
  expect(sentBody(fetchMock, 1)).toMatchObject({ place: 'roof', anchor: null })
})

test('a line in a room is pinned by a click, with no place to choose', async () => {
  const kitchen = sampleRoom()
  apiResponds(sampleProject({ rooms: [kitchen] }))
  await openProject('/p/p_1#key=k_1')

  await goInto('Kitchen')
  await userEvent.click(screen.getByRole('button', { name: 'Add a line' }))

  expect(screen.getByLabelText('What is the work?')).toBeDefined()
  expect(screen.queryByLabelText('Where on the building?')).toBeNull()
  expect(screen.getByRole('button', { name: 'Add, then pin it' })).toBeDefined()
})

test('a place chosen outside is dropped when the contractor walks into a room before adding', async () => {
  const kitchen = sampleRoom()
  const inKitchen = sampleLine({ id: 'l_2', position: 2, space: kitchen.id, anchor: null })
  const fetchMock = apiResponds(
    sampleProject({ rooms: [kitchen] }),
    sampleProject({ rooms: [kitchen], lines: [sampleLine(), inKitchen] }),
  )
  await openProject('/p/p_1#key=k_1')

  await userEvent.click(await screen.findByRole('button', { name: 'Add a line' }))
  await userEvent.type(screen.getByLabelText('What is the work?'), 'Patch the ceiling')
  await userEvent.selectOptions(screen.getByLabelText('Where on the building?'), 'Roof')
  await goInto('Kitchen')
  await userEvent.click(screen.getByRole('button', { name: 'Add, then pin it' }))

  expect(await screen.findByRole('button', { name: 'Model surface' })).toBeDefined()
  expect(sentBody(fetchMock, 1)).toMatchObject({ space: 'r_1', place: null })
})

test('a line whose title is only spaces is not added, and the form says what is missing', async () => {
  const fetchMock = apiResponds(sampleProject({ lines: [], included_total_cents: 0 }))
  await openProject('/p/p_1#key=k_1')
  await userEvent.click(await screen.findByRole('button', { name: 'Add a line' }))

  await userEvent.type(screen.getByLabelText('What is the work?'), '   ')
  await userEvent.click(screen.getByRole('button', { name: 'Add, then pin it' }))

  expect(screen.getByRole('alert').textContent).toBe(
    'Say what the work is, such as "Replace the corner trim".',
  )
  expect(fetchMock).toHaveBeenCalledTimes(1)
})
