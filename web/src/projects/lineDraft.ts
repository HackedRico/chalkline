import type { Place } from '../buildings/index.ts'
import type { LineFields } from './api.ts'
import { formatCents } from './money.ts'
import type { LineStatus } from './schemas.ts'

export type LineDraft = {
  title: string
  reason: string
  status: LineStatus
  price_cents: number | null
  place: Place | null
}

export type LineFormValues = {
  title: string
  reason: string
  status: LineStatus
  price: string
  place: Place | null
}

export const EMPTY_LINE: LineDraft = {
  title: '',
  reason: '',
  status: 'included',
  price_cents: null,
  place: null,
}

export function formValuesOf(draft: LineDraft): LineFormValues {
  return {
    title: draft.title,
    reason: draft.reason,
    status: draft.status,
    price: draft.price_cents === null ? '' : formatCents(draft.price_cents),
    place: draft.place,
  }
}

export function changesToSave(draft: LineDraft): Partial<LineFields> {
  return draft.place === null ? draft : { ...draft, anchor: null }
}
