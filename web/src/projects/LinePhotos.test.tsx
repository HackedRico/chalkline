import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { AddPhotoButton, LinePhotos } from './LinePhotos.tsx'
import { NO_UPLOAD, type PhotoUpload } from './photoUpload.ts'
import { sampleLine } from './sampleProject.ts'
import type { ScopeLine } from './schemas.ts'

const BOARD = 'Replace the rotted corner board'

function boardWith(photoCount: number): ScopeLine {
  const photos = Array.from({ length: photoCount }, (_, index) => ({
    id: `ph_${index + 1}`,
    url: `/api/projects/p_1/lines/l_1/photos/ph_${index + 1}.jpg`,
  }))
  return sampleLine({ title: BOARD, photos })
}

type Shown = { line: ScopeLine; canEdit?: boolean; upload?: PhotoUpload }

function showPhotos({ line, canEdit = false, upload = NO_UPLOAD }: Shown) {
  const onOpen = vi.fn()
  const onDismissFailure = vi.fn()
  render(
    <LinePhotos
      line={line}
      canEdit={canEdit}
      upload={upload}
      onOpen={onOpen}
      onDismissFailure={onDismissFailure}
    />,
  )
  return { onOpen, onDismissFailure }
}

function showAddButton(line: ScopeLine, upload: PhotoUpload = NO_UPLOAD) {
  const onAdd = vi.fn()
  render(<AddPhotoButton line={line} number={3} upload={upload} onAdd={onAdd} />)
  return onAdd
}

afterEach(cleanup)

test('each thumbnail says which photo it is and which line it belongs to', () => {
  showPhotos({ line: boardWith(2) })

  expect(screen.getByRole('button', { name: `Photo 1 of 2 for ${BOARD}` })).toBeDefined()
  expect(screen.getByRole('button', { name: `Photo 2 of 2 for ${BOARD}` })).toBeDefined()
})

test('a tap on a thumbnail opens that photo', async () => {
  const { onOpen } = showPhotos({ line: boardWith(2) })

  await userEvent.click(screen.getByRole('button', { name: `Photo 2 of 2 for ${BOARD}` }))

  expect(onOpen).toHaveBeenCalledWith('ph_2')
})

test('a line with no photo shows nothing', () => {
  showPhotos({ line: boardWith(0) })

  expect(screen.queryByRole('img')).toBeNull()
  expect(screen.queryByRole('status')).toBeNull()
})

test('an upload says which step it is on', () => {
  showPhotos({ line: boardWith(0), canEdit: true, upload: { kind: 'shrinking' } })
  expect(screen.getByRole('status').textContent).toBe('Making the photo smaller before it is sent.')
  cleanup()

  showPhotos({ line: boardWith(1), canEdit: true, upload: { kind: 'sending' } })
  expect(screen.getByRole('status').textContent).toBe('Sending the photo.')
})

test('a failed upload says why and can be dismissed', async () => {
  const upload: PhotoUpload = { kind: 'failed', reason: 'Check your connection, then add it again.' }
  const { onDismissFailure } = showPhotos({ line: boardWith(1), canEdit: true, upload })

  expect(screen.getByRole('alert').textContent).toContain(
    'That photo was not added. Check your connection, then add it again.',
  )
  await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }))

  expect(onDismissFailure).toHaveBeenCalled()
})

test('the contractor is told when a line holds as many photos as it can', () => {
  showPhotos({ line: boardWith(6), canEdit: true })

  expect(screen.getByText(/This line has 6 photos, the most a line holds/)).toBeDefined()
})

test('the customer is not told about the photo limit', () => {
  showPhotos({ line: boardWith(6) })

  expect(screen.queryByText(/the most a line holds/)).toBeNull()
})

test('choosing a photo hands the file over', async () => {
  const onAdd = showAddButton(boardWith(0))
  const photo = new File(['rot'], 'rot.jpg', { type: 'image/jpeg' })

  await userEvent.upload(screen.getByLabelText('Photo for line 3'), photo)

  expect(onAdd).toHaveBeenCalledWith(photo)
})

test('the add button waits while a photo is on its way', () => {
  showAddButton(boardWith(1), { kind: 'sending' })

  expect(screen.getByRole('button', { name: 'Add a photo' })).toHaveProperty('disabled', true)
})

test('the add button is off when the line is full', () => {
  showAddButton(boardWith(6))

  expect(screen.getByRole('button', { name: 'Add a photo' })).toHaveProperty('disabled', true)
})
