import type { LineStatus } from './schemas.ts'

export function StatusBadge({ status, label }: { status: LineStatus; label: string }) {
  return (
    <span className={`badge badge-${status}`} aria-hidden="true">
      {label}
    </span>
  )
}
