import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'

type Props = { title: string; onClose: () => void; children: ReactNode }

const FOCUSABLE = 'a[href], button:not([disabled]), input, textarea, select, [tabindex="0"]'

function keepTabInside(event: KeyboardEvent, dialog: HTMLElement) {
  const stops = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)]
  const first = stops[0]
  const last = stops.at(-1)
  if (first === undefined || last === undefined) return
  const active = document.activeElement
  const outside = !dialog.contains(active)
  const leavesBackward = event.shiftKey && (active === first || active === dialog || outside)
  const leavesForward = !event.shiftKey && (active === last || outside)
  if (!leavesBackward && !leavesForward) return
  event.preventDefault()
  const wrapsTo = leavesBackward ? last : first
  wrapsTo.focus()
}

export function Dialog({ title, onClose, children }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const [opener] = useState(() => document.activeElement)

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog === null) return
    if (!dialog.contains(document.activeElement)) dialog.focus()
    return () => {
      const removedFromPage = !dialog.isConnected
      if (removedFromPage && opener instanceof HTMLElement) opener.focus()
    }
  }, [opener])

  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onClose()
    } else if (event.key === 'Tab' && dialogRef.current !== null) {
      keepTabInside(event, dialogRef.current)
    }
  })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => handleKey(event)
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [])

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="dialog-head">
          <h2>{title}</h2>
          <button type="button" className="button" onClick={onClose}>
            Close
          </button>
        </header>
        {children}
      </div>
    </div>
  )
}
