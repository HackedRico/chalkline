import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { AddRoomDialog } from './AddRoomDialog.tsx'
import type { NewRoom } from './api.ts'
import { sampleProject, sampleRoom } from './sampleProject.ts'
import type { ProjectRoom } from './schemas.ts'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function openDialog(rooms: ProjectRoom[] = []) {
  const onAdd = vi.fn<(room: NewRoom) => Promise<boolean>>().mockResolvedValue(true)
  render(<AddRoomDialog building={sampleProject().building} rooms={rooms} onAdd={onAdd} onClose={() => {}} />)
  return onAdd
}

function question(name: string) {
  return within(screen.getByRole('group', { name }))
}

function whereItIs(): string {
  return screen.getByRole('status').textContent
}

test('the dialog asks what room it is, where it is and how big it is, in that order', () => {
  openDialog()

  const questions = screen.getAllByRole('group').map((group) => group.querySelector('legend')?.textContent)

  expect(questions).toEqual(['1What room is it?', '2Where is it?', '3How big is it?'])
})

test('the kinds of room are choices on the page, not a list to open', () => {
  openDialog()

  const kinds = question('What room is it?').getAllByRole('radio')

  expect(screen.queryByRole('combobox')).toBeNull()
  expect(kinds.map((kind) => kind.closest('label')?.textContent)).toEqual(['Kitchen', 'Bathroom', 'Bedroom', 'Living room', 'Another room'])
})

test('with nothing changed, one press adds a kitchen of a typical size at the back of the first floor', async () => {
  const user = userEvent.setup()
  const onAdd = openDialog()

  await user.click(screen.getByRole('button', { name: 'Add the kitchen' }))

  expect(onAdd).toHaveBeenCalledTimes(1)
  const [room] = onAdd.mock.calls[0]
  expect(room).toMatchObject({ name: 'Kitchen', kind: 'kitchen', level: 0 })
  expect(room.width_m).toBeCloseTo(3.6576)
  expect(room.center[0]).toBeCloseTo(-6.1 + 3.6576 / 2)
  expect(room.center[1]).toBeCloseTo(-4 + 3.6576 / 2)
})

test('choosing a bathroom fills its name, its size and its place, and the button says what it adds', async () => {
  const user = userEvent.setup()
  const onAdd = openDialog()

  await user.click(screen.getByLabelText('Bathroom'))

  expect(screen.getByLabelText('Room name')).toHaveProperty('value', 'Bathroom')
  expect(question('How big is it?').getByText(/5 ft wide, 8 ft deep, 8 ft ceiling/)).toBeDefined()
  expect(whereItIs()).toContain('First floor, back of the house')

  await user.click(screen.getByRole('button', { name: 'Add the bathroom' }))

  expect(onAdd.mock.calls[0][0]).toMatchObject({ name: 'Bathroom', kind: 'bathroom' })
})

test('the floors to choose from are the ones this house has, and the basement', async () => {
  const user = userEvent.setup()
  const onAdd = openDialog()

  const floors = question('Where is it?').getAllByRole('radio')
  await user.click(screen.getByLabelText('Basement'))
  await user.click(screen.getByRole('button', { name: 'Add the kitchen' }))

  expect(floors.map((floor) => floor.closest('label')?.textContent)).toEqual(['Basement', 'First floor', 'Second floor'])
  expect(whereItIs()).toContain('Basement, back left corner of the house')
  expect(onAdd.mock.calls[0][0].level).toBe(-1)
})

test('the plan shows the street, the rooms already on the floor and the new room with its size', () => {
  openDialog([
    sampleRoom({ id: 'r_9', name: 'Pantry', kind: 'other', level: 0, center: [3, 0] }),
    sampleRoom({ id: 'r_8', name: 'Attic', kind: 'other', level: 1, center: [0, 0] }),
  ])

  const plan = within(screen.getByRole('application'))

  expect(plan.getByText('Street')).toBeDefined()
  expect(plan.getByText('Pantry')).toBeDefined()
  expect(plan.queryByText('Attic')).toBeNull()
  expect(plan.getByText('12 by 12 ft')).toBeDefined()
})

test('the arrow keys move the room on the plan and the words under it say where it is now', async () => {
  const user = userEvent.setup()
  const onAdd = openDialog()

  screen.getByRole('application').focus()
  await user.keyboard('{ArrowRight}{ArrowRight}{ArrowDown}')

  expect(whereItIs()).toContain('First floor, back left of the house')
  expect(whereItIs()).toContain('No outside wall here')

  await user.click(screen.getByRole('button', { name: 'Add the kitchen' }))

  const [room] = onAdd.mock.calls[0]
  expect(room.center[0]).toBeCloseTo(-6.1 + 3.6576 / 2 + 2 * 0.3048)
  expect(room.center[1]).toBeCloseTo(-4 + 3.6576 / 2 + 0.3048)
})

test('a click or a tap on the plan puts the room there', async () => {
  const user = userEvent.setup()
  const onAdd = openDialog()
  const plan = screen.getByRole('application')
  vi.spyOn(plan, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 284, 248))

  await user.pointer({ target: plan, coords: { clientX: 142, clientY: 100 }, keys: '[MouseLeft]' })

  expect(whereItIs()).toContain('First floor, middle of the house')

  await user.click(screen.getByRole('button', { name: 'Add the kitchen' }))

  const [room] = onAdd.mock.calls[0]
  expect(room.center[0]).toBeCloseTo(0, 1)
  expect(room.center[1]).toBeCloseTo(0, 1)
})

test('a name of only spaces does not add the room and says what to type', async () => {
  const user = userEvent.setup()
  const onAdd = openDialog()

  await user.click(screen.getByLabelText('Another room'))
  await user.type(screen.getByLabelText('Room name'), '   ')
  await user.click(screen.getByRole('button', { name: 'Add the room' }))

  expect(onAdd).not.toHaveBeenCalled()
  expect(screen.getByRole('alert').textContent).toBe('Give the room a name, such as Garage.')

  await user.type(screen.getByLabelText('Room name'), 'Garage')
  await user.click(screen.getByRole('button', { name: 'Add Garage' }))

  expect(onAdd.mock.calls[0][0]).toMatchObject({ name: 'Garage', kind: 'other' })
})

test('the sizes stay out of the way until the contractor asks to change them', async () => {
  const user = userEvent.setup()
  openDialog()

  expect(screen.queryByLabelText('Width, in feet')).toBeNull()

  await user.click(screen.getByRole('button', { name: 'Change the size' }))
  await user.clear(screen.getByLabelText('Width, in feet'))
  await user.type(screen.getByLabelText('Width, in feet'), '20')

  expect(within(screen.getByRole('application')).getByText('20 by 12 ft')).toBeDefined()
})

test('a room bigger than the house is not added and the form says how big the house is', async () => {
  const user = userEvent.setup()
  const onAdd = openDialog()

  await user.click(screen.getByRole('button', { name: 'Change the size' }))
  await user.clear(screen.getByLabelText('Depth, in feet'))
  await user.type(screen.getByLabelText('Depth, in feet'), '30')
  await user.click(screen.getByRole('button', { name: 'Add the kitchen' }))

  expect(onAdd).not.toHaveBeenCalled()
  expect(screen.getByRole('alert').textContent).toContain('26 ft from front to back. Make the room smaller.')
})

test('a size that is not a number of feet is not added, and the keyboard lands on the field to fix', async () => {
  const user = userEvent.setup()
  const onAdd = openDialog()

  await user.click(screen.getByRole('button', { name: 'Change the size' }))
  await user.clear(screen.getByLabelText('Depth, in feet'))
  await user.click(screen.getByRole('button', { name: 'Add the kitchen' }))

  expect(onAdd).not.toHaveBeenCalled()
  expect(screen.getByRole('alert').textContent).toBe('Depth needs a number from 3 to 200, in feet.')
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Depth, in feet')))
})

test('a typed name survives a change of kind', async () => {
  const user = userEvent.setup()
  openDialog()

  await user.clear(screen.getByLabelText('Room name'))
  await user.type(screen.getByLabelText('Room name'), 'Galley')
  await user.click(screen.getByLabelText('Bedroom'))

  expect(screen.getByLabelText('Room name')).toHaveProperty('value', 'Galley')
  expect(screen.getByRole('button', { name: 'Add Galley' })).toBeDefined()
})
