import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { UnreadablePhoto, shrinkToJpeg } from './shrinkPhoto.ts'
import { apiRefuses, apiResponds, customerView, openProject, sampleLine, samplePhoto, sampleProject, sentInit, tabBecomesVisible } from './testing.tsx'

const PHONE_PHOTO = new File(['a large photo from a phone'], 'IMG_0412.jpg', { type: 'image/jpeg' })
const SHRUNK_PHOTO = new Blob(['the same photo, smaller'], { type: 'image/jpeg' })
const ROT = samplePhoto('ph_rot')
const STAIN = samplePhoto('ph_stain')
const TRIM_PHOTOS = '/api/projects/p_1/lines/l_1/photos'

vi.mock(import('../buildings/index.ts'), async (importOriginal) => ({
  ...(await importOriginal()),
  SpaceViewer: (await import('./testing.tsx')).FakeSpaceViewer,
}))

vi.mock(import('./shrinkPhoto.ts'), async (importOriginal) => ({
  ...(await importOriginal()),
  shrinkToJpeg: vi.fn(),
}))

beforeEach(() => {
  vi.mocked(shrinkToJpeg).mockReset().mockResolvedValue(SHRUNK_PHOTO)
  Element.prototype.scrollIntoView = vi.fn()
  window.localStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

test('a closed line says how many photos it has, and the open line shows them', async () => {
  apiResponds(customerView({ lines: [sampleLine({ photos: [ROT, STAIN] })] }))
  await openProject('/p/p_1')

  const line = await screen.findByRole('button', { name: /^Replace the corner trim/ })
  expect(line.textContent).toContain('2 photos')
  expect(screen.queryByRole('button', { name: /^Photo 1 of 2/ })).toBeNull()
  await userEvent.click(line)

  const first = screen.getByRole('img', { name: 'Photo 1 of 2 for Replace the corner trim' })
  expect(first.getAttribute('src')).toBe(ROT.thumbnail_url)
  expect(screen.getByRole('img', { name: 'Photo 2 of 2 for Replace the corner trim' })).toBeDefined()
  expect(screen.queryByRole('button', { name: 'Add a photo' })).toBeNull()
})

test('a line without photos has no photo mark', async () => {
  apiResponds(customerView())
  await openProject('/p/p_1')

  const line = await screen.findByRole('button', { name: /^Replace the corner trim/ })

  expect(line.textContent).not.toContain('photo')
})

test('the contractor adds a photo, and it is made smaller before it is sent', async () => {
  const fetchMock = apiResponds(sampleProject())
  let apiAnswers: (response: Response) => void = () => {}
  fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => (apiAnswers = resolve)))
  await openProject('/p/p_1#key=k_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))

  await userEvent.upload(screen.getByLabelText('Photo for line 1'), PHONE_PHOTO)

  expect((await screen.findByRole('status')).textContent).toBe('Sending the photo.')
  expect(screen.getByRole('button', { name: 'Add a photo' })).toHaveProperty('disabled', true)
  expect(shrinkToJpeg).toHaveBeenCalledWith(PHONE_PHOTO)
  expect(fetchMock.mock.calls[1]?.[0]).toBe(TRIM_PHOTOS)
  expect(sentInit(fetchMock, 1).body).toBe(SHRUNK_PHOTO)
  expect(sentInit(fetchMock, 1)).toMatchObject({
    method: 'POST',
    headers: { 'Content-Type': 'image/jpeg', 'X-Edit-Key': 'k_1' },
  })

  const withPhoto = sampleProject({ revision: 1, lines: [sampleLine({ photos: [ROT] })] })
  await act(async () => apiAnswers(new Response(JSON.stringify(withPhoto))))

  expect(await screen.findByRole('img', { name: 'Photo for Replace the corner trim' })).toBeDefined()
  expect(screen.queryByRole('status')).toBeNull()
  expect(screen.getByRole('button', { name: 'Add a photo' })).toHaveProperty('disabled', false)
})

test('a photo the API refuses says why beside the line, and only there', async () => {
  const fetchMock = apiResponds(sampleProject())
  apiRefuses(fetchMock, 413, 'This photo is larger than 2 MB. Shrink it, then send it again.')
  await openProject('/p/p_1#key=k_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))

  await userEvent.upload(screen.getByLabelText('Photo for line 1'), PHONE_PHOTO)

  expect((await screen.findByRole('alert')).textContent).toContain(
    'That photo was not added. This photo is larger than 2 MB. Shrink it, then send it again.',
  )
  expect(screen.getAllByRole('alert')).toHaveLength(1)
  expect(screen.getByRole('button', { name: 'Add a photo' })).toHaveProperty('disabled', false)
})

test('a file that is not a photo is never sent', async () => {
  const fetchMock = apiResponds(sampleProject())
  vi.mocked(shrinkToJpeg).mockRejectedValue(
    new UnreadablePhoto('Chalkline could not read that file as a photo. Choose a JPEG or PNG photo.'),
  )
  await openProject('/p/p_1#key=k_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))

  await userEvent.upload(screen.getByLabelText('Photo for line 1'), PHONE_PHOTO)

  expect((await screen.findByRole('alert')).textContent).toContain(
    'That photo was not added. Chalkline could not read that file as a photo.',
  )
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('a photo lost to a dropped connection says to check the connection', async () => {
  const fetchMock = apiResponds(sampleProject())
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  await openProject('/p/p_1#key=k_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))

  await userEvent.upload(screen.getByLabelText('Photo for line 1'), PHONE_PHOTO)

  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain('Check your connection, then add it again.')
  expect(alert.textContent).not.toContain('Failed to fetch')
})

test('a failed photo can be tried again and the message goes away', async () => {
  const fetchMock = apiResponds(sampleProject())
  apiRefuses(fetchMock, 503, 'The server is busy.')
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify(sampleProject({ revision: 1, lines: [sampleLine({ photos: [ROT] })] }))),
  )
  await openProject('/p/p_1#key=k_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))
  await userEvent.upload(screen.getByLabelText('Photo for line 1'), PHONE_PHOTO)
  await screen.findByRole('alert')

  await userEvent.upload(screen.getByLabelText('Photo for line 1'), PHONE_PHOTO)

  expect(await screen.findByRole('img', { name: 'Photo for Replace the corner trim' })).toBeDefined()
  expect(screen.queryByRole('alert')).toBeNull()
})

test('a thumbnail opens the photo large, for the customer too', async () => {
  apiResponds(customerView({ lines: [sampleLine({ photos: [ROT, STAIN] })] }))
  await openProject('/p/p_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))

  await userEvent.click(screen.getByRole('button', { name: /^Photo 2 of 2/ }))

  const large = within(screen.getByRole('dialog', { name: 'Photos for line 1' }))
  expect(large.getByRole('img').getAttribute('src')).toBe(STAIN.url)
  await userEvent.click(large.getByRole('button', { name: 'Next photo' }))
  expect(large.getByRole('img').getAttribute('src')).toBe(ROT.url)
  expect(large.queryByRole('button', { name: 'Remove this photo' })).toBeNull()
})

test('the contractor removes a photo after saying yes', async () => {
  const fetchMock = apiResponds(
    sampleProject({ lines: [sampleLine({ photos: [ROT, STAIN] })] }),
    sampleProject({ revision: 1, lines: [sampleLine({ photos: [STAIN] })] }),
  )
  await openProject('/p/p_1#key=k_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))
  await userEvent.click(screen.getByRole('button', { name: /^Photo 1 of 2/ }))

  await userEvent.click(screen.getByRole('button', { name: 'Remove this photo' }))
  expect(fetchMock).toHaveBeenCalledTimes(1)
  await userEvent.click(screen.getByRole('button', { name: 'Yes, remove the photo' }))

  expect(await screen.findByRole('button', { name: 'Photo for Replace the corner trim' })).toBeDefined()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(fetchMock.mock.calls[1]?.[0]).toBe(`${TRIM_PHOTOS}/ph_rot`)
  expect(sentInit(fetchMock, 1)).toMatchObject({ method: 'DELETE', headers: { 'X-Edit-Key': 'k_1' } })
})

test('a photo the contractor took away closes for the customer who had it open', async () => {
  apiResponds(
    customerView({ lines: [sampleLine({ photos: [ROT] })] }),
    customerView({ revision: 1, lines: [sampleLine()] }),
  )
  await openProject('/p/p_1')
  await userEvent.click(await screen.findByRole('button', { name: /^Replace the corner trim/ }))
  await userEvent.click(screen.getByRole('button', { name: /^Photo for/ }))
  expect(screen.getByRole('dialog', { name: 'Photo for line 1' })).toBeDefined()

  tabBecomesVisible()

  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

test('the printed copy holds the photos of each line', async () => {
  apiResponds(customerView({ lines: [sampleLine({ photos: [ROT, STAIN] })] }))
  await openProject('/p/p_1')
  await screen.findByRole('button', { name: /^Replace the corner trim/ })

  const printed = screen.getAllByRole('img', { hidden: true, name: /for Replace the corner trim$/ })

  expect(printed.map((photo) => photo.getAttribute('src'))).toEqual([ROT.thumbnail_url, STAIN.thumbnail_url])
})
