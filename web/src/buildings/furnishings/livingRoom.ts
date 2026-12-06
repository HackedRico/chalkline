import { roomOpenings, wallFrame, type RoomWallSide, type WallFrame } from '../room.ts'
import type { FixtureName, PlacedFixture, Room } from '../schemas.ts'
import { cabinet } from './cabinets.ts'
import { around, inset, length, middle, part, type Box, type Fixture, type FixturePart, type Span } from './parts.ts'
import { claim, exactly, firstSlot, freeSpans, keepClear, placedIn, slotIn, slotOf, type FixtureKind, type Profile, type Slot, type Width } from './placement.ts'
import { RUG_THICKNESS_M, rug } from './rug.ts'

const SOFA_DEPTH_M = 0.96
const SOFA: Profile = { out: [0, SOFA_DEPTH_M], up: [0, 0.79] }
const SOFA_WIDTH: Width = { min: 1.4, max: 2.3 }
const SOFA_ARM_M = 0.17
const WIDEST_TWO_SEAT_M = 1.5
const RUG_STARTS_UNDER_SOFA_M = 0.55
const RUG_DEPTH: Width = { min: 1.2, max: 2.4 }
const CONSOLE_DEPTH_M = 0.45
const CONSOLE_TOP_M = 0.54
const CONSOLE: Profile = { out: [0, CONSOLE_DEPTH_M + 0.03], up: [0, CONSOLE_TOP_M + 0.02] }
const WALKWAY_M = 0.75
const TABLE_DEPTH_M = 0.56
const TABLE_FROM_SOFA_M = 0.38
const TABLE_TOP_M = 0.4

const OPPOSITE: Record<RoomWallSide, RoomWallSide> = { north: 'south', south: 'north', east: 'west', west: 'east' }

export function planLivingRoom(room: Room): PlacedFixture[] {
  const taken = keepClear(room)
  const north = wallFrame(room, 'north')
  const door = roomOpenings(room).find((opening) => opening.kind === 'door')
  const sofaSlot = firstSlot(
    [
      { wall: north, prefer: door === undefined ? north.length / 2 : (door.center - door.width / 2) / 2 },
      { wall: wallFrame(room, 'west'), prefer: room.depth_m / 2 },
      { wall: wallFrame(room, 'east'), prefer: room.depth_m / 2 },
    ],
    SOFA_WIDTH,
    [SOFA],
    taken,
  )
  if (sofaSlot === null) {
    return []
  }
  taken.push(...claim(sofaSlot, [SOFA]))
  const consoleSlot = mediaWall(room, sofaSlot, taken)
  return [placedIn('sofa', sofaSlot), ...(consoleSlot === null ? [] : [placedIn('media_console', consoleSlot)])]
}

export const LIVING_ROOM_FIXTURES = {
  sofa: {
    label: 'Sofa',
    widths: [2, SOFA_WIDTH.min],
    profiles: () => [SOFA],
    build: (room, slot) => {
      const rugParts = rugInFrontOfSofa(slot, keepClear(room))
      const tableParts = rugParts.length === 0 ? [] : coffeeTable(slot, [...keepClear(room), ...claim(slot, [SOFA])])
      return [
        ...(rugParts.length === 0 ? [] : [{ name: 'rug', hidesWith: null, parts: rugParts }]),
        { name: 'sofa', hidesWith: null, parts: sofa(slot) },
        ...(tableParts.length === 0 ? [] : [{ name: 'coffee table', hidesWith: null, parts: tableParts }]),
      ]
    },
  },
  media_console: {
    label: 'Media console',
    widths: [1.6, 1],
    profiles: () => [CONSOLE],
    build: (room, slot, layout) => {
      const sofas = layout.filter((placed) => placed.name === 'sofa').flatMap((placed) => claim(slotOf(room, placed), [SOFA]))
      return mediaConsoleWithScreen(slot, [...keepClear(room), ...sofas])
    },
  },
} satisfies Partial<Record<FixtureName, FixtureKind>>

function rugInFrontOfSofa({ wall, span }: Slot, taken: Box[]): FixturePart[] {
  const depth = Math.min(RUG_DEPTH.max, wall.reach - RUG_STARTS_UNDER_SOFA_M - CONSOLE_DEPTH_M - WALKWAY_M)
  if (depth < RUG_DEPTH.min) {
    return []
  }
  const out: Span = [RUG_STARTS_UNDER_SOFA_M, RUG_STARTS_UNDER_SOFA_M + depth]
  const clear = freeSpans(wall, [{ out, up: [0, RUG_THICKNESS_M] }], taken)
  const along = slotIn(clear, { min: length(span) * 0.8, max: length(span) + 0.7 }, middle(span))
  return along === null ? [] : rug(wall, along, out)
}

function sofa({ wall, span }: Slot): FixturePart[] {
  const seat = inset(span, SOFA_ARM_M)
  const cushionCount = length(seat) > WIDEST_TWO_SEAT_M ? 3 : 2
  const cushionWidth = length(seat) / cushionCount
  const cushions = Array.from({ length: cushionCount }, (_, index): Span => [seat[0] + index * cushionWidth, seat[0] + (index + 1) * cushionWidth])
  const legSpots: [number, number][] = [
    [span[0] + 0.07, 0.11],
    [span[1] - 0.07, 0.11],
    [span[0] + 0.07, 0.85],
    [span[1] - 0.07, 0.85],
  ]
  return [
    ...legSpots.map(([along, out]) => part(wall, 'wood', { along: around(along, 0.05), out: around(out, 0.05), up: [0, 0.11] })),
    part(wall, 'fabric', { along: span, out: [0.04, 0.92], up: [0.1, 0.4] }, { round: 0.03 }),
    part(wall, 'fabric', { along: [span[0], seat[0]], out: [0.04, 0.92], up: [0.1, 0.62] }, { round: 0.06 }),
    part(wall, 'fabric', { along: [seat[1], span[1]], out: [0.04, 0.92], up: [0.1, 0.62] }, { round: 0.06 }),
    part(wall, 'fabric', { along: seat, out: [0.04, 0.28], up: [0.38, 0.75] }, { round: 0.06 }),
    ...cushions.map((along) => part(wall, 'cushion', { along: inset(along, 0.006), out: [0.26, 0.95], up: [0.39, 0.53] }, { round: 0.05 })),
    ...cushions.map((along) => part(wall, 'cushion', { along: inset(along, 0.012), out: [0.2, 0.43], up: [0.5, 0.78] }, { round: 0.07 })),
  ]
}

function coffeeTable({ wall, span }: Slot, taken: Box[]): FixturePart[] {
  const out: Span = [SOFA_DEPTH_M + TABLE_FROM_SOFA_M, SOFA_DEPTH_M + TABLE_FROM_SOFA_M + TABLE_DEPTH_M]
  const clear = freeSpans(wall, [{ out, up: [0, TABLE_TOP_M] }], taken, span)
  const along = slotIn(clear, exactly(Math.min(1.1, length(span) * 0.55)), middle(span))
  if (along === null) {
    return []
  }
  const legSpots: [number, number][] = [
    [along[0] + 0.05, out[0] + 0.05],
    [along[1] - 0.05, out[0] + 0.05],
    [along[0] + 0.05, out[1] - 0.05],
    [along[1] - 0.05, out[1] - 0.05],
  ]
  return [
    ...legSpots.map(([legAlong, legOut]) => part(wall, 'wood', { along: around(legAlong, 0.04), out: around(legOut, 0.04), up: [RUG_THICKNESS_M, TABLE_TOP_M - 0.04] })),
    part(wall, 'wood', { along: inset(along, 0.03), out: inset(out, 0.03), up: [0.14, 0.16] }),
    part(wall, 'wood', { along, out, up: [TABLE_TOP_M - 0.04, TABLE_TOP_M] }, { round: 0.01 }),
  ]
}

function mediaWall(room: Room, sofaSlot: Slot, taken: Box[]): Slot | null {
  const wall = wallFrame(room, OPPOSITE[sofaSlot.wall.side])
  if (wall.reach < SOFA_DEPTH_M + WALKWAY_M + CONSOLE_DEPTH_M) {
    return null
  }
  const width: Width = { min: 1, max: Math.min(2, length(sofaSlot.span)) }
  const facingTheSofa = wall.length - middle(sofaSlot.span)
  return firstSlot([{ wall, prefer: facingTheSofa }], width, [CONSOLE], taken)
}

function mediaConsoleWithScreen(consoleSlot: Slot, taken: Box[]): Fixture[] {
  const { wall } = consoleSlot
  const screenWidth = Math.min(1.3, length(consoleSlot.span) - 0.2)
  const screen: Profile = { out: [0.12, 0.3], up: [CONSOLE_TOP_M, CONSOLE_TOP_M + 0.06 + screenWidth * 0.56] }
  const screenFits = freeSpans(wall, [screen], taken, consoleSlot.span).some((span) => length(span) >= length(consoleSlot.span) - 0.001)
  return [
    { name: 'media console', hidesWith: null, parts: mediaConsole(consoleSlot) },
    ...(screenFits ? [{ name: 'television', hidesWith: wall.side, parts: television(wall, middle(consoleSlot.span), screenWidth, screen) }] : []),
  ]
}

function mediaConsole({ wall, span }: Slot): FixturePart[] {
  const legSpots: [number, number][] = [
    [span[0] + 0.08, 0.08],
    [span[1] - 0.08, 0.08],
    [span[0] + 0.08, CONSOLE_DEPTH_M - 0.08],
    [span[1] - 0.08, CONSOLE_DEPTH_M - 0.08],
  ]
  return [
    ...legSpots.map(([along, out]) => part(wall, 'shadow', { along: around(along, 0.04), out: around(out, 0.04), up: [0, 0.13] })),
    ...cabinet(wall, { along: span, depth: CONSOLE_DEPTH_M, up: [0.13, CONSOLE_TOP_M], material: 'wood', fronts: 'doors', pulls: 'top' }),
  ]
}

function television(wall: WallFrame, center: number, width: number, screen: Profile): FixturePart[] {
  const panelBottom = CONSOLE_TOP_M + 0.06
  return [
    part(wall, 'shadow', { along: around(center, 0.4), out: screen.out, up: [CONSOLE_TOP_M, CONSOLE_TOP_M + 0.015] }),
    part(wall, 'shadow', { along: around(center, 0.08), out: around(middle(screen.out), 0.04), up: [CONSOLE_TOP_M + 0.015, panelBottom + 0.05] }),
    part(wall, 'darkGlass', { along: around(center, width), out: around(middle(screen.out), 0.035), up: [panelBottom, screen.up[1]] }, { round: 0.008 }),
  ]
}
