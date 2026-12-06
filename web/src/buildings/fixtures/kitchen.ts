import type { Span } from '../geometry.ts'
import { roomOpenings, turnSide, wallFrame, wallLength, type RoomTurn, type RoomWallSide, type WallFrame } from '../room.ts'
import type { FixtureName, PlacedFixture, Room } from '../schemas.ts'
import {
  BASE_DEPTH_M,
  BASE_TOP_M,
  COUNTER_DEPTH_M,
  COUNTER_TOP_M,
  TOE_KICK_M,
  UPPER_BOTTOM_M,
  UPPER_DEPTH_M,
  baseCabinet,
  basin,
  bodyDepth,
  cabinet,
  carcass,
  faucet,
  fronts,
  toeKick,
} from './cabinets.ts'
import { around, inset, length, middle, part, ring, type Fixture, type FixturePart, type Footprint, type RoomBox } from './parts.ts'
import { claim, exactly, firstSlot, freeSpans, keepClear, FITS_M, placedIn, slotIn, slotOf, without, type FixtureKind, type Profile, type Slot } from './placement.ts'

const BASE_RUN: Profile = { out: [0, COUNTER_DEPTH_M], up: [0, 1.1] }
const FRIDGE: Profile = { out: [0, 0.74], up: [0, 1.78] }
const FRIDGE_WIDTH_M = 0.8
const RANGE_WIDTH_M = 0.76
const SINK_WIDTH_M = 0.8
const DISHWASHER_WIDTH_M = 0.6
const SHORTEST_RUN_M = 0.6
const NARROWEST_CABINET_M = 0.1
const ROOM_BESIDE_THE_RANGE_M = 0.3
const UPPER_TOP_M = 2.13
const GAP_BELOW_CEILING_M = 0.2
const SHORTEST_UPPER_M = 0.45
const BACKSPLASH_THICKNESS_M = 0.012
const LOW_BACKSPLASH_M = 0.1
const HOOD_BOTTOM_M = 1.62
const COUNTER_SLAB: Span = [BASE_TOP_M, COUNTER_TOP_M]

type Run = { wall: WallFrame; span: Span; open: Span[] }

const STANDS_ON_THE_FLOOR: ReadonlySet<FixtureName> = new Set(['fridge', 'sink', 'range', 'dishwasher'])
const NEXT_WALL: RoomTurn = { quarterTurns: 1, mirrored: false }
const PREVIOUS_WALL: RoomTurn = { quarterTurns: 3, mirrored: false }
const AT_THE_CORNER_M = 0.01

export function planKitchen(room: Room): PlacedFixture[] {
  const north = wallFrame(room, 'north')
  const west = wallFrame(room, 'west')
  const taken = keepClear(room)

  const fridgeSlot = firstSlot(
    [
      { wall: west, prefer: 0, within: [0, west.length / 2] },
      { wall: north, prefer: north.length, within: [SINK_WIDTH_M + RANGE_WIDTH_M, north.length] },
      { wall: wallFrame(room, 'east'), prefer: 0 },
    ],
    exactly(FRIDGE_WIDTH_M),
    [FRIDGE],
    taken,
  )
  if (fridgeSlot !== null) {
    taken.push(...claim(fridgeSlot, [FRIDGE]))
  }

  const westRun = longestRun(west, taken)
  if (westRun !== null) {
    taken.push(...claim(westRun, [BASE_RUN]))
  }
  const northRun = longestRun(north, taken)
  if (westRun !== null && northRun !== null && westRun.span[1] > west.length - AT_THE_CORNER_M && northRun.span[0] < COUNTER_DEPTH_M + AT_THE_CORNER_M) {
    westRun.open = without(westRun.span, [[westRun.span[1] - COUNTER_DEPTH_M, westRun.span[1]]])
  }

  const window = roomOpenings(room).find((opening) => opening.kind === 'window' && opening.side === west.side)
  const sinkSlot = take(westRun, SINK_WIDTH_M, window?.center ?? 0) ?? take(northRun, SINK_WIDTH_M, 0)
  const rangeSlot = take(northRun, RANGE_WIDTH_M, northRun === null ? 0 : rangeSpot(northRun.span)) ?? take(westRun, RANGE_WIDTH_M, 0)
  const sinkRun = [westRun, northRun].find((run) => run !== null && run.wall === sinkSlot?.wall) ?? null
  const dishwasherSlot = sinkSlot === null ? null : take(sinkRun, DISHWASHER_WIDTH_M, sinkSlot.span[1] + DISHWASHER_WIDTH_M / 2)
  const hasUppers = northRun !== null && upperTop(room) - UPPER_BOTTOM_M >= SHORTEST_UPPER_M

  return [
    ...(fridgeSlot === null ? [] : [placedIn('fridge', fridgeSlot)]),
    ...[westRun, northRun].filter((run) => run !== null).map((run) => placedIn('counter', run)),
    ...(sinkSlot === null ? [] : [placedIn('sink', sinkSlot)]),
    ...(rangeSlot === null ? [] : [placedIn('range', rangeSlot)]),
    ...(dishwasherSlot === null ? [] : [placedIn('dishwasher', dishwasherSlot)]),
    ...(hasUppers ? [placedIn('upper_cabinets', { wall: north, span: [0, northRun.span[1]] })] : []),
  ]
}

const COUNTER_HEIGHT_FIXTURE = { profiles: () => [BASE_RUN] }

export const KITCHEN_FIXTURES = {
  fridge: {
    label: 'Fridge',
    widths: [FRIDGE_WIDTH_M],
    profiles: () => [FRIDGE],
    build: (_room, slot) => [{ name: 'fridge', hidesWith: slot.wall.side, parts: fridge(slot) }],
  },
  counter: {
    ...COUNTER_HEIGHT_FIXTURE,
    label: 'Counter',
    widths: [1.8, SHORTEST_RUN_M],
    build: (room, slot, layout) => {
      const onThisWall = layout.filter((placed) => placed.side === slot.wall.side && STANDS_ON_THE_FLOOR.has(placed.name))
      const blind = blindCorner(room, slot, layout)
      const standing = onThisWall.map((placed) => placed.span)
      const run: Run = { ...slot, open: without(slot.span, blind === null ? standing : [...standing, blind]) }
      return [
        { name: 'base cabinets', hidesWith: null, parts: baseCabinets(run, blind) },
        { name: 'counter', hidesWith: null, parts: counter(slot, onThisWall) },
      ].filter((fixture) => fixture.parts.length > 0)
    },
  },
  sink: {
    ...COUNTER_HEIGHT_FIXTURE,
    label: 'Sink',
    widths: [SINK_WIDTH_M],
    build: (_room, slot, layout) => {
      const top = underACounter(slot, layout) ? [] : ring(slot.wall, 'counter', { along: slot.span, out: [0, COUNTER_DEPTH_M] }, sinkOpening(slot.span), COUNTER_SLAB)
      return [{ name: 'sink', hidesWith: null, parts: [...sink(slot), ...top] }]
    },
  },
  range: {
    ...COUNTER_HEIGHT_FIXTURE,
    label: 'Range',
    widths: [RANGE_WIDTH_M],
    build: (_room, slot) => [{ name: 'range', hidesWith: null, parts: range(slot) }],
  },
  dishwasher: {
    ...COUNTER_HEIGHT_FIXTURE,
    label: 'Dishwasher',
    widths: [DISHWASHER_WIDTH_M],
    build: (_room, slot, layout) => {
      const top = underACounter(slot, layout) ? [] : [part(slot.wall, 'counter', { along: slot.span, out: [0, COUNTER_DEPTH_M], up: COUNTER_SLAB })]
      return [{ name: 'dishwasher', hidesWith: null, parts: [...dishwasher(slot), ...top] }]
    },
  },
  upper_cabinets: {
    label: 'Upper cabinets',
    widths: [1.8, NARROWEST_CABINET_M * 2],
    profiles: (room) => [upperProfile(room)],
    build: (room, slot, layout) => {
      if (upperTop(room) - UPPER_BOTTOM_M < SHORTEST_UPPER_M) {
        return []
      }
      const fridges = layout.filter((placed) => placed.name === 'fridge').flatMap((placed) => claim(slotOf(room, placed), [FRIDGE]))
      const ranges = layout.filter((placed) => placed.name === 'range' && placed.side === slot.wall.side).map((placed) => placed.span)
      return wallCabinets(slot, upperProfile(room), ranges, [...keepClear(room), ...fridges])
    },
  },
} satisfies Partial<Record<FixtureName, FixtureKind>>

function upperTop(room: Room): number {
  return Math.min(UPPER_TOP_M, room.height_m - GAP_BELOW_CEILING_M)
}

function upperProfile(room: Room): Profile {
  return { out: [0, UPPER_DEPTH_M], up: [UPPER_BOTTOM_M, upperTop(room)] }
}

function longestRun(wall: WallFrame, taken: RoomBox[]): Run | null {
  const spans = freeSpans(wall, [BASE_RUN], taken)
    .filter((span) => length(span) >= SHORTEST_RUN_M)
    .sort((first, second) => length(second) - length(first))
  return spans.length === 0 ? null : { wall, span: spans[0], open: [spans[0]] }
}

function blindCorner(room: Room, { wall, span }: Slot, layout: readonly PlacedFixture[]): Span | null {
  const counterOn = (side: RoomWallSide) => layout.filter((placed) => placed.name === 'counter' && placed.side === side).map((placed) => placed.span)
  const reachesTheEnd = span[1] > wall.length - AT_THE_CORNER_M
  const nextStartsAtTheCorner = counterOn(turnSide(wall.side, NEXT_WALL)).some((other) => other[0] < COUNTER_DEPTH_M + AT_THE_CORNER_M)
  if (reachesTheEnd && nextStartsAtTheCorner) {
    return [span[1] - COUNTER_DEPTH_M, span[1]]
  }
  const previous = turnSide(wall.side, PREVIOUS_WALL)
  const reachesTheStart = span[0] < AT_THE_CORNER_M
  const previousEndsAtTheCorner = counterOn(previous).some((other) => other[1] > wallLength(room, previous) - COUNTER_DEPTH_M - AT_THE_CORNER_M)
  return reachesTheStart && previousEndsAtTheCorner ? [span[0], span[0] + COUNTER_DEPTH_M] : null
}

function rangeSpot(run: Span): number {
  const roomEachSide = (length(run) - RANGE_WIDTH_M) / 2
  return roomEachSide >= ROOM_BESIDE_THE_RANGE_M ? middle(run) : run[1]
}

function take(run: Run | null, width: number, prefer: number): Slot | null {
  if (run === null) {
    return null
  }
  const span = slotIn(run.open, exactly(width), prefer)
  if (span === null) {
    return null
  }
  run.open = run.open.flatMap((piece) => without(piece, [span]))
  return { wall: run.wall, span }
}

function baseCabinets(run: Run, blindCorner: Span | null): FixturePart[] {
  const cabinets = run.open.filter((piece) => length(piece) >= NARROWEST_CABINET_M).flatMap((piece) => baseCabinet(run.wall, piece))
  if (blindCorner === null) {
    return cabinets
  }
  return [...cabinets, part(run.wall, 'cabinet', { along: blindCorner, out: [0, COUNTER_DEPTH_M], up: [0, BASE_TOP_M] })]
}

function counter({ wall, span }: Slot, onThisWall: readonly PlacedFixture[]): FixturePart[] {
  const cooktops = onThisWall.filter((placed) => placed.name === 'range').map((placed) => placed.span)
  const tops = without(span, cooktops)
  const covered = (placed: PlacedFixture) => tops.some((top) => within(placed.span, top))
  const ownTops = onThisWall.filter((placed) => placed.name !== 'range' && !covered(placed)).map((placed) => placed.span)
  const sinks = onThisWall.filter((placed) => placed.name === 'sink' && covered(placed)).map((placed) => placed.span)
  const slabs = tops
    .flatMap((top) => without(top, ownTops))
    .flatMap((along) => splitBetween(along, sinks.filter((sink) => within(sink, along))))
    .map(({ along, sink }) => {
      const slab: Footprint = { along, out: [0, COUNTER_DEPTH_M] }
      return sink === null ? [part(wall, 'counter', { ...slab, up: COUNTER_SLAB })] : ring(wall, 'counter', slab, sinkOpening(sink), COUNTER_SLAB)
    })
  return [...slabs.flat(), part(wall, 'tile', { along: span, out: [0, BACKSPLASH_THICKNESS_M], up: [COUNTER_TOP_M, COUNTER_TOP_M + LOW_BACKSPLASH_M] })]
}

function underACounter(slot: Slot, layout: readonly PlacedFixture[]): boolean {
  const onThisWall = layout.filter((placed) => placed.side === slot.wall.side)
  const cooktops = onThisWall.filter((placed) => placed.name === 'range').map((placed) => placed.span)
  return onThisWall.some((placed) => placed.name === 'counter' && without(placed.span, cooktops).some((top) => within(slot.span, top)))
}

function within(inner: Span, outer: Span): boolean {
  return inner[0] >= outer[0] - FITS_M && inner[1] <= outer[1] + FITS_M
}

function splitBetween(along: Span, sinks: Span[]): { along: Span; sink: Span | null }[] {
  if (sinks.length === 0) {
    return [{ along, sink: null }]
  }
  const sorted = [...sinks].sort((first, second) => first[0] - second[0])
  const cuts = sorted.slice(1).map((sink, index) => (sorted[index][1] + sink[0]) / 2)
  const edges = [along[0], ...cuts, along[1]]
  return sorted.map((sink, index) => ({ along: [edges[index], edges[index + 1]], sink }))
}

function sinkOpening(span: Span): Footprint {
  return { along: inset(span, 0.13), out: [0.13, 0.52] }
}

function sink({ wall, span }: Slot): FixturePart[] {
  const basinDepth = 0.19
  return [
    toeKick(wall, span, BASE_DEPTH_M),
    carcass(wall, { along: span, depth: BASE_DEPTH_M, material: 'cabinet', up: [TOE_KICK_M, BASE_TOP_M - basinDepth - 0.012] }),
    ...basin(wall, {
      opening: sinkOpening(span),
      rim: BASE_TOP_M,
      depth: basinDepth,
      material: 'steel',
      body: { along: span, out: [0, bodyDepth(BASE_DEPTH_M)] },
      bodyMaterial: 'cabinet',
    }),
    ...fronts(wall, { along: span, depth: BASE_DEPTH_M, material: 'cabinet', up: [TOE_KICK_M, BASE_TOP_M], fronts: 'drawer over doors', pulls: 'top' }),
    ...faucet(wall, { center: middle(span), out: 0.075, base: COUNTER_TOP_M, height: 0.17, reach: 0.17 }),
  ]
}

function range({ wall, span }: Slot): FixturePart[] {
  const body = inset(span, 0.004)
  const cooktop = COUNTER_TOP_M + 0.004
  const burnerSpots: [number, number, number][] = [
    [0.27, 0.17, 0.17],
    [0.73, 0.17, 0.21],
    [0.27, 0.44, 0.21],
    [0.73, 0.44, 0.17],
  ]
  return [
    part(wall, 'shadow', { along: inset(body, 0.01), out: [0, 0.54], up: [0, TOE_KICK_M] }),
    part(wall, 'steel', { along: body, out: [0, BASE_DEPTH_M], up: [TOE_KICK_M, COUNTER_TOP_M - 0.01] }),
    part(wall, 'steel', { along: inset(body, 0.012), out: [BASE_DEPTH_M, 0.625], up: [0.13, 0.72] }, { round: 0.008 }),
    part(wall, 'darkGlass', { along: inset(body, 0.11), out: [0.625, 0.629], up: [0.3, 0.6] }),
    part(wall, 'chrome', { along: inset(body, 0.07), out: [0.625, 0.662], up: around(0.665, 0.022) }, { round: 0.008 }),
    part(wall, 'steel', { along: body, out: [BASE_DEPTH_M, 0.622], up: [0.745, COUNTER_TOP_M - 0.01] }),
    ...[0.14, 0.32, 0.5, 0.68, 0.86].map((share) =>
      part(wall, 'shadow', { along: around(body[0] + length(body) * share, 0.042), out: [0.622, 0.648], up: around(0.822, 0.042) }, { round: 0.012 }),
    ),
    part(wall, 'darkGlass', { along: body, out: [BACKSPLASH_THICKNESS_M, 0.625], up: [COUNTER_TOP_M - 0.01, cooktop] }),
    ...burnerSpots.map(([share, out, size]) =>
      part(wall, 'burner', { along: around(body[0] + length(body) * share, size), out: around(out, size), up: [cooktop, cooktop + 0.004] }, { shape: 'cylinder' }),
    ),
  ]
}

function fridge({ wall, span }: Slot): FixturePart[] {
  const body = inset(span, 0.02)
  const split = middle(body)
  const doors: Span = [0.626, 0.7]
  const handles: Span = [0.7, 0.735]
  const freezerTop = 0.6
  return [
    part(wall, 'shadow', { along: inset(body, 0.02), out: [0.04, 0.6], up: [0, 0.03] }),
    part(wall, 'steel', { along: body, out: [0.03, 0.62], up: [0.03, 1.76] }),
    part(wall, 'shadow', { along: inset(body, 0.004), out: [0.62, doors[0]], up: [0.04, 1.755] }),
    part(wall, 'steel', { along: body, out: doors, up: [0.04, freezerTop] }, { round: 0.012 }),
    part(wall, 'steel', { along: [body[0], split - 0.003], out: doors, up: [freezerTop + 0.008, 1.76] }, { round: 0.012 }),
    part(wall, 'steel', { along: [split + 0.003, body[1]], out: doors, up: [freezerTop + 0.008, 1.76] }, { round: 0.012 }),
    part(wall, 'chrome', { along: around(split - 0.05, 0.022), out: handles, up: [0.85, 1.45] }, { round: 0.008 }),
    part(wall, 'chrome', { along: around(split + 0.05, 0.022), out: handles, up: [0.85, 1.45] }, { round: 0.008 }),
    part(wall, 'chrome', { along: inset(body, 0.12), out: handles, up: around(0.52, 0.022) }, { round: 0.008 }),
  ]
}

function dishwasher({ wall, span }: Slot): FixturePart[] {
  const door = inset(span, 0.004)
  const face: Span = [BASE_DEPTH_M - 0.02, BASE_DEPTH_M]
  return [
    toeKick(wall, span, BASE_DEPTH_M),
    carcass(wall, { along: span, depth: BASE_DEPTH_M, up: [TOE_KICK_M, BASE_TOP_M], material: 'cabinet' }),
    part(wall, 'shadow', { along: door, out: [bodyDepth(BASE_DEPTH_M), face[0]], up: [TOE_KICK_M + 0.003, BASE_TOP_M - 0.003] }),
    part(wall, 'steel', { along: door, out: face, up: [TOE_KICK_M + 0.004, 0.79] }),
    part(wall, 'darkGlass', { along: door, out: face, up: [0.79, BASE_TOP_M - 0.004] }),
    part(wall, 'chrome', { along: inset(door, 0.07), out: [BASE_DEPTH_M, BASE_DEPTH_M + 0.034], up: around(0.735, 0.022) }, { round: 0.008 }),
  ]
}

function wallCabinets({ wall, span }: Slot, uppers: Profile, ranges: Span[], taken: RoomBox[]): Fixture[] {
  const clear = freeSpans(wall, [uppers], taken, span)
  const pieces = clear.flatMap((piece) => without(piece, ranges)).filter((piece) => length(piece) >= NARROWEST_CABINET_M * 2)
  const cabinets = pieces.flatMap((along) => cabinet(wall, { along, depth: UPPER_DEPTH_M, up: uppers.up, material: 'cabinet', fronts: 'doors', pulls: 'bottom' }))
  const tiles = clear.map((along) => part(wall, 'tile', { along, out: [0, BACKSPLASH_THICKNESS_M], up: [COUNTER_TOP_M + LOW_BACKSPLASH_M, UPPER_BOTTOM_M] }))
  const hooded = ranges.filter((range) => clear.some((piece) => piece[0] <= range[0] && piece[1] >= range[1]))
  return [
    { name: 'upper cabinets', hidesWith: wall.side, parts: cabinets },
    { name: 'backsplash', hidesWith: wall.side, parts: tiles },
    ...hooded.map((range) => ({ name: 'range hood', hidesWith: wall.side, parts: hood(wall, range, uppers.up[1]) })),
  ].filter((fixture) => fixture.parts.length > 0)
}

function hood(wall: WallFrame, span: Span, top: number): FixturePart[] {
  const canopyTop = HOOD_BOTTOM_M + 0.07
  return [
    part(wall, 'steel', { along: inset(span, 0.004), out: [0, 0.5], up: [HOOD_BOTTOM_M, canopyTop] }),
    part(wall, 'steel', { along: around(middle(span), 0.3), out: [0, 0.3], up: [canopyTop, top] }),
  ]
}
