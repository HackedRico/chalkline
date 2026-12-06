import { expect, test } from 'vitest'
import { isFull, photoAlt, photoBeside } from './photos.ts'
import { samplePhoto } from './sampleProject.ts'
import type { LinePhoto } from './schemas.ts'

function photosNamed(...ids: string[]): LinePhoto[] {
  return ids.map(samplePhoto)
}

test('the alt text says which photo it is and which line it belongs to', () => {
  expect(photoAlt('Replace the rotted corner board', 0, 2)).toBe(
    'Photo 1 of 2 for Replace the rotted corner board',
  )
})

test('a single photo is not counted in its alt text', () => {
  expect(photoAlt('Patch the siding', 0, 1)).toBe('Photo for Patch the siding')
})

function photosCounted(count: number): LinePhoto[] {
  return Array.from({ length: count }, (_, index) => samplePhoto(`ph_${index}`))
}

test('a line is full at twenty photos', () => {
  expect(isFull(photosCounted(19))).toBe(false)
  expect(isFull(photosCounted(20))).toBe(true)
})

test('next and previous step through the photos and wrap at the ends', () => {
  const photos = photosNamed('rot', 'stain', 'crack')

  expect(photoBeside(photos, 'rot', 1)?.id).toBe('stain')
  expect(photoBeside(photos, 'crack', 1)?.id).toBe('rot')
  expect(photoBeside(photos, 'rot', -1)?.id).toBe('crack')
})

test('a photo that is no longer on the line has no neighbor', () => {
  expect(photoBeside(photosNamed('rot'), 'removed', 1)).toBeNull()
})
