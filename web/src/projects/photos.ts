import type { LinePhoto } from './schemas.ts'

export const MAX_PHOTOS_PER_LINE = 20

export function photoPlace(index: number, count: number): string {
  return count === 1 ? 'Photo' : `Photo ${index + 1} of ${count}`
}

export function photoAlt(lineTitle: string, index: number, count: number): string {
  return `${photoPlace(index, count)} for ${lineTitle}`
}

export function isFull(photos: LinePhoto[]): boolean {
  return photos.length >= MAX_PHOTOS_PER_LINE
}

export function photoBeside(photos: LinePhoto[], photoId: string, step: 1 | -1): LinePhoto | null {
  const index = photos.findIndex((photo) => photo.id === photoId)
  if (index === -1) return null
  return photos[(index + step + photos.length) % photos.length] ?? null
}
