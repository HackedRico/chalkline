import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { PhotoDialog } from './PhotoDialog.tsx'
import { sampleLine } from './sampleProject.ts'
import type { LinePhoto, ScopeLine } from './schemas.ts'

const BOARD = 'Replace the rotted corner board'

function photosNamed(...ids: string[]): LinePhoto[] {
  return ids.map((id) => ({ id, url: `/api/projects/p_1/lines/l_1/photos/${id}.jpg` }))
}

function boardWith(...ids: string[]): ScopeLine {
  return sampleLine({ title: BOARD, photos: photosNamed(...ids) })
}

type Options = { line: ScopeLine; canEdit?: boolean; onRemove?: (photoId: string) => Promise<boolean> }

function OpenPhoto({ line, canEdit = false, onRemove = () => Promise.resolve(true) }: Options) {
  const [photoId, setPhotoId] = useState(line.photos[0]?.id ?? '')
  return (
    <PhotoDialog
      line={line}
      number={3}
      photoId={photoId}
      canEdit={canEdit}
      onShow={setPhotoId}
      onRemove={onRemove}
      onClose={() => {}}
    />
  )
}

function shownPhoto(): string | null {
  return screen.getByRole('img').getAttribute('src')
}

afterEach(cleanup)

test('the large view names the line and says which photo of how many it shows', () => {
  render(<OpenPhoto line={boardWith('ph_rot', 'ph_stain')} />)

  const dialog = screen.getByRole('dialog', { name: 'Photos for line 3' })
  expect(screen.getByRole('img', { name: `Photo 1 of 2 for ${BOARD}` })).toBeDefined()
  expect(dialog.textContent).toContain(BOARD)
  expect(dialog.textContent).toContain('Photo 1 of 2')
})

test('next and previous step through the photos and wrap at the ends', async () => {
  render(<OpenPhoto line={boardWith('ph_rot', 'ph_stain', 'ph_crack')} />)

  await userEvent.click(screen.getByRole('button', { name: 'Next photo' }))
  expect(shownPhoto()).toContain('ph_stain')
  expect(screen.getByRole('img', { name: `Photo 2 of 3 for ${BOARD}` })).toBeDefined()

  await userEvent.click(screen.getByRole('button', { name: 'Previous photo' }))
  await userEvent.click(screen.getByRole('button', { name: 'Previous photo' }))
  expect(shownPhoto()).toContain('ph_crack')
})

test('the arrow keys step through the photos', async () => {
  render(<OpenPhoto line={boardWith('ph_rot', 'ph_stain')} />)

  await userEvent.keyboard('{ArrowRight}')
  expect(shownPhoto()).toContain('ph_stain')
  await userEvent.keyboard('{ArrowLeft}')

  expect(shownPhoto()).toContain('ph_rot')
})

test('a line with one photo shows it without next and previous', () => {
  render(<OpenPhoto line={boardWith('ph_rot')} />)

  expect(screen.getByRole('dialog', { name: 'Photo for line 3' })).toBeDefined()
  expect(screen.getByRole('img', { name: `Photo for ${BOARD}` })).toBeDefined()
  expect(screen.queryByRole('button', { name: 'Next photo' })).toBeNull()
})

test('the customer cannot remove a photo', () => {
  render(<OpenPhoto line={boardWith('ph_rot', 'ph_stain')} />)

  expect(screen.queryByRole('button', { name: 'Remove this photo' })).toBeNull()
})

test('removing a photo asks first and names the photo and its line', async () => {
  const onRemove = vi.fn().mockResolvedValue(true)
  render(<OpenPhoto line={boardWith('ph_rot', 'ph_stain')} canEdit onRemove={onRemove} />)
  await userEvent.click(screen.getByRole('button', { name: 'Next photo' }))

  await userEvent.click(screen.getByRole('button', { name: 'Remove this photo' }))

  expect(screen.getByText(`Remove photo 2 of 2 from line 3, ${BOARD}?`, { exact: false })).toBeDefined()
  expect(onRemove).not.toHaveBeenCalled()

  await userEvent.click(screen.getByRole('button', { name: 'Yes, remove the photo' }))

  expect(onRemove).toHaveBeenCalledWith('ph_stain')
})

test('keeping the photo goes back to the view without removing it', async () => {
  const onRemove = vi.fn().mockResolvedValue(true)
  render(<OpenPhoto line={boardWith('ph_rot')} canEdit onRemove={onRemove} />)

  await userEvent.click(screen.getByRole('button', { name: 'Remove this photo' }))
  expect(screen.getByText(`Remove the photo from line 3, ${BOARD}?`, { exact: false })).toBeDefined()
  await userEvent.click(screen.getByRole('button', { name: 'Keep it' }))

  expect(screen.getByRole('button', { name: 'Remove this photo' })).toBeDefined()
  expect(onRemove).not.toHaveBeenCalled()
})

test('the question about removing a photo is answered from the keyboard, and Enter keeps the photo', async () => {
  const onRemove = vi.fn().mockResolvedValue(true)
  render(<OpenPhoto line={boardWith('ph_rot')} canEdit onRemove={onRemove} />)
  await userEvent.click(screen.getByRole('button', { name: 'Remove this photo' }))

  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Keep it' }))
  await userEvent.keyboard('{Enter}')

  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Remove this photo' }))
  expect(onRemove).not.toHaveBeenCalled()
})

test('a look at the next photo moves the question about removing to that photo', async () => {
  const onRemove = vi.fn().mockResolvedValue(true)
  render(<OpenPhoto line={boardWith('ph_rot', 'ph_stain')} canEdit onRemove={onRemove} />)
  await userEvent.click(screen.getByRole('button', { name: 'Remove this photo' }))

  await userEvent.keyboard('{ArrowRight}')
  expect(screen.getByText(`Remove photo 2 of 2 from line 3, ${BOARD}?`, { exact: false })).toBeDefined()
  await userEvent.click(screen.getByRole('button', { name: 'Yes, remove the photo' }))

  expect(onRemove).toHaveBeenCalledWith('ph_stain')
})
