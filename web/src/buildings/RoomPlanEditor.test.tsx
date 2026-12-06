import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { RoomPlanEditor } from './RoomPlanEditor.tsx'
import type { Room, RoomLayout } from './schemas.ts'

afterEach(cleanup)

const LAYOUT: RoomLayout = {
  openings: [{ side: 'north', kind: 'door', center: 1, bottom: 0, width: 0.76, height: 2.03 }],
  fixtures: [
    { name: 'tub', side: 'west', span: [0, 1.5] },
    { name: 'toilet', side: 'east', span: [0.2, 0.95] },
  ],
}
const BATHROOM: Room = { id: 'r_1', name: 'Bathroom', kind: 'bathroom', width_m: 3, depth_m: 2.4, height_m: 2.4, setting: null, layout: LAYOUT }

function showEditor(room: Room = BATHROOM) {
  const handlers = { onSave: vi.fn(async () => true), onUseTypical: vi.fn(), onDone: vi.fn() }
  render(<RoomPlanEditor room={room} {...handlers} />)
  return handlers
}

test('every door, window and fixture is a piece named by its wall', () => {
  showEditor()

  expect(screen.getAllByRole('button', { name: /wall$/ }).map((piece) => piece.getAttribute('aria-label'))).toEqual([
    'Tub on the left wall',
    'Toilet on the right wall',
    'Door on the back wall',
  ])
})

test('a room with no saved layout starts from the typical one and cannot go back to it', () => {
  showEditor({ ...BATHROOM, layout: null })

  expect(screen.getByRole('button', { name: 'Tub on the left wall' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Go back to the typical layout' })).toBeNull()
})

test('an arrow key slides the focused piece along its wall and saves', async () => {
  const user = userEvent.setup()
  const { onSave } = showEditor()

  screen.getByRole('button', { name: 'Toilet on the right wall' }).focus()
  await user.keyboard('{ArrowDown}')

  expect(onSave).toHaveBeenCalledWith({ ...LAYOUT, fixtures: [LAYOUT.fixtures[0], { name: 'toilet', side: 'east', span: [expect.closeTo(0.3), expect.closeTo(1.05)] }] })
  expect(await screen.findByText('Moved the toilet.')).toBeTruthy()
})

test('an arrow key across the wall does nothing', async () => {
  const user = userEvent.setup()
  const { onSave } = showEditor()

  screen.getByRole('button', { name: 'Toilet on the right wall' }).focus()
  await user.keyboard('{ArrowLeft}')

  expect(onSave).not.toHaveBeenCalled()
})

test('a chosen piece can be removed', async () => {
  const user = userEvent.setup()
  const { onSave } = showEditor()

  await user.click(screen.getByRole('button', { name: 'Tub on the left wall' }))
  await user.click(screen.getByRole('button', { name: 'Remove the tub' }))

  expect(onSave).toHaveBeenCalledWith({ ...LAYOUT, fixtures: [LAYOUT.fixtures[1]] })
})

test('adding a window puts one on a wall with room and saves', async () => {
  const user = userEvent.setup()
  const { onSave } = showEditor()

  await user.selectOptions(screen.getByRole('combobox', { name: 'Add' }), 'Window')

  expect(onSave).toHaveBeenCalledWith({ ...LAYOUT, openings: [...LAYOUT.openings, expect.objectContaining({ kind: 'window' })] })
})

test('a fixture that fits nowhere says so and saves nothing', async () => {
  const user = userEvent.setup()
  const { onSave } = showEditor({ ...BATHROOM, width_m: 1.2, depth_m: 1.2, layout: { openings: [], fixtures: [] } })

  await user.selectOptions(screen.getByRole('combobox', { name: 'Add' }), 'Bed')

  expect(onSave).not.toHaveBeenCalled()
  expect(screen.getByRole('status').textContent).toBe('No wall has room for a bed.')
})

test('a save that fails says the plan went back', async () => {
  const user = userEvent.setup()
  const { onSave } = showEditor()
  onSave.mockResolvedValue(false)

  screen.getByRole('button', { name: 'Toilet on the right wall' }).focus()
  await user.keyboard('{ArrowDown}')

  expect(await screen.findByText('Not saved. The plan shows the last saved layout.')).toBeTruthy()
})

test('the contractor can go back to the typical layout or close the plan', async () => {
  const user = userEvent.setup()
  const { onUseTypical, onDone } = showEditor()

  await user.click(screen.getByRole('button', { name: 'Go back to the typical layout' }))
  await user.click(screen.getByRole('button', { name: 'Done' }))

  expect(onUseTypical).toHaveBeenCalledOnce()
  expect(onDone).toHaveBeenCalledOnce()
})
