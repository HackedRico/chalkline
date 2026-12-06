import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { feetToMeters } from '../shared/units.ts'
import { RoomPlanEditor } from './RoomPlanEditor.tsx'
import type { Room, RoomLayout } from './schemas.ts'

afterEach(cleanup)

const FOOT_M = feetToMeters(1)

const LAYOUT: RoomLayout = {
  openings: [{ side: 'north', kind: 'door', center: 1, bottom: 0, width: 0.76, height: 2.03 }],
  fixtures: [
    { name: 'tub', side: 'west', span: [0, 1.5] },
    { name: 'toilet', side: 'east', span: [0.2, 0.95] },
  ],
}
const BATHROOM: Room = { id: 'r_1', name: 'Bathroom', kind: 'bathroom', width_m: 3, depth_m: 2.4, height_m: 2.4, setting: null, layout: LAYOUT }

function showEditor(room: Room = BATHROOM) {
  const handlers = { onSave: vi.fn(async () => true), onUseTypical: vi.fn(async () => true), onDone: vi.fn() }
  const { rerender } = render(<RoomPlanEditor room={room} {...handlers} />)
  return { ...handlers, rerender: (next: Room) => rerender(<RoomPlanEditor room={next} {...handlers} />) }
}

function savingForever(onSave: ReturnType<typeof showEditor>['onSave']) {
  onSave.mockReturnValue(new Promise<boolean>(() => {}))
}

const PIXELS_PER_M = 100

function laidOutAtScale(room: Room) {
  const left = -room.width_m / 2 - 0.45
  const top = -room.depth_m / 2 - 0.45
  const sheet = document.querySelector('.room-plan-sheet')
  vi.spyOn(sheet as Element, 'getBoundingClientRect').mockReturnValue(
    DOMRect.fromRect({ x: 0, y: 0, width: (room.width_m + 0.9) * PIXELS_PER_M, height: (room.depth_m + 0.9) * PIXELS_PER_M }),
  )
  return ([x, z]: [number, number]) => ({ pointerId: 1, clientX: (x - left) * PIXELS_PER_M, clientY: (z - top) * PIXELS_PER_M })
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

test('an arrow key slides the focused item a foot along its wall and saves', async () => {
  const user = userEvent.setup()
  const { onSave } = showEditor()

  screen.getByRole('button', { name: 'Toilet on the right wall' }).focus()
  await user.keyboard('{ArrowDown}')

  expect(onSave).toHaveBeenCalledWith({ ...LAYOUT, fixtures: [LAYOUT.fixtures[0], { name: 'toilet', side: 'east', span: [expect.closeTo(0.2 + FOOT_M), expect.closeTo(0.95 + FOOT_M)] }] })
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
  expect(await screen.findByText('The room is back to its typical layout.')).toBeTruthy()
  expect(onDone).toHaveBeenCalledOnce()
})

test('while a change is saving, Delete, Remove and going back to the typical layout wait for it', async () => {
  const user = userEvent.setup()
  const { onSave, onUseTypical } = showEditor()
  savingForever(onSave)

  screen.getByRole('button', { name: 'Toilet on the right wall' }).focus()
  await user.keyboard('{ArrowDown}')
  await user.keyboard('{Delete}')
  await user.click(screen.getByRole('button', { name: 'Remove the toilet' }))
  await user.click(screen.getByRole('button', { name: 'Go back to the typical layout' }))

  expect(onSave).toHaveBeenCalledOnce()
  expect(onUseTypical).not.toHaveBeenCalled()
})

test('a piece let go where it cannot move saves nothing, even after the room was fetched again', () => {
  const room: Room = { ...BATHROOM, width_m: 2 }
  const { onSave, rerender } = showEditor(room)
  const at = laidOutAtScale(room)
  const tub = screen.getByRole('button', { name: 'Tub on the left wall' })

  fireEvent.pointerDown(tub, at([-0.7, 0.45]))
  rerender({ ...room, layout: structuredClone(LAYOUT) })
  fireEvent.pointerMove(tub, at([0, -1.1]))
  fireEvent.pointerUp(tub, at([0, -1.1]))

  expect(onSave).not.toHaveBeenCalled()
})
