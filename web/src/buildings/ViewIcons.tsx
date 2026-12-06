import type { ReactNode } from 'react'

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg className="sv-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true" focusable="false">
      {children}
    </svg>
  )
}

export function TurnLeftIcon() {
  return (
    <Icon>
      <path d="M20 18v-3a7 7 0 0 0-7-7H5" />
      <path d="M9 4L5 8l4 4" />
    </Icon>
  )
}

export function TurnRightIcon() {
  return (
    <Icon>
      <path d="M4 18v-3a7 7 0 0 1 7-7h8" />
      <path d="M15 4l4 4-4 4" />
    </Icon>
  )
}

export function ZoomInIcon() {
  return (
    <Icon>
      <path d="M12 5v14M5 12h14" />
    </Icon>
  )
}

export function ZoomOutIcon() {
  return (
    <Icon>
      <path d="M5 12h14" />
    </Icon>
  )
}

export function FromAboveIcon() {
  return (
    <Icon>
      <path d="M12 2v8" />
      <path d="M8.5 7l3.5 3.5L15.5 7" />
      <path d="M12 14l8 3.5-8 3.5-8-3.5z" />
    </Icon>
  )
}

export function StartViewIcon() {
  return (
    <Icon>
      <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
      <path d="M11 11h2v2h-2z" />
    </Icon>
  )
}
