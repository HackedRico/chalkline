import { clamp, type Span } from '../geometry.ts'
import { roomOpenings, wallFrame, type RoomOpening, type WallFrame } from '../room.ts'
import type { FixtureName, PlacedFixture, Room } from '../schemas.ts'
import { length, spansOverlap, toRoomBox, toWallBox, type Fixture, type RoomBox, type WallBox } from './parts.ts'

export type Profile = { out: Span; up: Span }
export type Slot = { wall: WallFrame; span: Span }
export type SlotChoice = { wall: WallFrame; prefer: number; within?: Span }
export type FixtureKind = {
  label: string
  widths: readonly number[]
  profiles: (room: Room, span: Span) => Profile[]
  build: (room: Room, slot: Slot, layout: readonly PlacedFixture[]) => Fixture[]
}

const DOOR_SIDE_CLEARANCE_M = 0.08
const DOOR_SWING_MARGIN_M = 0.05
const WINDOW_TRIM_M = 0.1
const CLEAR_IN_FRONT_OF_WINDOW_M = 0.6
export const FITS_M = 1e-6

export function exactly(width: number): Span {
  return [width, width]
}

export function slotOf(room: Room, placed: PlacedFixture): Slot {
  return { wall: wallFrame(room, placed.side), span: placed.span }
}

export function placedIn(name: FixtureName, { wall, span }: Slot): PlacedFixture {
  return { name, side: wall.side, span: [span[0], span[1]] }
}

export function keepClear(room: Room): RoomBox[] {
  return roomOpenings(room).map((opening) => toRoomBox(wallFrame(room, opening.side), clearance(opening)))
}

export function clearance(opening: RoomOpening): WallBox {
  return opening.kind === 'door' ? doorSwing(opening) : windowView(opening)
}

function doorSwing(door: RoomOpening): WallBox {
  const half = door.width / 2 + DOOR_SIDE_CLEARANCE_M
  return {
    along: [door.center - half, door.center + half],
    out: [0, door.width + DOOR_SWING_MARGIN_M],
    up: [0, door.bottom + door.height + WINDOW_TRIM_M],
  }
}

function windowView(window: RoomOpening): WallBox {
  const half = window.width / 2 + WINDOW_TRIM_M
  return {
    along: [window.center - half, window.center + half],
    out: [0, CLEAR_IN_FRONT_OF_WINDOW_M],
    up: [window.bottom - WINDOW_TRIM_M, window.bottom + window.height + WINDOW_TRIM_M],
  }
}

export function freeSpans(wall: WallFrame, profiles: Profile[], taken: RoomBox[], within: Span = [0, wall.length]): Span[] {
  if (profiles.some((profile) => profile.out[1] > wall.reach || profile.up[1] > wall.height)) {
    return []
  }
  const blocked = taken
    .map((box) => toWallBox(wall, box))
    .filter((box) => profiles.some((profile) => spansOverlap(profile.out, box.out) && spansOverlap(profile.up, box.up)))
    .map((box) => box.along)
  return without([Math.max(within[0], 0), Math.min(within[1], wall.length)], blocked)
}

export function slotIn(spans: Span[], widths: Span, prefer: number): [number, number] | null {
  const [narrowest, widest] = widths
  const choices = spans
    .filter((span) => length(span) >= narrowest - FITS_M)
    .map((span) => {
      const size = Math.min(widest, length(span))
      const center = clamp(prefer, span[0] + size / 2, span[1] - size / 2)
      const slot: [number, number] = [center - size / 2, center + size / 2]
      return { slot, miss: Math.abs(center - prefer), size }
    })
    .sort((first, second) => first.miss - second.miss || second.size - first.size)
  return choices.length === 0 ? null : choices[0].slot
}

export function firstSlot(choices: SlotChoice[], widths: Span, profiles: Profile[], taken: RoomBox[]): Slot | null {
  for (const { wall, prefer, within } of choices) {
    const span = slotIn(freeSpans(wall, profiles, taken, within), widths, prefer)
    if (span !== null) {
      return { wall, span }
    }
  }
  return null
}

export function claim(slot: Slot, profiles: Profile[]): RoomBox[] {
  return profiles.map((profile) => toRoomBox(slot.wall, { along: slot.span, ...profile }))
}

export function without(span: Span, holes: Span[]): Span[] {
  const sorted = [...holes].sort((first, second) => first[0] - second[0])
  const pieces: Span[] = []
  let cursor = span[0]
  for (const [from, to] of sorted) {
    if (from > cursor) {
      pieces.push([cursor, Math.min(from, span[1])])
    }
    cursor = Math.max(cursor, to)
  }
  pieces.push([cursor, span[1]])
  return pieces.filter((piece) => length(piece) > FITS_M)
}
