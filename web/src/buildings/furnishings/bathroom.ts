import { wallFrame } from '../room.ts'
import type { FixtureName, PlacedFixture, Room } from '../schemas.ts'
import { TOE_KICK_M, basin, bodyDepth, carcass, faucet, fronts, toeKick } from './cabinets.ts'
import { around, inset, length, middle, part, ring, type FixturePart, type Footprint } from './parts.ts'
import { FITS_M, claim, exactly, firstSlot, freeSpans, keepClear, placedIn, slotOf, type FixtureKind, type Profile, type Slot, type Width } from './placement.ts'

const TUB_WIDTH_M = 0.78
const TUB_HEIGHT_M = 0.54
const TUB: Profile = { out: [0, TUB_WIDTH_M], up: [0, 0.66] }
const TUB_LENGTH: Width = { min: 1.2, max: 1.7 }
const WIDE_ENOUGH_FOR_A_TUB_ON_THE_SIDE_M = 2.3
const TOILET: Profile = { out: [0, 0.72], up: [0, 0.84] }
const VANITY_TOP_M = 0.86
const VANITY_TOP_THICKNESS_M = 0.03
const VANITY_REACH_PAST_FRONT_M = 0.03
const MIRROR_BOTTOM_M = 1.08
const MIRROR_TOP_M = 1.85
const SHORTEST_MIRROR_M = 0.4
const GAP_BELOW_CEILING_M = 0.25

const NARROWEST_FULL_DEPTH_VANITY_M = 0.6
const FULL_VANITY_DEPTH_M = 0.53
const SHALLOW_VANITY_DEPTH_M = 0.45

type Fit = { toiletWidth: number; vanityWidth: Width; vanityDepth: number }

const FITS: Fit[] = [
  { toiletWidth: 0.75, vanityWidth: { min: NARROWEST_FULL_DEPTH_VANITY_M, max: 1.2 }, vanityDepth: FULL_VANITY_DEPTH_M },
  { toiletWidth: 0.75, vanityWidth: { min: 0.5, max: 0.9 }, vanityDepth: SHALLOW_VANITY_DEPTH_M },
  { toiletWidth: 0.5, vanityWidth: { min: 0.45, max: 0.9 }, vanityDepth: SHALLOW_VANITY_DEPTH_M },
]

export function planBathroom(room: Room): PlacedFixture[] {
  return FITS.map((fit) => planWith(room, fit)).reduce((best, next) => (usefulness(next) > usefulness(best) ? next : best))
}

function usefulness(fixtures: PlacedFixture[]): number {
  const found = new Set(fixtures.map((fixture) => fixture.name))
  const count = (['tub', 'toilet', 'vanity'] as const).filter((name) => found.has(name)).length
  return count * 2 + (found.has('toilet') ? 1 : 0)
}

function vanityDepth(room: Room, slot: Slot, layout: readonly PlacedFixture[]): number {
  const others = layout.filter((placed) => placed.name === 'tub' || placed.name === 'toilet')
  const taken = [...keepClear(room), ...others.flatMap((placed) => claim(slotOf(room, placed), [placed.name === 'tub' ? TUB : TOILET]))]
  const wideEnough = length(slot.span) >= NARROWEST_FULL_DEPTH_VANITY_M - FITS_M
  const deepFits = freeSpans(slot.wall, [vanityProfile(FULL_VANITY_DEPTH_M)], taken, slot.span).some((span) => length(span) >= length(slot.span) - FITS_M)
  return wideEnough && deepFits ? FULL_VANITY_DEPTH_M : SHALLOW_VANITY_DEPTH_M
}

function vanityProfile(depth: number): Profile {
  return { out: [0, depth + VANITY_REACH_PAST_FRONT_M], up: [0, VANITY_TOP_M + 0.15] }
}

function mirrorProfile(room: Room): Profile {
  return { out: [0, 0.03], up: [MIRROR_BOTTOM_M, Math.min(MIRROR_TOP_M, room.height_m - GAP_BELOW_CEILING_M)] }
}

function planWith(room: Room, fit: Fit): PlacedFixture[] {
  const north = wallFrame(room, 'north')
  const east = wallFrame(room, 'east')
  const south = wallFrame(room, 'south')
  const west = wallFrame(room, 'west')
  const taken = keepClear(room)

  const acrossTheEnd = { wall: south, prefer: south.length }
  const downTheSide = { wall: west, prefer: 0 }
  const tubChoices = room.width_m < WIDE_ENOUGH_FOR_A_TUB_ON_THE_SIDE_M ? [acrossTheEnd, downTheSide] : [downTheSide, acrossTheEnd]
  const tubSlot = firstSlot(tubChoices, TUB_LENGTH, [TUB], taken)
  if (tubSlot !== null) {
    taken.push(...claim(tubSlot, [TUB]))
  }

  const toiletSlot = firstSlot(
    [
      { wall: north, prefer: north.length },
      { wall: west, prefer: 0 },
      { wall: east, prefer: east.length },
    ],
    exactly(fit.toiletWidth),
    [TOILET],
    taken,
  )
  if (toiletSlot !== null) {
    taken.push(...claim(toiletSlot, [TOILET]))
  }

  const vanity = vanityProfile(fit.vanityDepth)
  const mirror = mirrorProfile(room)
  const vanityChoices = [
    { wall: north, prefer: 0 },
    { wall: west, prefer: west.length },
  ]
  const mirrorFits = length(mirror.up) >= SHORTEST_MIRROR_M
  const underAMirror = mirrorFits ? firstSlot(vanityChoices, fit.vanityWidth, [vanity, mirror], taken) : null
  const vanitySlot = underAMirror ?? firstSlot(vanityChoices, fit.vanityWidth, [vanity], taken)

  return [
    ...(tubSlot === null ? [] : [placedIn('tub', tubSlot)]),
    ...(toiletSlot === null ? [] : [placedIn('toilet', toiletSlot)]),
    ...(vanitySlot === null ? [] : [placedIn('vanity', vanitySlot)]),
  ]
}

export const BATHROOM_FIXTURES = {
  tub: {
    label: 'Tub',
    widths: [1.5, TUB_LENGTH.min],
    profiles: () => [TUB],
    build: (_room, slot) => [{ name: 'tub', hidesWith: null, parts: tub(slot) }],
  },
  toilet: {
    label: 'Toilet',
    widths: [0.75, 0.5],
    profiles: () => [TOILET],
    build: (_room, slot) => [{ name: 'toilet', hidesWith: null, parts: toilet(slot) }],
  },
  vanity: {
    label: 'Vanity',
    widths: [0.9, 0.5],
    profiles: () => [vanityProfile(SHALLOW_VANITY_DEPTH_M)],
    build: (room, slot, layout) => {
      const mirror = mirrorProfile(room)
      const clear = freeSpans(slot.wall, [mirror], keepClear(room), slot.span)
      const mirrorFits = length(mirror.up) >= SHORTEST_MIRROR_M && clear.some((span) => length(span) >= length(slot.span) - FITS_M)
      return [
        { name: 'vanity', hidesWith: null, parts: vanityCabinet(slot, vanityDepth(room, slot, layout)) },
        ...(mirrorFits ? [{ name: 'mirror', hidesWith: slot.wall.side, parts: mirrorOnWall(slot, mirror) }] : []),
      ]
    },
  },
} satisfies Partial<Record<FixtureName, FixtureKind>>

function tub({ wall, span }: Slot): FixturePart[] {
  const rim = 0.07
  const outer: Footprint = { along: span, out: [0, TUB_WIDTH_M] }
  const hole: Footprint = { along: [span[0] + 0.16, span[1] - rim], out: [rim + 0.02, TUB_WIDTH_M - rim] }
  const spoutAt = middle(hole.out)
  return [
    ...ring(wall, 'porcelain', outer, hole, [0, TUB_HEIGHT_M]),
    part(wall, 'porcelain', { ...hole, up: [0, 0.14] }),
    part(wall, 'chrome', { along: around(span[0] + 0.07, 0.04), out: around(spoutAt, 0.04), up: [TUB_HEIGHT_M, TUB_HEIGHT_M + 0.1] }, { shape: 'cylinder' }),
    part(wall, 'chrome', { along: [span[0] + 0.07, span[0] + 0.22], out: around(spoutAt, 0.035), up: [TUB_HEIGHT_M + 0.075, TUB_HEIGHT_M + 0.105] }, { round: 0.01 }),
    ...[-0.13, 0.13].map((offset) =>
      part(wall, 'chrome', { along: around(span[0] + 0.07, 0.05), out: around(spoutAt + offset, 0.05), up: [TUB_HEIGHT_M, TUB_HEIGHT_M + 0.045] }, { shape: 'cylinder' }),
    ),
  ]
}

function toilet({ wall, span }: Slot): FixturePart[] {
  const center = middle(span)
  return [
    part(wall, 'porcelain', { along: around(center, 0.21), out: [0.2, 0.57], up: [0, 0.2] }, { round: 0.05 }),
    part(wall, 'porcelain', { along: around(center, 0.36), out: [0.2, 0.7], up: [0.17, 0.4] }, { shape: 'cylinder' }),
    part(wall, 'porcelain', { along: around(center, 0.38), out: [0.19, 0.71], up: [0.4, 0.43] }, { shape: 'cylinder' }),
    part(wall, 'porcelain', { along: around(center, 0.4), out: [0.02, 0.21], up: [0.36, 0.78] }, { round: 0.025 }),
    part(wall, 'porcelain', { along: around(center, 0.42), out: [0.01, 0.22], up: [0.78, 0.815] }, { round: 0.012 }),
    part(wall, 'chrome', { along: around(center, 0.05), out: around(0.115, 0.05), up: [0.815, 0.825] }, { shape: 'cylinder' }),
  ]
}

function vanityCabinet({ wall, span }: Slot, depth: number): FixturePart[] {
  const underside = VANITY_TOP_M - VANITY_TOP_THICKNESS_M
  const basinDepth = 0.13
  const opening: Footprint = { along: around(middle(span), Math.min(0.5, length(span) - 0.16)), out: [0.11, depth - 0.09] }
  return [
    toeKick(wall, span, depth),
    carcass(wall, { along: span, depth, up: [TOE_KICK_M, underside - basinDepth - 0.012], material: 'wood' }),
    ...basin(wall, { opening, rim: underside, depth: basinDepth, material: 'porcelain', body: { along: span, out: [0, bodyDepth(depth)] }, bodyMaterial: 'wood' }),
    ...fronts(wall, { along: span, depth, up: [TOE_KICK_M, underside], material: 'wood', fronts: 'doors', pulls: 'top' }),
    ...ring(wall, 'porcelain', { along: span, out: [0, depth + 0.02] }, opening, [underside, VANITY_TOP_M]),
    part(wall, 'porcelain', { along: span, out: [0, 0.015], up: [VANITY_TOP_M, VANITY_TOP_M + 0.08] }),
    ...faucet(wall, { center: middle(span), out: 0.06, base: VANITY_TOP_M, height: 0.12, reach: 0.11 }),
  ]
}

function mirrorOnWall({ wall, span }: Slot, mirror: Profile): FixturePart[] {
  const frame = inset(span, 0.05)
  return [
    part(wall, 'steel', { along: frame, out: [0, 0.016], up: mirror.up }),
    part(wall, 'mirror', { along: inset(frame, 0.015), out: [0.016, 0.022], up: inset(mirror.up, 0.015) }),
  ]
}
