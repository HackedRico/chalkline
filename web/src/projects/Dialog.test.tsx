import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode, useState, type ReactNode } from 'react'
import { afterEach, expect, test } from 'vitest'
import { Dialog } from './Dialog.tsx'

function PageWithDialog({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <StrictMode>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      {open && (
        <Dialog title="Sample" onClose={() => setOpen(false)}>
          {children}
        </Dialog>
      )}
    </StrictMode>
  )
}

function focused(): Element | null {
  return document.activeElement
}

afterEach(cleanup)

test('a dialog whose field takes focus gives focus back to the button that opened it', async () => {
  render(
    <PageWithDialog>
      <input aria-label="Room name" autoFocus />
    </PageWithDialog>,
  )
  const opener = screen.getByRole('button', { name: 'Open' })

  await userEvent.click(opener)
  expect(focused()).toBe(screen.getByLabelText('Room name'))
  await userEvent.keyboard('{Escape}')

  expect(screen.queryByRole('dialog')).toBeNull()
  expect(focused()).toBe(opener)
})

test('Shift+Tab in a dialog that just opened goes to its last control, not to the page behind', async () => {
  render(
    <PageWithDialog>
      <button type="button">Not yet</button>
    </PageWithDialog>,
  )

  await userEvent.click(screen.getByRole('button', { name: 'Open' }))
  await userEvent.tab({ shift: true })

  expect(focused()).toBe(screen.getByRole('button', { name: 'Not yet' }))
})

test('Tab from the last control goes to the first, and Shift+Tab goes back', async () => {
  render(
    <PageWithDialog>
      <button type="button">Not yet</button>
    </PageWithDialog>,
  )
  await userEvent.click(screen.getByRole('button', { name: 'Open' }))
  await userEvent.tab()
  await userEvent.tab()
  expect(focused()).toBe(screen.getByRole('button', { name: 'Not yet' }))

  await userEvent.tab()
  expect(focused()).toBe(screen.getByRole('button', { name: 'Close' }))
  await userEvent.tab({ shift: true })

  expect(focused()).toBe(screen.getByRole('button', { name: 'Not yet' }))
})

test('Escape closes the dialog and Tab comes back to it when focus is on the page behind', async () => {
  render(
    <PageWithDialog>
      <button type="button">Not yet</button>
    </PageWithDialog>,
  )
  const opener = screen.getByRole('button', { name: 'Open' })
  await userEvent.click(opener)

  opener.focus()
  await userEvent.tab()
  expect(focused()).toBe(screen.getByRole('button', { name: 'Close' }))
  opener.focus()
  await userEvent.keyboard('{Escape}')

  expect(screen.queryByRole('dialog')).toBeNull()
})
