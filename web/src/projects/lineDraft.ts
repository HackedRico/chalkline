import type { Place } from '../buildings/index.ts'
import type { LineFields } from './api.ts'
import type { LineStatus } from './schemas.ts'

export type LineDraft = {
  title: string
  reason: string
  status: LineStatus
  price_cents: number | null
  place: Place | null
}

export const EMPTY_LINE: LineDraft = {
  title: '',
  reason: '',
  status: 'included',
  price_cents: null,
  place: null,
}

export function changesToSave(draft: LineDraft): Partial<LineFields> {
  return draft.place === null ? draft : { ...draft, anchor: null }
}
