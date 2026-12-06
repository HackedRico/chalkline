import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { AddRoomDialog } from './AddRoomDialog.tsx'

afterEach(cleanup)

function openDialog() {
  const onAdd = vi.fn().mockResolvedValue(true)
  render(<AddRoomDialog onAdd={onAdd} onClose={() => {}} />)
  return onAdd
}

test('the kind of room is the first thing the dialog asks', () => {
  openDialog()

  const fields = within(screen.getByRole('dialog')).getAllByRole('combobox')
  const kinds = within(screen.getByLabelText('What kind of room?')).getAllByRole('option')

  expect(fields[0]).toBe(screen.getByLabelText('What kind of room?'))
  expect(screen.getByLabelText('What kind of room?').compareDocumentPosition(screen.getByLabelText('Room name'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  expect(kinds.map((kind) => kind.textContent)).toEqual(['Kitchen', 'Bathroom', 'Bedroom', 'Living room', 'Other'])
})

test('choosing a bathroom fills its name and size, and adding sends the kind', async () => {
  const user = userEvent.setup()
  const onAdd = openDialog()

  await user.selectOptions(screen.getByLabelText('What kind of room?'), 'Bathroom')

  expect(screen.getByLabelText('Room name')).toHaveProperty('value', 'Bathroom')
  expect(screen.getByLabelText('Width')).toHaveProperty('value', '5')
  expect(screen.getByLabelText('Depth')).toHaveProperty('value', '8')

  await user.click(screen.getByRole('button', { name: 'Add the room' }))

  expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ name: 'Bathroom', kind: 'bathroom' }))
})

test('a typed name survives a change of kind', async () => {
  const user = userEvent.setup()
  openDialog()

  await user.clear(screen.getByLabelText('Room name'))
  await user.type(screen.getByLabelText('Room name'), 'Galley')
  await user.selectOptions(screen.getByLabelText('What kind of room?'), 'Bedroom')

  expect(screen.getByLabelText('Room name')).toHaveProperty('value', 'Galley')
})
