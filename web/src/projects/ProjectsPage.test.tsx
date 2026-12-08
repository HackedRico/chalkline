import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Question } from './schemas.ts'
import { apiRefuses, apiResponds, customerView, lateResponsesSettle, openProject, sampleLine, sampleProject, sentEditKey, tabBecomesVisible } from './testing.tsx'

const ROOF = { id: 'l_2', position: 2, title: 'Reshingle the roof', price_cents: 500000 }
const PAINT_QUESTION: Question = {
  id: 'q_1',
  author: 'customer',
  text: 'Is paint included?',
  created_at: '2026-12-05T21:40:00Z',
}

function ShownAddress() {
  const { pathname, search, hash } = useLocation()
  return <p>{`At ${pathname}${search}${hash}`}</p>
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

test('shows each line under its status, with the price the included lines add up to', async () => {
  apiResponds(
    sampleProject({
      lines: [
        sampleLine(),
        sampleLine({
          id: 'l_2',
          position: 2,
          title: 'Garage door trim',
          status: 'excluded',
          price_cents: null,
        }),
      ],
    }),
  )

  await openProject('/p/p_1#key=k_1')

  expect(await screen.findByRole('heading', { name: /In the price/ })).toBeDefined()
  expect(screen.getByRole('heading', { name: /Not in the price/ })).toBeDefined()
  expect(screen.getByRole('button', { name: /^Garage door trim/ })).toBeDefined()
  expect(screen.getByText('Price for the 1 line in the price').parentElement?.textContent).toContain(
    '$450',
  )
})

test('numbers lines in the order the list shows them, on the list and on the model', async () => {
  apiResponds(
    sampleProject({
      lines: [
        sampleLine({ id: 'l_1', position: 1, title: 'Old gutter', status: 'done', price_cents: null }),
        sampleLine({ id: 'l_2', position: 2, title: 'New corner trim' }),
      ],
    }),
  )

  await openProject('/p/p_1#key=k_1')

  expect(
    await screen.findByRole('button', { name: 'Pin: Line 1, In the price: New corner trim' }),
  ).toBeDefined()
  expect(screen.getByRole('button', { name: 'Pin: Line 2, Already done: Old gutter' })).toBeDefined()
})

test('the page loads the project again when the tab comes back into view', async () => {
  apiResponds(customerView(), customerView({ revision: 1, lines: [sampleLine(), sampleLine(ROOF)] }))
  await openProject('/p/p_1')
  expect(await screen.findByRole('button', { name: /^Replace the corner trim/ })).toBeDefined()

  tabBecomesVisible()

  expect(await screen.findByRole('button', { name: /^Reshingle the roof/ })).toBeDefined()
})

test('a refresh sent before a question does not take the question off the page', async () => {
  const fetchMock = apiResponds(customerView())
  let answerRefresh: (response: Response) => void = () => {}
  fetchMock.mockReturnValueOnce(
    new Promise<Response>((resolve) => {
      answerRefresh = resolve
    }),
  )
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify(customerView({ lines: [sampleLine({ questions: [PAINT_QUESTION] })] }))),
  )
  await openProject('/p/p_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))

  tabBecomesVisible()
  await userEvent.type(screen.getByLabelText('Ask about this line'), 'Is paint included?')
  await userEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText('Is paint included?')).toBeDefined()
  answerRefresh(new Response(JSON.stringify(customerView())))
  await lateResponsesSettle()

  expect(screen.getByText('Is paint included?')).toBeDefined()
})

test('a refresh sent before a scope change does not undo the change', async () => {
  const fetchMock = apiResponds(sampleProject({ revision: 1 }))
  let answerRefresh: (response: Response) => void = () => {}
  fetchMock.mockReturnValueOnce(
    new Promise<Response>((resolve) => {
      answerRefresh = resolve
    }),
  )
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify(sampleProject({ revision: 2, lines: [], included_total_cents: 0 }))),
  )
  await openProject('/p/p_1#key=k_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))

  tabBecomesVisible()
  await userEvent.click(screen.getByRole('button', { name: 'Remove' }))
  await userEvent.click(screen.getByRole('button', { name: 'Yes, remove it' }))
  expect(await screen.findByText(/No lines yet/)).toBeDefined()
  answerRefresh(new Response(JSON.stringify(sampleProject({ revision: 1 }))))
  await lateResponsesSettle()

  expect(screen.getByText(/No lines yet/)).toBeDefined()
})

test('a project that opens on a later try shows no save error', async () => {
  const fetchMock = vi.fn()
  apiRefuses(fetchMock, 503, 'The server is busy.')
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(customerView())))
  vi.stubGlobal('fetch', fetchMock)
  await openProject('/p/p_1')
  expect((await screen.findByRole('alert')).textContent).toContain('This job could not be opened.')

  tabBecomesVisible()

  expect(await screen.findByRole('button', { name: 'Agree to this work and price' })).toBeDefined()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.queryByText(/did not save/)).toBeNull()
})

test('the customer cannot change the scope', async () => {
  apiResponds(customerView())
  await openProject('/p/p_1')

  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))

  expect(screen.queryByRole('button', { name: 'Add a line' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Add a room' })).toBeNull()
  expect(screen.queryByRole('link', { name: /contractor/ })).toBeNull()
})

test('a link without the edit key sends none', async () => {
  const fetchMock = apiResponds(customerView())

  await openProject('/p/p_1')

  expect(await screen.findByRole('button', { name: 'Agree to this work and price' })).toBeDefined()
  expect(sentEditKey(fetchMock, 0)).toBeUndefined()
})

test('an old link with the edit key in the query opens with editing and moves the key to the fragment', async () => {
  const fetchMock = apiResponds(sampleProject())
  const { ProjectsPage } = await import('./ProjectsPage.tsx')
  render(
    <MemoryRouter initialEntries={['/p/p_1?key=k_1']}>
      <Routes>
        <Route path="/p/:projectId" element={<><ProjectsPage /><ShownAddress /></>} />
      </Routes>
    </MemoryRouter>,
  )

  expect(await screen.findByRole('button', { name: 'Add a line' })).toBeDefined()
  expect(screen.getByText('At /p/p_1#key=k_1')).toBeDefined()
  expect(sentEditKey(fetchMock, 0)).toBe('k_1')
})

test('a link whose edit key the API does not accept opens view only and says so', async () => {
  apiResponds(customerView())

  await openProject('/p/p_1#key=k_cut_short')

  expect((await screen.findByRole('status')).textContent).toContain('This edit link is not complete')
  expect(screen.queryByRole('button', { name: 'Add a line' })).toBeNull()
})

test('says so when the project cannot be opened', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: 'No project has that id.' }), { status: 404 }),
    ),
  )

  await openProject('/p/p_missing')

  expect((await screen.findByRole('alert')).textContent).toContain('No project has that id.')
})

test('a save the API turns down for its fields shows a sentence, not the request', async () => {
  const fetchMock = apiResponds(customerView())
  apiRefuses(fetchMock, 422, '`text`: String should have at most 2000 characters.')
  await openProject('/p/p_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))

  await userEvent.type(screen.getByLabelText('Ask about this line'), 'Is paint included?')
  await userEvent.click(screen.getByRole('button', { name: 'Send' }))

  const banner = await screen.findByRole('alert')
  expect(banner.textContent).toContain('`text`: String should have at most 2000 characters.')
  expect(banner.textContent).not.toContain('/api/projects')
})

test('a status change that arrives while the customer is typing keeps the question', async () => {
  const nowExcluded = sampleLine({ status: 'excluded', price_cents: null })
  apiResponds(
    customerView(),
    customerView({ revision: 1, lines: [nowExcluded], included_total_cents: 0 }),
  )
  await openProject('/p/p_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))
  await userEvent.type(screen.getByLabelText('Ask about this line'), 'Is paint included?')

  tabBecomesVisible()

  expect(await screen.findByRole('heading', { name: /Not in the price/ })).toBeDefined()
  expect(screen.getByLabelText('Ask about this line')).toHaveProperty('value', 'Is paint included?')
})

test('a status change that arrives while the contractor is editing keeps the edit form', async () => {
  const nowDone = sampleLine({ status: 'done', price_cents: null })
  apiResponds(sampleProject(), sampleProject({ revision: 1, lines: [nowDone], included_total_cents: 0 }))
  await openProject('/p/p_1#key=k_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
  await userEvent.type(screen.getByLabelText('What is the work?'), ', front left')

  tabBecomesVisible()

  expect(await screen.findByRole('heading', { name: /Already done/ })).toBeDefined()
  expect(screen.getByLabelText('What is the work?')).toHaveProperty(
    'value',
    'Replace the corner trim, front left',
  )
  expect(screen.getByLabelText('Price for this line')).toHaveProperty('value', '$450')
})
