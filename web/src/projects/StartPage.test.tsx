import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { SpaceViewer } from '../buildings/index.ts'
import { sampleProject } from './sampleProject.ts'
import { StartPage } from './StartPage.tsx'

const viewer = vi.hoisted(() => ({ hasWebGl: true }))

vi.mock(import('../buildings/index.ts'), async (importOriginal) => {
  const FakeSpaceViewer: typeof SpaceViewer = ({ pins, selectedPinId, onSelectPin }) => {
    if (!viewer.hasWebGl) throw new Error('WebGL is not available')
    const selected = pins.find((pin) => pin.id === selectedPinId)
    return (
      <div>
        {pins.map((pin) => (
          <button key={pin.id} type="button" onClick={() => onSelectPin(pin.id)}>
            {`Pin: ${pin.description}`}
          </button>
        ))}
        <p>{selected === undefined ? 'The model shows the whole house' : `The model shows ${selected.description}`}</p>
      </div>
    )
  }
  return { ...(await importOriginal()), SpaceViewer: FakeSpaceViewer }
})

function OpenedLink() {
  const { pathname, search } = useLocation()
  return <p>{`Opened ${pathname}${search}`}</p>
}

function openStartPage() {
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<StartPage />} />
        <Route path="/p/:projectId" element={<OpenedLink />} />
      </Routes>
    </MemoryRouter>,
  )
}

async function fillAndSubmit() {
  await userEvent.type(screen.getByLabelText('Address of the job'), '7400 Baltimore Ave')
  await userEvent.type(screen.getByLabelText('What is the job?'), 'Trim repair')
  await userEvent.click(screen.getByRole('button', { name: 'Build the model' }))
}

beforeEach(() => {
  window.localStorage.clear()
  viewer.hasWebGl = true
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

test('an address and a job title open the new project on its edit link', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ ...sampleProject(), edit_key: 'k_1' }), { status: 201 }),
      ),
  )
  openStartPage()

  await fillAndSubmit()

  expect(await screen.findByText('Opened /p/p_1?key=k_1')).toBeDefined()
})

test('an address no source can match shows what to check', async () => {
  const detail = 'No building matched. Check the street number and city.'
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail }), { status: 422 })),
  )
  openStartPage()

  await fillAndSubmit()

  expect((await screen.findByRole('alert')).textContent).toBe(detail)
  expect(screen.getByRole('button', { name: 'Build the model' })).toBeDefined()
})

test('an address the geocoders cannot pin is built from the building the contractor picks on the photo', async () => {
  const near = { lon: -76.9378, lat: 38.9897, pinpoints: 'street' }
  const detail = 'The address services know Baltimore Avenue but not a building at this street number.'
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ detail, near }), { status: 422 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ ...sampleProject(), edit_key: 'k_1' }), { status: 201 }))
  vi.stubGlobal('fetch', fetchMock)
  openStartPage()

  await fillAndSubmit()
  const dialog = await screen.findByRole('dialog', { name: 'Show Chalkline the building' })
  expect(dialog.textContent).toContain(detail)
  expect(screen.getByRole('button', { name: 'Build the model here' })).toHaveProperty('disabled', true)
  screen.getByRole('application').focus()
  await userEvent.keyboard('{Enter}')
  await userEvent.click(screen.getByRole('button', { name: 'Build the model here' }))

  expect(await screen.findByText('Opened /p/p_1?key=k_1')).toBeDefined()
  const [, sent] = fetchMock.mock.calls[1] as [string, RequestInit]
  expect(JSON.parse(String(sent.body))).toMatchObject({
    address: '7400 Baltimore Ave',
    picked: { lon: near.lon, lat: near.lat },
  })
})

test('an address that is only spaces is not looked up, and the form says what is missing', async () => {
  const fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  openStartPage()

  await userEvent.type(screen.getByLabelText('Address of the job'), '   ')
  await userEvent.type(screen.getByLabelText('What is the job?'), 'Trim repair')
  await userEvent.click(screen.getByRole('button', { name: 'Build the model' }))

  expect(screen.getByRole('alert').textContent).toBe('Type the address of the job.')
  expect(fetchMock).not.toHaveBeenCalled()
})

test('a job title that is only spaces is not sent, and the form says what is missing', async () => {
  const fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  openStartPage()

  await userEvent.type(screen.getByLabelText('Address of the job'), '7400 Baltimore Ave')
  await userEvent.type(screen.getByLabelText('What is the job?'), '   ')
  await userEvent.click(screen.getByRole('button', { name: 'Build the model' }))

  expect(screen.getByRole('alert').textContent).toBe('Say what the job is, such as trim repair.')
  expect(fetchMock).not.toHaveBeenCalled()
})

test('lists the jobs this browser opened before', () => {
  window.localStorage.setItem(
    'chalkline.recentJobs',
    JSON.stringify([
      { id: 'p_9', editKey: 'k_9', title: 'Kitchen remodel', address: '12 MAIN ST, LAUREL, MD, 20707' },
    ]),
  )

  openStartPage()

  expect(screen.getByRole('link', { name: 'Kitchen remodel' }).getAttribute('href')).toBe('/p/p_9?key=k_9')
  expect(screen.getByText('12 Main St, Laurel, MD 20707')).toBeDefined()
})

test('says what it is reading while the model is being built', async () => {
  vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => {})))
  openStartPage()

  await fillAndSubmit()

  expect(screen.getByRole('status').textContent).toContain('This usually takes a few seconds')
  expect(screen.getByRole('button', { name: 'Building the model' })).toHaveProperty('disabled', true)
})

test('the button at the foot of the page puts the cursor in the address box', async () => {
  openStartPage()
  await userEvent.click(screen.getByLabelText('What is the job?'))

  await userEvent.click(screen.getByRole('button', { name: 'Type an address' }))

  expect(document.activeElement).toBe(screen.getByLabelText('Address of the job'))
})

test('picking a line of the sample job turns the model to its pin and shows why it is there', async () => {
  openStartPage()
  const sampleLines = screen.getByRole('list', { name: 'Lines of the sample job' })

  await userEvent.click(within(sampleLines).getByRole('button', { name: /Repaint the front door/ }))

  expect(screen.getByText('The model shows Line 3, In the price: Repaint the front door')).toBeDefined()
  expect(screen.getByText('Two coats, in the same red.')).toBeDefined()
})

test('picking a pin on the sample model marks its line in the list', async () => {
  openStartPage()
  const sampleLines = screen.getByRole('list', { name: 'Lines of the sample job' })

  await userEvent.click(screen.getByRole('button', { name: 'Pin: Line 4, Not in the price: Repaint the whole right wall' }))

  const line = within(sampleLines).getByRole('button', { name: /Repaint the whole right wall/ })
  expect(line.getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByText('It was in the first quote. Taken out to lower the price.')).toBeDefined()
})

test('a browser that cannot draw the model shows a picture of the sample job and the list still works', async () => {
  viewer.hasWebGl = false
  vi.spyOn(console, 'error').mockImplementation(() => {})
  openStartPage()

  expect(screen.getByRole('img', { name: /The sample house as a 3D model/ })).toBeDefined()
  await userEvent.click(screen.getByRole('button', { name: /Repaint the front door/ }))
  expect(screen.getByText('Two coats, in the same red.')).toBeDefined()
})
