import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { apiAnswers, apiRefuses, apiResponds, fakeViewer, sampleProject } from './testing.tsx'
import { StartPage } from './StartPage.tsx'

vi.mock(import('../buildings/index.ts'), async (importOriginal) => ({
  ...(await importOriginal()),
  SpaceViewer: (await import('./testing.tsx')).FakeSpaceViewer,
}))

function OpenedLink() {
  const { pathname, search, hash } = useLocation()
  return <p>{`Opened ${pathname}${search}${hash}`}</p>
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
  fakeViewer.hasWebGl = true
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

test('an address and a job title open the new project on its edit link', async () => {
  apiAnswers(201, { ...sampleProject(), edit_key: 'k_1' })
  openStartPage()

  await fillAndSubmit()

  expect(await screen.findByText('Opened /p/p_1#key=k_1')).toBeDefined()
})

test('an address no source can match shows what to check', async () => {
  const detail = 'No building matched. Check the street number and city.'
  apiAnswers(422, { detail })
  openStartPage()

  await fillAndSubmit()

  expect((await screen.findByRole('alert')).textContent).toBe(detail)
  expect(screen.getByRole('button', { name: 'Build the model' })).toBeDefined()
})

test('an address the geocoders cannot pin is built from the building the contractor picks on the photo', async () => {
  const near = { lon: -76.9378, lat: 38.9897, pinpoints: 'street' }
  const detail = 'The address services know Baltimore Avenue but not a building at this street number.'
  const fetchMock = apiAnswers(201, { ...sampleProject(), edit_key: 'k_1' })
  apiRefuses(fetchMock, 422, detail, { near })
  openStartPage()

  await fillAndSubmit()
  const dialog = await screen.findByRole('dialog', { name: 'Show Chalkline the building' })
  expect(dialog.textContent).toContain(detail)
  expect(screen.getByRole('button', { name: 'Build the model here' })).toHaveProperty('disabled', true)
  const photo = screen.getByRole('application')
  fireEvent.load(photo.querySelector('img') ?? photo)
  photo.focus()
  await userEvent.keyboard('{Enter}')
  await userEvent.click(screen.getByRole('button', { name: 'Build the model here' }))

  expect(await screen.findByText('Opened /p/p_1#key=k_1')).toBeDefined()
  const [, sent] = fetchMock.mock.calls[1] as [string, RequestInit]
  expect(JSON.parse(String(sent.body))).toMatchObject({
    address: '7400 Baltimore Ave',
    picked: { lon: near.lon, lat: near.lat },
  })
})

test('an address that is only spaces is not looked up, and the form says what is missing', async () => {
  const fetchMock = apiResponds()
  openStartPage()

  await userEvent.type(screen.getByLabelText('Address of the job'), '   ')
  await userEvent.type(screen.getByLabelText('What is the job?'), 'Trim repair')
  await userEvent.click(screen.getByRole('button', { name: 'Build the model' }))

  expect(screen.getByRole('alert').textContent).toBe('Type the address of the job.')
  expect(fetchMock).not.toHaveBeenCalled()
})

test('a job title that is only spaces is not sent, and the form says what is missing', async () => {
  const fetchMock = apiResponds()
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

  expect(screen.getByRole('link', { name: 'Kitchen remodel' }).getAttribute('href')).toBe('/p/p_9#key=k_9')
  expect(screen.getByText('12 Main St, Laurel, MD 20707')).toBeDefined()
})

test('a recent job removed from the list is gone from this browser', async () => {
  window.localStorage.setItem(
    'chalkline.recentJobs',
    JSON.stringify([
      { id: 'p_9', editKey: 'k_9', title: 'Kitchen remodel', address: '12 MAIN ST, LAUREL, MD, 20707' },
      { id: 'p_8', editKey: 'k_8', title: 'New roof', address: '14 MAIN ST, LAUREL, MD, 20707' },
    ]),
  )
  openStartPage()

  await userEvent.click(screen.getByRole('button', { name: 'Remove Kitchen remodel from this list' }))

  expect(screen.queryByRole('link', { name: 'Kitchen remodel' })).toBeNull()
  expect(screen.getByRole('link', { name: 'New roof' })).toBeDefined()
  expect(window.localStorage.getItem('chalkline.recentJobs')).not.toContain('k_9')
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
  fakeViewer.hasWebGl = false
  vi.spyOn(console, 'error').mockImplementation(() => {})
  openStartPage()

  expect(screen.getByRole('img', { name: /The sample house as a 3D model/ })).toBeDefined()
  await userEvent.click(screen.getByRole('button', { name: /Repaint the front door/ }))
  expect(screen.getByText('Two coats, in the same red.')).toBeDefined()
})
