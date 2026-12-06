import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Question } from './schemas.ts'
import { apiRefuses, apiResponds, customerView, openProject, sampleLine, sampleProject, sentBody, tabBecomesVisible } from './testing.tsx'

const SCOPE_CHANGED = 'The scope changed while you were reading it. Read it again, then agree.'
const ROOF = { id: 'l_2', position: 2, title: 'Reshingle the roof', price_cents: 500000 }
const PORCH = { id: 'l_2', position: 2, title: 'Paint the porch', price_cents: 30000 }
const PAINT_QUESTION: Question = {
  id: 'q_1',
  author: 'customer',
  text: 'Is paint included?',
  created_at: '2026-12-05T21:40:00Z',
}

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

test('tells the contractor when a customer question is waiting', async () => {
  const asked = sampleLine({
    questions: [
      { id: 'q_1', author: 'customer', text: 'Is paint included?', created_at: '2026-12-05T21:40:00Z' },
    ],
  })
  apiResponds(sampleProject({ lines: [asked] }))

  await openProject('/p/p_1?key=k_1')

  expect(await screen.findByText(/1 question is waiting for your answer/)).toBeDefined()
  expect(screen.getByText('Question waiting')).toBeDefined()
})

test('the customer agrees to the scope and sees the date it was where they are', async () => {
  vi.stubEnv('TZ', 'America/New_York')
  const fetchMock = apiResponds(
    customerView(),
    customerView({ agreed_at: '2026-12-06T00:30:00Z' }),
  )
  await openProject('/p/p_1')

  await userEvent.click(
    await screen.findByRole('button', { name: 'Agree to this work and price' }),
  )
  const recap = screen.getByRole('dialog', { name: 'Agree to this work and price' })
  expect(recap.textContent).toContain('Replace the corner trim')
  expect(fetchMock).toHaveBeenCalledTimes(1)

  await userEvent.click(screen.getByRole('button', { name: 'I agree to $450' }))

  expect(await screen.findByText('Agreed on December 5')).toBeDefined()
  expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/projects/p_1/agreement')
  expect(sentBody(fetchMock, 1)).toEqual({ revision: 0 })
})

test('a scope that changed while the customer was reading is not agreed to, and the page says why', async () => {
  const withRoof = customerView({
    revision: 4,
    lines: [sampleLine(), sampleLine(ROOF)],
    included_total_cents: 545000,
  })
  const fetchMock = apiResponds(customerView({ revision: 3 }))
  apiRefuses(fetchMock, 409, SCOPE_CHANGED)
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(withRoof)))
  await openProject('/p/p_1')

  await userEvent.click(
    await screen.findByRole('button', { name: 'Agree to this work and price' }),
  )
  await userEvent.click(screen.getByRole('button', { name: 'I agree to $450' }))

  const notice = await screen.findByRole('alert')
  expect(notice.textContent).toContain(SCOPE_CHANGED)
  expect(notice.textContent).not.toContain('did not save')
  expect(sentBody(fetchMock, 1)).toEqual({ revision: 3 })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('button', { name: /^Reshingle the roof/ })).toBeDefined()
  expect(screen.queryByText(/^Agreed on/)).toBeNull()
})

test('the agree dialog keeps the scope it opened on and agrees to that one only', async () => {
  const withRoof = customerView({
    revision: 4,
    lines: [sampleLine(), sampleLine(ROOF)],
    included_total_cents: 545000,
  })
  const fetchMock = apiResponds(customerView({ revision: 3 }), withRoof)
  apiRefuses(fetchMock, 409, SCOPE_CHANGED)
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(withRoof)))
  await openProject('/p/p_1')

  await userEvent.click(
    await screen.findByRole('button', { name: 'Agree to this work and price' }),
  )
  tabBecomesVisible()
  expect(await screen.findByRole('button', { name: /^Reshingle the roof/ })).toBeDefined()
  const recap = screen.getByRole('dialog', { name: 'Agree to this work and price' })
  expect(recap.textContent).not.toContain('Reshingle the roof')
  await userEvent.click(screen.getByRole('button', { name: 'I agree to $450' }))

  expect((await screen.findByRole('alert')).textContent).toContain(SCOPE_CHANGED)
  expect(sentBody(fetchMock, 2)).toEqual({ revision: 3 })
})

test('a question that is only spaces is not sent, and the form says what to type', async () => {
  const fetchMock = apiResponds(customerView())
  await openProject('/p/p_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))

  await userEvent.type(screen.getByLabelText('Ask about this line'), '   ')
  await userEvent.click(screen.getByRole('button', { name: 'Send' }))

  expect(screen.getByRole('alert').textContent).toBe('Type your question, then send it.')
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('Shift+Tab in the agree dialog stays in the dialog, and Escape still closes it', async () => {
  apiResponds(customerView())
  await openProject('/p/p_1')
  await userEvent.click(
    await screen.findByRole('button', { name: 'Agree to this work and price' }),
  )

  await userEvent.tab({ shift: true })
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Not yet' }))
  await userEvent.keyboard('{Escape}')

  expect(screen.queryByRole('dialog')).toBeNull()
})

test('a question typed on one line is still there after a look at another line', async () => {
  apiResponds(customerView({ lines: [sampleLine(), sampleLine(PORCH)] }))
  await openProject('/p/p_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))
  await userEvent.type(screen.getByLabelText('Ask about this line'), 'Is paint included?')

  await userEvent.click(screen.getByRole('button', { name: /^Pin: Line 2/ }))
  expect(screen.getByLabelText('Ask about this line')).toHaveProperty('value', '')
  await userEvent.click(screen.getByRole('button', { name: /^Replace the corner trim/ }))

  expect(screen.getByLabelText('Ask about this line')).toHaveProperty('value', 'Is paint included?')
})

test('a sent question empties the box for the next one', async () => {
  apiResponds(
    customerView(),
    customerView({ lines: [sampleLine({ questions: [PAINT_QUESTION] })] }),
  )
  await openProject('/p/p_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))

  await userEvent.type(screen.getByLabelText('Ask about this line'), 'Is paint included?')
  await userEvent.click(screen.getByRole('button', { name: 'Send' }))

  expect(await screen.findByText('Sent. The contractor\'s answer will show up here.')).toBeDefined()
  expect(screen.getByLabelText('Ask about this line')).toHaveProperty('value', '')
})
