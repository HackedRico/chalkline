const COMPASS_POINTS = new Set(['N', 'S', 'E', 'W', 'NE', 'NW', 'SE', 'SW'])

function titleCased(word: string): string {
  if (COMPASS_POINTS.has(word)) return word
  return word.charAt(0) + word.slice(1).toLowerCase()
}

export function displayAddress(address: string): string {
  if (address !== address.toUpperCase()) return address
  const parts = address.split(',').map((part) => part.trim())
  const state = parts.at(-2)
  const zip = parts.at(-1)
  const hasStateAndZip =
    parts.length >= 4 && state !== undefined && zip !== undefined && /^\d{5}/.test(zip)
  const street = (hasStateAndZip ? parts.slice(0, -2) : parts).map((part) =>
    part.split(' ').map(titleCased).join(' '),
  )
  return hasStateAndZip ? `${street.join(', ')}, ${state} ${zip}` : street.join(', ')
}
