import { act, cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { apiResponds, customerView, openProject, sampleLine, sampleProject } from './testing.tsx'

const PORCH = { id: 'l_2', position: 2, title: 'Paint the porch', price_cents: 30000 }
const PAST_ONE_TOUR_STEP_MS = 3600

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

test('the walk through stops when the customer starts typing a question', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  apiResponds(customerView({ lines: [sampleLine(), sampleLine(PORCH)] }))
  await openProject('/p/p_1')

  await user.click(await screen.findByRole('button', { name: 'Walk me through it' }))
  await user.type(screen.getByLabelText('Ask about this line'), 'Is paint included?')
  act(() => {
    vi.advanceTimersByTime(PAST_ONE_TOUR_STEP_MS)
  })

  expect(screen.getByLabelText('Ask about this line')).toHaveProperty('value', 'Is paint included?')
  expect(screen.getByRole('button', { name: 'Walk me through it' })).toBeDefined()
})

test('the walk through stops when the contractor opens an edit form', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  apiResponds(sampleProject({ lines: [sampleLine(), sampleLine(PORCH)] }))
  await openProject('/p/p_1#key=k_1')

  await user.click(await screen.findByRole('button', { name: 'Walk me through it' }))
  await user.click(screen.getByRole('button', { name: 'Edit' }))
  await user.type(screen.getByLabelText('What is the work?'), ', front left')
  act(() => {
    vi.advanceTimersByTime(PAST_ONE_TOUR_STEP_MS)
  })

  expect(screen.getByLabelText('What is the work?')).toHaveProperty(
    'value',
    'Replace the corner trim, front left',
  )
  expect(screen.getByRole('button', { name: 'Walk me through it' })).toBeDefined()
})

test('a click on empty model leaves a question being typed where it is', async () => {
  apiResponds(customerView())
  await openProject('/p/p_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))

  await userEvent.type(screen.getByLabelText('Ask about this line'), 'Is paint included?')
  await userEvent.click(screen.getByRole('button', { name: 'Empty space' }))

  expect(screen.getByLabelText('Ask about this line')).toHaveProperty('value', 'Is paint included?')
})

test('a click on empty model leaves an open edit form where it is', async () => {
  apiResponds(sampleProject())
  await openProject('/p/p_1#key=k_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))

  await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
  await userEvent.type(screen.getByLabelText('Why? One plain sentence.'), ' It is soft to the touch.')
  await userEvent.click(screen.getByRole('button', { name: 'Empty space' }))

  expect(screen.getByLabelText('Why? One plain sentence.')).toHaveProperty(
    'value',
    'The photo shows rot along the bottom edge. It is soft to the touch.',
  )
})

test('a click on empty model still closes a line with nothing in progress', async () => {
  apiResponds(customerView())
  await openProject('/p/p_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))

  await userEvent.click(screen.getByRole('button', { name: 'Empty space' }))

  expect(screen.queryByLabelText('Ask about this line')).toBeNull()
})

test('the walk through stops on its own button and moves no further', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  apiResponds(customerView({ lines: [sampleLine(), sampleLine(PORCH)] }))
  await openProject('/p/p_1')

  await user.click(await screen.findByRole('button', { name: 'Walk me through it' }))
  await user.click(screen.getByRole('button', { name: 'Stop the walk through' }))
  act(() => {
    vi.advanceTimersByTime(PAST_ONE_TOUR_STEP_MS)
  })

  expect(screen.getByRole('button', { name: 'Walk me through it' })).toBeDefined()
  expect(screen.getByRole('button', { name: /^Replace the corner trim/ }).getAttribute('aria-expanded')).toBe('true')
})
