import type { Span } from '../geometry.ts'
import { roomOpenings, wallFrame, type WallFrame } from '../room.ts'
import type { FixtureName, PlacedFixture, Room } from '../schemas.ts'
import { cabinet } from './cabinets.ts'
import { around, inset, length, middle, part, type Fixture, type FixturePart, type RoomBox } from './parts.ts'
import { claim, exactly, firstSlot, freeSpans, keepClear, placedIn, slotIn, slotOf, type FixtureKind, type Profile, type Slot } from './placement.ts'
import { RUG_THICKNESS_M, rug } from './rug.ts'

type Bed = { width: number; length: number; pillows: number }
type Arrangement = { bed: Bed; nightstands: number }

const QUEEN: Bed = { width: 1.52, length: 2.03, pillows: 2 }
const FULL: Bed = { width: 1.37, length: 1.9, pillows: 2 }
const TWIN: Bed = { width: 0.97, length: 1.9, pillows: 1 }

const ARRANGEMENTS: Arrangement[] = [
  { bed: QUEEN, nightstands: 2 },
  { bed: FULL, nightstands: 2 },
  { bed: QUEEN, nightstands: 1 },
  { bed: FULL, nightstands: 1 },
  { bed: TWIN, nightstands: 1 },
  { bed: QUEEN, nightstands: 0 },
  { bed: FULL, nightstands: 0 },
  { bed: TWIN, nightstands: 0 },
]

const NIGHTSTAND_WIDTH_M = 0.48
const NIGHTSTAND_DEPTH_M = 0.42
const NIGHTSTAND_TOP_M = 0.55
const BESIDE_THE_BED_M = 0.05
const HEADBOARD_TOP_M = 1.12
const HEAD_OF_THE_BED: Profile = { out: [0, 0.46], up: [0, HEADBOARD_TOP_M + 0.03] }
const MATTRESS_TOP_M = 0.55
const CLOSET_WIDTH: Span = [0.85, 1.6]
const CLOSET_CASING_M = 0.075
const CLOSET_DOOR_HEIGHT_M = 2.03
const CLEAR_IN_FRONT_OF_CLOSET_M = 0.5
const WIDEST_SINGLE_CLOSET_DOOR_M = 1.1
const RUG_PAST_THE_BED_M = 0.7
const SAME_WIDTH_M = 0.001

export function planBedroom(room: Room): PlacedFixture[] {
  const taken = keepClear(room)
  const sleeping = sleepingArea(room, taken)
  if (sleeping !== null) {
    taken.push(...claim(sleeping.slot, sleeping.profiles))
  }
  const closetSlot = closetOnAWall(room, taken)
  return [...(sleeping === null ? [] : [placedIn('bed', sleeping.slot)]), ...(closetSlot === null ? [] : [placedIn('closet', closetSlot)])]
}

export const BEDROOM_FIXTURES = {
  bed: {
    label: 'Bed',
    widths: ARRANGEMENTS.map(arrangementWidth),
    profiles: (_room, span) => sleepingProfiles(arrangementFor(length(span))),
    build: (room, slot, layout) => {
      const arrangement = arrangementFor(length(slot.span))
      const sleeping: Sleeping = { slot, arrangement, profiles: sleepingProfiles(arrangement) }
      const closets = layout.filter((placed) => placed.name === 'closet').flatMap((placed) => claim(slotOf(room, placed), [closetProfile(room)]))
      return bedFixtures(sleeping, rugUnderBed(sleeping, [...keepClear(room), ...closets]))
    },
  },
  closet: {
    label: 'Closet',
    widths: [1.2, CLOSET_WIDTH[0]],
    profiles: (room) => [closetProfile(room)],
    build: (room, slot) => [{ name: 'closet door', hidesWith: slot.wall.side, parts: closetDoor(slot, closetDoorHeight(room)) }],
  },
} satisfies Partial<Record<FixtureName, FixtureKind>>

type Sleeping = { slot: Slot; arrangement: Arrangement; profiles: Profile[] }

function sleepingProfiles(arrangement: Arrangement): Profile[] {
  return [{ out: [0, arrangement.bed.length + 0.05], up: [0, MATTRESS_TOP_M + 0.15] }, HEAD_OF_THE_BED]
}

function arrangementFor(width: number): Arrangement {
  const exact = ARRANGEMENTS.find((arrangement) => Math.abs(arrangementWidth(arrangement) - width) < SAME_WIDTH_M)
  const fitting = ARRANGEMENTS.find((arrangement) => arrangementWidth(arrangement) <= width)
  return exact ?? fitting ?? ARRANGEMENTS[ARRANGEMENTS.length - 1]
}

function sleepingArea(room: Room, taken: RoomBox[]): Sleeping | null {
  const door = roomOpenings(room).find((opening) => opening.kind === 'door')
  const north = wallFrame(room, 'north')
  const east = wallFrame(room, 'east')
  const choices = [
    { wall: north, prefer: door === undefined ? north.length / 2 : (door.center - door.width / 2) / 2 },
    { wall: east, prefer: east.length },
  ]
  for (const choice of choices) {
    for (const arrangement of ARRANGEMENTS) {
      const profiles = sleepingProfiles(arrangement)
      const slot = firstSlot([choice], exactly(arrangementWidth(arrangement)), profiles, taken)
      if (slot !== null) {
        return { slot, arrangement, profiles }
      }
    }
  }
  return null
}

function arrangementWidth({ bed, nightstands }: Arrangement): number {
  return bed.width + nightstands * (NIGHTSTAND_WIDTH_M + BESIDE_THE_BED_M)
}

function bedSpan({ slot, arrangement }: Sleeping): Span {
  const from = slot.span[0] + (arrangement.nightstands > 0 ? NIGHTSTAND_WIDTH_M + BESIDE_THE_BED_M : 0)
  return [from, from + arrangement.bed.width]
}

function nightstandSpans(sleeping: Sleeping): Span[] {
  const { slot, arrangement } = sleeping
  const first: Span = [slot.span[0], slot.span[0] + NIGHTSTAND_WIDTH_M]
  const second: Span = [slot.span[1] - NIGHTSTAND_WIDTH_M, slot.span[1]]
  return [first, second].slice(0, arrangement.nightstands)
}

function bedFixtures(sleeping: Sleeping, rug: FixturePart[]): Fixture[] {
  const { wall } = sleeping.slot
  const span = bedSpan(sleeping)
  return [
    ...(rug.length === 0 ? [] : [{ name: 'rug', hidesWith: null, parts: rug }]),
    { name: 'bed', hidesWith: null, parts: bed(wall, span, sleeping.arrangement.bed) },
    { name: 'headboard', hidesWith: wall.side, parts: [part(wall, 'wood', { along: span, out: [0, 0.07], up: [0, HEADBOARD_TOP_M] }, { round: 0.015 })] },
    ...nightstandSpans(sleeping).map((along) => ({ name: 'nightstand', hidesWith: null, parts: nightstand(wall, along) })),
  ]
}

function bed(wall: WallFrame, span: Span, size: Bed): FixturePart[] {
  const foot = size.length
  const mattress = inset(span, 0.03)
  const pillowWidth = length(mattress) / size.pillows
  const legSpots: [number, number][] = [
    [span[0] + 0.06, 0.13],
    [span[1] - 0.06, 0.13],
    [span[0] + 0.06, foot - 0.04],
    [span[1] - 0.06, foot - 0.04],
  ]
  return [
    ...legSpots.map(([along, out]) => part(wall, 'wood', { along: around(along, 0.06), out: around(out, 0.06), up: [0, 0.14] })),
    part(wall, 'wood', { along: span, out: [0.07, foot + 0.03], up: [0.14, 0.3] }, { round: 0.012 }),
    part(wall, 'linen', { along: mattress, out: [0.09, foot], up: [0.3, MATTRESS_TOP_M] }, { round: 0.06 }),
    part(wall, 'duvet', { along: inset(span, 0.004), out: [0.74, foot + 0.02], up: [0.31, MATTRESS_TOP_M + 0.035] }, { round: 0.05 }),
    part(wall, 'linen', { along: inset(span, 0.004), out: [0.62, 0.8], up: [MATTRESS_TOP_M - 0.02, MATTRESS_TOP_M + 0.05] }, { round: 0.03 }),
    ...Array.from({ length: size.pillows }, (_, index) => {
      const pillow: Span = [mattress[0] + index * pillowWidth, mattress[0] + (index + 1) * pillowWidth]
      return part(wall, 'linen', { along: inset(pillow, 0.07), out: [0.13, 0.55], up: [MATTRESS_TOP_M - 0.03, MATTRESS_TOP_M + 0.13] }, { round: 0.065 })
    }),
  ]
}

function nightstand(wall: WallFrame, along: Span): FixturePart[] {
  const center = middle(along)
  const lampAt = NIGHTSTAND_DEPTH_M / 2
  return [
    part(wall, 'shadow', { along: inset(along, 0.03), out: [0.03, NIGHTSTAND_DEPTH_M - 0.05], up: [0, 0.07] }),
    ...cabinet(wall, { along, depth: NIGHTSTAND_DEPTH_M, up: [0.07, NIGHTSTAND_TOP_M], material: 'wood', fronts: 'drawers', pulls: 'top' }),
    part(wall, 'steel', { along: around(center, 0.14), out: around(lampAt, 0.14), up: [NIGHTSTAND_TOP_M, NIGHTSTAND_TOP_M + 0.02] }, { shape: 'cylinder' }),
    part(wall, 'steel', { along: around(center, 0.025), out: around(lampAt, 0.025), up: [NIGHTSTAND_TOP_M + 0.02, NIGHTSTAND_TOP_M + 0.24] }, { shape: 'cylinder' }),
    part(wall, 'lampShade', { along: around(center, 0.27), out: around(lampAt, 0.27), up: [NIGHTSTAND_TOP_M + 0.22, NIGHTSTAND_TOP_M + 0.45] }, { shape: 'cylinder' }),
  ]
}

function rugUnderBed(sleeping: Sleeping, taken: RoomBox[]): FixturePart[] {
  const { wall } = sleeping.slot
  const span = bedSpan(sleeping)
  const out: Span = [0.9, Math.min(sleeping.arrangement.bed.length + RUG_PAST_THE_BED_M, wall.reach - 0.1)]
  const clear = freeSpans(wall, [{ out, up: [0, RUG_THICKNESS_M] }], taken)
  const along = slotIn(clear, [length(span) + 0.3, length(span) + 1], middle(span))
  return along === null || length(out) < 1 ? [] : rug(wall, along, out)
}

function closetDoorHeight(room: Room): number {
  return Math.min(CLOSET_DOOR_HEIGHT_M, room.height_m - 0.25)
}

function closetProfile(room: Room): Profile {
  return { out: [0, CLEAR_IN_FRONT_OF_CLOSET_M], up: [0, closetDoorHeight(room) + CLOSET_CASING_M] }
}

function closetOnAWall(room: Room, taken: RoomBox[]): Slot | null {
  const west = wallFrame(room, 'west')
  const east = wallFrame(room, 'east')
  const south = wallFrame(room, 'south')
  const fromTheCorner = 0.12
  return firstSlot(
    [
      { wall: west, prefer: 0, within: [fromTheCorner, west.length] },
      { wall: east, prefer: east.length, within: [0, east.length - fromTheCorner] },
      { wall: south, prefer: south.length / 2, within: [fromTheCorner, south.length - fromTheCorner] },
    ],
    CLOSET_WIDTH,
    [closetProfile(room)],
    taken,
  )
}

function closetDoor({ wall, span }: Slot, height: number): FixturePart[] {
  const opening = inset(span, CLOSET_CASING_M)
  const leafCount = length(opening) > WIDEST_SINGLE_CLOSET_DOOR_M ? 2 : 1
  const leafWidth = length(opening) / leafCount
  const meetingEdge = leafCount === 2 ? middle(opening) : opening[1]
  const knobSpots = leafCount === 2 ? [meetingEdge - 0.06, meetingEdge + 0.06] : [meetingEdge - 0.07]
  return [
    part(wall, 'trim', { along: [span[0], opening[0]], out: [0, 0.03], up: [0, height + CLOSET_CASING_M] }),
    part(wall, 'trim', { along: [opening[1], span[1]], out: [0, 0.03], up: [0, height + CLOSET_CASING_M] }),
    part(wall, 'trim', { along: opening, out: [0, 0.03], up: [height, height + CLOSET_CASING_M] }),
    part(wall, 'shadow', { along: opening, out: [0, 0.006], up: [0, height] }),
    ...Array.from({ length: leafCount }, (_, index) => {
      const leaf: Span = [opening[0] + index * leafWidth, opening[0] + (index + 1) * leafWidth]
      return part(wall, 'door', { along: inset(leaf, 0.004), out: [0.006, 0.024], up: [0.008, height - 0.004] })
    }),
    ...knobSpots.map((along) => part(wall, 'chrome', { along: around(along, 0.04), out: [0.024, 0.055], up: around(0.98, 0.04) }, { round: 0.018 })),
  ]
}
