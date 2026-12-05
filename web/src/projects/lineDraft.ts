import type { LineStatus } from './schemas.ts'

export type LineDraft = {
  title: string
  reason: string
  status: LineStatus
  price_cents: number | null
}

export const EMPTY_LINE: LineDraft = {
  title: '',
  reason: '',
  status: 'included',
  price_cents: null,
}
