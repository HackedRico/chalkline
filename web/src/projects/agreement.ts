export function agreedOn(agreedAt: string, readersTimeZone?: string): string {
  return new Date(agreedAt).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    timeZone: readersTimeZone,
  })
}
