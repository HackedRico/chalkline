import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { SAMPLE_BUILDINGS } from './fixtures.ts'
import { FloorPlan, type FloorPlanRoom } from './FloorPlan.tsx'
import type { Point2 } from './footprint.ts'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const FOOT_M = 0.3048
const PIXELS_PER_METER = 20
const building = SAMPLE_BUILDINGS[0].building
const twelveFeet = { width_m: 12 * FOOT_M, depth_m: 12 * FOOT_M }
const backLeftCorner: Point2 = [-6.1 + twelveFeet.width_m / 2, -4 + twelveFeet.depth_m / 2]
const pantry: FloorPlanRoom = { id: 'r_1', name: 'Pantry', width_m: 2, depth_m: 2, center: [3, 0] }

function showMovablePlan(start: Point2 = backLeftCorner, rooms: FloorPlanRoom[] = []) {
  const moves: Point2[] = []
  function Placing() {
    const [center, setCenter] = useState(start)
    return (
      <FloorPlan
        building={building}
        level={0}
        rooms={rooms}
        marked={{ ...twelveFeet, name: 'Kitchen', center }}
        onMove={(next) => {
          moves.push(next)
          setCenter(next)
        }}
      />
    )
  }
  render(<Placing />)
  const plan = screen.getByRole('application')
  vi.spyOn(plan, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 14.2 * PIXELS_PER_METER, 12.4 * PIXELS_PER_METER))
  return { plan, moves }
}

function readout(): string {
  return screen.getByRole('status').textContent
}

test('a plan that only shows a room is a picture whose name says the floor, the street side and where the room is', () => {
  render(<FloorPlan building={building} level={1} rooms={[pantry]} marked={{ ...twelveFeet, name: 'Bedroom', center: [20, 20] }} />)

  const plan = screen.getByRole('img', { name: 'Plan of the second floor, with the street at the bottom. Bedroom: Second floor, front right corner of the house.' })

  expect(within(plan).getByText('Street')).toBeDefined()
  expect(within(plan).getByText('Pantry')).toBeDefined()
  expect(within(plan).getByText('Bedroom')).toBeDefined()
  expect(screen.queryByRole('application')).toBeNull()
})

test('a plan the room can move on takes the keyboard and says what the arrow keys do', () => {
  const { plan } = showMovablePlan()

  expect(plan.getAttribute('aria-label')).toBe('Plan of the first floor, with the street at the bottom. Arrow keys move Kitchen.')
  expect(plan.tabIndex).toBe(0)
  expect(readout()).toBe('First floor, back left corner of the house. 2 outside walls, so the sketch gets a window on each.')
})

test('each arrow key moves the room a foot, and with shift five feet', async () => {
  const user = userEvent.setup()
  const { plan, moves } = showMovablePlan([0, 0])

  plan.focus()
  await user.keyboard('{ArrowRight}{ArrowDown}{Shift>}{ArrowLeft}{/Shift}')

  expect(moves).toHaveLength(3)
  expect(moves[0][0]).toBeCloseTo(FOOT_M)
  expect(moves[1][1]).toBeCloseTo(FOOT_M)
  expect(moves[2][0]).toBeCloseTo(FOOT_M - 5 * FOOT_M)
})

test('the words under the plan follow the room as the keyboard moves it', async () => {
  const user = userEvent.setup()
  const { plan } = showMovablePlan()

  plan.focus()
  await user.keyboard('{ArrowRight}{ArrowDown}')

  expect(readout()).toBe('First floor, back left of the house. No outside wall here, so the sketch has no window.')
})

test('a key that is not an arrow leaves the room where it is', async () => {
  const user = userEvent.setup()
  const { plan, moves } = showMovablePlan()

  plan.focus()
  await user.keyboard('a{Enter}')

  expect(moves).toEqual([])
})

test('a press on the plan puts the room there', async () => {
  const user = userEvent.setup()
  const { plan, moves } = showMovablePlan()

  await user.pointer({ target: plan, coords: { clientX: 7.1 * PIXELS_PER_METER, clientY: 5 * PIXELS_PER_METER }, keys: '[MouseLeft]' })

  expect(moves).toHaveLength(1)
  expect(moves[0][0]).toBeCloseTo(0)
  expect(moves[0][1]).toBeCloseTo(0)
  expect(readout()).toContain('First floor, middle of the house.')
})

test('dragging the room moves it by as far as the pointer went', async () => {
  const user = userEvent.setup()
  const { plan, moves } = showMovablePlan()
  const room = plan.querySelector('.plan-marked')
  if (room === null) throw new Error('the plan drew no room to drag')

  await user.pointer([
    { target: room, coords: { clientX: 60, clientY: 60 }, keys: '[MouseLeft>]' },
    { target: room, coords: { clientX: 160, clientY: 100 } },
    { keys: '[/MouseLeft]' },
  ])

  const last = moves[moves.length - 1]
  expect(last[0]).toBeCloseTo(backLeftCorner[0] + 100 / PIXELS_PER_METER)
  expect(last[1]).toBeCloseTo(backLeftCorner[1] + 40 / PIXELS_PER_METER)
})

test('a room dragged past the wall stops inside the house', async () => {
  const user = userEvent.setup()
  const { plan } = showMovablePlan([0, 0])
  const room = plan.querySelector('.plan-marked')
  if (room === null) throw new Error('the plan drew no room to drag')

  await user.pointer([
    { target: room, coords: { clientX: 142, clientY: 100 }, keys: '[MouseLeft>]' },
    { target: room, coords: { clientX: 900, clientY: 900 } },
    { keys: '[/MouseLeft]' },
  ])

  expect(readout()).toContain('First floor, front right corner of the house.')
})

test('the words under the plan say when the room sits on top of another one', () => {
  showMovablePlan([3, 0], [pantry, { ...pantry, id: 'r_2', name: 'Hall', center: [2, 1] }])

  expect(readout()).toContain('It overlaps Pantry and Hall.')
})
