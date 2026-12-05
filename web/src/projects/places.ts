import type { Place } from '../buildings/index.ts'
import type { ScopeLine } from './schemas.ts'

export const PLACE_LABELS: Record<Place, string> = {
  front_wall: 'Front wall',
  back_wall: 'Back wall',
  left_wall: 'Left wall',
  right_wall: 'Right wall',
  front_left_corner: 'Front left corner',
  front_right_corner: 'Front right corner',
  back_left_corner: 'Back left corner',
  back_right_corner: 'Back right corner',
  roof: 'Roof',
  front_door: 'Front door',
}

export function isPinned(line: ScopeLine): boolean {
  return line.anchor !== null || line.place !== null
}

export function placeShown(line: ScopeLine): Place | null {
  return line.anchor === null ? line.place : null
}

export function whereInWords(line: ScopeLine, spaceName: string): string {
  const place = placeShown(line)
  if (place !== null) return `${spaceName}, ${PLACE_LABELS[place].toLowerCase()}`
  return isPinned(line) ? spaceName : `${spaceName}, not pinned`
}
