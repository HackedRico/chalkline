const CENTS_PER_DOLLAR = 100
export const MAX_PRICE_CENTS = 1_000_000_000
const DOLLAR_AMOUNT = /^\$?\s*(\d{1,3}(,\d{3})*|\d+)(\.\d{1,2})?$/

export function formatCents(cents: number): string {
  const hasCents = cents % CENTS_PER_DOLLAR !== 0
  return (cents / CENTS_PER_DOLLAR).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  })
}

export function parseDollars(text: string): number | null {
  const trimmed = text.trim()
  if (!DOLLAR_AMOUNT.test(trimmed)) {
    return null
  }
  const dollars = Number(trimmed.replace(/[$,\s]/g, ''))
  const cents = Math.round(dollars * CENTS_PER_DOLLAR)
  return cents > MAX_PRICE_CENTS ? null : cents
}
