import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Placement, SpaceViewer } from '../buildings/index.ts'
import { ProjectsPage } from './ProjectsPage.tsx'
import { sampleLine, sampleProject } from './sampleProject.ts'
import type { Question } from './schemas.ts'

const CLICKED_SPOT = vi.hoisted((): Placement => ({ position: [1, 2, 3], normal: [0, 0, 1] }))
const SCOPE_CHANGED = 'The scope changed while you were reading it. Read it again, then agree.'
const ROOF = { id: 'l_2', position: 2, title: 'Reshingle the roof', price_cents: 500000 }
const PORCH = { id: 'l_2', position: 2, title: 'Paint the porch', price_cents: 30000 }
const PAST_ONE_TOUR_STEP_MS = 3600
const PAINT_QUESTION: Question = {
  id: 'q_1',
  author: 'customer',
  text: 'Is paint included?',
  created_at: '2026-12-05T21:40:00Z',
}

vi.mock(import('../buildings/index.ts'), async (importOriginal) => {
  const FakeSpaceViewer: typeof SpaceViewer = ({ pins, placing, onPlace, onSelectPin }) => (
    <div>
      {pins.map((pin) => (
        <button key={pin.id} type="button" onClick={() => onSelectPin(pin.id)}>
          {`Pin: ${pin.description}`}
        </button>
      ))}
      {placing ? (
        <button type="button" onClick={() => onPlace(CLICKED_SPOT)}>
          Model surface
        </button>
      ) : (
        <button type="button" onClick={() => onSelectPin(null)}>
          Empty space
        </button>
      )}
    </div>
  )
  return { ...(await importOriginal()), SpaceViewer: FakeSpaceViewer }
})

function apiResponds(...bodies: unknown[]) {
  const fetchMock = vi.fn()
  for (const body of bodies) {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body)))
  }
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function apiRefuses(fetchMock: ReturnType<typeof vi.fn>, status: number, detail: unknown) {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ detail }), { status }))
}

function tabBecomesVisible() {
  document.dispatchEvent(new Event('visibilitychange'))
}

function lateResponsesSettle(): Promise<void> {
  return act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)))
}

function sentBody(fetchMock: ReturnType<typeof vi.fn>, call: number): unknown {
  const init: unknown = fetchMock.mock.calls[call]?.[1]
  if (typeof init !== 'object' || init === null || !('body' in init)) return undefined
  return typeof init.body === 'string' ? JSON.parse(init.body) : undefined
}

function sentEditKey(fetchMock: ReturnType<typeof vi.fn>, call: number): unknown {
  const init: unknown = fetchMock.mock.calls[call]?.[1]
  if (typeof init !== 'object' || init === null || !('headers' in init)) return undefined
  const headers: unknown = init.headers
  if (typeof headers !== 'object' || headers === null || !('X-Edit-Key' in headers)) return undefined
  return headers['X-Edit-Key']
}

function customerView(changes: Parameters<typeof sampleProject>[0] = {}) {
  return sampleProject({ can_edit: false, ...changes })
}

function openProject(url: string) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/p/:projectId" element={<ProjectsPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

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

  openProject('/p/p_1?key=k_1')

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

  openProject('/p/p_1?key=k_1')

  expect(
    await screen.findByRole('button', { name: 'Pin: Line 1, In the price: New corner trim' }),
  ).toBeDefined()
  expect(screen.getByRole('button', { name: 'Pin: Line 2, Already done: Old gutter' })).toBeDefined()
})

test('a new line is pinned where the contractor clicks the model', async () => {
  const unpinned = sampleLine({ anchor: null })
  const fetchMock = apiResponds(
    sampleProject({ lines: [], included_total_cents: 0 }),
    sampleProject({ lines: [unpinned] }),
    sampleProject(),
  )
  openProject('/p/p_1?key=k_1')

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

test('clicking a pin shows that line and its reason', async () => {
  apiResponds(customerView())
  openProject('/p/p_1')

  await userEvent.click(await screen.findByRole('button', { name: /^Pin: Line 1/ }))

  expect(screen.getByText('The photo shows rot along the bottom edge.')).toBeDefined()
  expect(screen.getByLabelText('Ask about this line')).toBeDefined()
})

test('a line that failed to save keeps what the contractor typed', async () => {
  const fetchMock = apiResponds(sampleProject({ lines: [], included_total_cents: 0 }))
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify({ detail: 'The server is busy.' }), { status: 503 }),
  )
  openProject('/p/p_1?key=k_1')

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
  openProject('/p/p_1?key=k_1')

  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Remove' }))

  expect(fetchMock).toHaveBeenCalledTimes(1)

  await userEvent.click(screen.getByRole('button', { name: 'Yes, remove it' }))

  expect(await screen.findByText(/No lines yet/)).toBeDefined()
})

test('tells the contractor when a customer question is waiting', async () => {
  const asked = sampleLine({
    questions: [
      { id: 'q_1', author: 'customer', text: 'Is paint included?', created_at: '2026-12-05T21:40:00Z' },
    ],
  })
  apiResponds(sampleProject({ lines: [asked] }))

  openProject('/p/p_1?key=k_1')

  expect(await screen.findByText(/1 question is waiting for your answer/)).toBeDefined()
  expect(screen.getByText('Question waiting')).toBeDefined()
})

test('the customer agrees to the scope and sees the date it was where they are', async () => {
  vi.stubEnv('TZ', 'America/New_York')
  const fetchMock = apiResponds(
    customerView(),
    customerView({ agreed_at: '2026-12-06T00:30:00Z' }),
  )
  openProject('/p/p_1')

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
  openProject('/p/p_1')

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
  openProject('/p/p_1')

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

test('the page loads the project again when the tab comes back into view', async () => {
  apiResponds(customerView(), customerView({ revision: 1, lines: [sampleLine(), sampleLine(ROOF)] }))
  openProject('/p/p_1')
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
  openProject('/p/p_1')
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
  openProject('/p/p_1?key=k_1')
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
  openProject('/p/p_1')
  expect((await screen.findByRole('alert')).textContent).toContain('could not be opened')

  tabBecomesVisible()

  expect(await screen.findByRole('button', { name: 'Agree to this work and price' })).toBeDefined()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.queryByText(/did not save/)).toBeNull()
})

test('the customer cannot change the scope', async () => {
  apiResponds(customerView())
  openProject('/p/p_1')

  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))

  expect(screen.queryByRole('button', { name: 'Add a line' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Add a room' })).toBeNull()
  expect(screen.queryByRole('link', { name: /contractor/ })).toBeNull()
})

test('a link without the edit key sends none', async () => {
  const fetchMock = apiResponds(customerView())

  openProject('/p/p_1')

  expect(await screen.findByRole('button', { name: 'Agree to this work and price' })).toBeDefined()
  expect(sentEditKey(fetchMock, 0)).toBeUndefined()
})

test('a link whose edit key the API does not accept opens view only and says so', async () => {
  apiResponds(customerView())

  openProject('/p/p_1?key=k_cut_short')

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

  openProject('/p/p_missing')

  expect((await screen.findByRole('alert')).textContent).toContain('No project has that id.')
})

test('a line placed by name is added already pinned, with no click on the model', async () => {
  const placed = sampleLine({ anchor: null, place: 'front_left_corner' })
  const fetchMock = apiResponds(
    sampleProject({ lines: [], included_total_cents: 0 }),
    sampleProject({ lines: [placed] }),
  )
  openProject('/p/p_1?key=k_1')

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

  openProject('/p/p_1?key=k_1')

  expect(await screen.findByText('Not pinned')).toBeDefined()
  expect(screen.getByText(/1 line is not pinned to the model yet/)).toBeDefined()
})

test('moving the pin of a line placed by name swaps the place for the clicked spot', async () => {
  const placed = sampleLine({ anchor: null, place: 'front_left_corner' })
  const fetchMock = apiResponds(sampleProject({ lines: [placed] }), sampleProject())
  openProject('/p/p_1?key=k_1')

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
  openProject('/p/p_1?key=k_1')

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
  const kitchen = { id: 'r_1', name: 'Kitchen', kind: 'kitchen' as const, width_m: 4, depth_m: 3, height_m: 2.6 }
  apiResponds(sampleProject({ rooms: [kitchen] }))
  openProject('/p/p_1?key=k_1')

  await userEvent.click(await screen.findByRole('button', { name: 'Kitchen' }))
  await userEvent.click(screen.getByRole('button', { name: 'Add a line' }))

  expect(screen.getByLabelText('What is the work?')).toBeDefined()
  expect(screen.queryByLabelText('Where on the building?')).toBeNull()
  expect(screen.getByRole('button', { name: 'Add, then pin it' })).toBeDefined()
})

test('a place chosen outside is dropped when the contractor walks into a room before adding', async () => {
  const kitchen = { id: 'r_1', name: 'Kitchen', kind: 'kitchen' as const, width_m: 4, depth_m: 3, height_m: 2.6 }
  const inKitchen = sampleLine({ id: 'l_2', position: 2, space: kitchen.id, anchor: null })
  const fetchMock = apiResponds(
    sampleProject({ rooms: [kitchen] }),
    sampleProject({ rooms: [kitchen], lines: [sampleLine(), inKitchen] }),
  )
  openProject('/p/p_1?key=k_1')

  await userEvent.click(await screen.findByRole('button', { name: 'Add a line' }))
  await userEvent.type(screen.getByLabelText('What is the work?'), 'Patch the ceiling')
  await userEvent.selectOptions(screen.getByLabelText('Where on the building?'), 'Roof')
  await userEvent.click(screen.getByRole('button', { name: 'Kitchen' }))
  await userEvent.click(screen.getByRole('button', { name: 'Add, then pin it' }))

  expect(await screen.findByRole('button', { name: 'Model surface' })).toBeDefined()
  expect(sentBody(fetchMock, 1)).toMatchObject({ space: 'r_1', place: null })
})

test('a question that is only spaces is not sent, and the form says what to type', async () => {
  const fetchMock = apiResponds(customerView())
  openProject('/p/p_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))

  await userEvent.type(screen.getByLabelText('Ask about this line'), '   ')
  await userEvent.click(screen.getByRole('button', { name: 'Send' }))

  expect(screen.getByRole('alert').textContent).toBe('Type your question, then send it.')
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('a line whose title is only spaces is not added, and the form says what is missing', async () => {
  const fetchMock = apiResponds(sampleProject({ lines: [], included_total_cents: 0 }))
  openProject('/p/p_1?key=k_1')
  await userEvent.click(await screen.findByRole('button', { name: 'Add a line' }))

  await userEvent.type(screen.getByLabelText('What is the work?'), '   ')
  await userEvent.click(screen.getByRole('button', { name: 'Add, then pin it' }))

  expect(screen.getByRole('alert').textContent).toBe(
    'Say what the work is, such as "Replace the corner trim".',
  )
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('a room whose name is only spaces is not added, and the form says what is missing', async () => {
  const fetchMock = apiResponds(sampleProject())
  openProject('/p/p_1?key=k_1')
  await userEvent.click(await screen.findByRole('button', { name: 'Add a room' }))

  await userEvent.clear(screen.getByLabelText('Room name'))
  await userEvent.type(screen.getByLabelText('Room name'), '   ')
  await userEvent.click(screen.getByRole('button', { name: 'Add the room' }))

  expect(screen.getByRole('alert').textContent).toBe('Give the room a name, such as Garage.')
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('a save the API turns down for its fields shows a sentence, not the request', async () => {
  const fetchMock = apiResponds(customerView())
  apiRefuses(fetchMock, 422, [
    { type: 'string_too_long', loc: ['body', 'text'], msg: 'String should have at most 2000 characters' },
  ])
  openProject('/p/p_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))

  await userEvent.type(screen.getByLabelText('Ask about this line'), 'Is paint included?')
  await userEvent.click(screen.getByRole('button', { name: 'Send' }))

  const banner = await screen.findByRole('alert')
  expect(banner.textContent).toContain('Check text: String should have at most 2000 characters.')
  expect(banner.textContent).not.toContain('/api/projects')
})

test('closing Add a room puts focus back on the button that opened it', async () => {
  apiResponds(sampleProject())
  openProject('/p/p_1?key=k_1')
  const addRoom = await screen.findByRole('button', { name: 'Add a room' })

  await userEvent.click(addRoom)
  expect(document.activeElement).toBe(screen.getByLabelText('What kind of room?'))
  await userEvent.keyboard('{Escape}')

  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(addRoom)
})

test('Shift+Tab in the agree dialog stays in the dialog, and Escape still closes it', async () => {
  apiResponds(customerView())
  openProject('/p/p_1')
  await userEvent.click(
    await screen.findByRole('button', { name: 'Agree to this work and price' }),
  )

  await userEvent.tab({ shift: true })
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Not yet' }))
  await userEvent.keyboard('{Escape}')

  expect(screen.queryByRole('dialog')).toBeNull()
})

test('the walk through stops when the customer starts typing a question', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  apiResponds(customerView({ lines: [sampleLine(), sampleLine(PORCH)] }))
  openProject('/p/p_1')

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
  openProject('/p/p_1?key=k_1')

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
  openProject('/p/p_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))

  await userEvent.type(screen.getByLabelText('Ask about this line'), 'Is paint included?')
  await userEvent.click(screen.getByRole('button', { name: 'Empty space' }))

  expect(screen.getByLabelText('Ask about this line')).toHaveProperty('value', 'Is paint included?')
})

test('a click on empty model leaves an open edit form where it is', async () => {
  apiResponds(sampleProject())
  openProject('/p/p_1?key=k_1')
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
  openProject('/p/p_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))

  await userEvent.click(screen.getByRole('button', { name: 'Empty space' }))

  expect(screen.queryByLabelText('Ask about this line')).toBeNull()
})

test('a question typed on one line is still there after a look at another line', async () => {
  apiResponds(customerView({ lines: [sampleLine(), sampleLine(PORCH)] }))
  openProject('/p/p_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))
  await userEvent.type(screen.getByLabelText('Ask about this line'), 'Is paint included?')

  await userEvent.click(screen.getByRole('button', { name: /^Pin: Line 2/ }))
  expect(screen.getByLabelText('Ask about this line')).toHaveProperty('value', '')
  await userEvent.click(screen.getByRole('button', { name: /^Replace the corner trim/ }))

  expect(screen.getByLabelText('Ask about this line')).toHaveProperty('value', 'Is paint included?')
})

test('a status change that arrives while the customer is typing keeps the question', async () => {
  const nowExcluded = sampleLine({ status: 'excluded', price_cents: null })
  apiResponds(
    customerView(),
    customerView({ revision: 1, lines: [nowExcluded], included_total_cents: 0 }),
  )
  openProject('/p/p_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))
  await userEvent.type(screen.getByLabelText('Ask about this line'), 'Is paint included?')

  tabBecomesVisible()

  expect(await screen.findByRole('heading', { name: /Not in the price/ })).toBeDefined()
  expect(screen.getByLabelText('Ask about this line')).toHaveProperty('value', 'Is paint included?')
})

test('a status change that arrives while the contractor is editing keeps the edit form', async () => {
  const nowDone = sampleLine({ status: 'done', price_cents: null })
  apiResponds(sampleProject(), sampleProject({ revision: 1, lines: [nowDone], included_total_cents: 0 }))
  openProject('/p/p_1?key=k_1')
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

test('a sent question empties the box for the next one', async () => {
  apiResponds(
    customerView(),
    customerView({ lines: [sampleLine({ questions: [PAINT_QUESTION] })] }),
  )
  openProject('/p/p_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))

  await userEvent.type(screen.getByLabelText('Ask about this line'), 'Is paint included?')
  await userEvent.click(screen.getByRole('button', { name: 'Send' }))

  expect(await screen.findByText('Sent. The contractor\'s answer will show up here.')).toBeDefined()
  expect(screen.getByLabelText('Ask about this line')).toHaveProperty('value', '')
})
