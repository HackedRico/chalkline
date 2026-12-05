import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { NotesPage } from './NotesPage.tsx'

function apiResponds(...bodies: unknown[]) {
  const fetchMock = vi.fn()
  for (const body of bodies) {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body)))
  }
  vi.stubGlobal('fetch', fetchMock)
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('shows the notes the API returns', async () => {
  apiResponds([{ id: 1, text: 'buy milk' }])

  render(<NotesPage />)

  expect(await screen.findByText('buy milk')).toBeDefined()
})

test('adds a submitted note to the list', async () => {
  apiResponds([], { id: 2, text: 'call mom' })
  render(<NotesPage />)

  await userEvent.type(screen.getByLabelText('New note'), 'call mom')
  await userEvent.click(screen.getByRole('button', { name: 'Add' }))

  expect(await screen.findByText('call mom')).toBeDefined()
})

test('shows the failure when the API rejects the request', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 500 })))

  render(<NotesPage />)

  expect((await screen.findByRole('alert')).textContent).toContain('status 500')
})
