import { roomOpenings, wallFrame, type WallFrame } from '../room.ts'
import type { Room } from '../schemas.ts'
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
import { around, inset, length, middle, part, ring, spansOverlap, type Box, type Fixture, type FixturePart, type Footprint, type Span } from './parts.ts'
import { claim, exactly, firstSlot, freeSpans, keepClear, slotIn, without, type Profile, type Slot } from './placement.ts'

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

type Run = { wall: WallFrame; span: Span; open: Span[] }

export function kitchen(room: Room): Fixture[] {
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
  const blindCorner = sharedCorner(westRun, northRun)
  if (westRun !== null && blindCorner !== null) {
    westRun.open = without(westRun.span, [blindCorner])
  }

  const window = roomOpenings(room).find((opening) => opening.kind === 'window' && opening.side === west.side)
  const sinkSlot = take(westRun, SINK_WIDTH_M, window?.center ?? 0) ?? take(northRun, SINK_WIDTH_M, 0)
  const rangeSlot = take(northRun, RANGE_WIDTH_M, northRun === null ? 0 : rangeSpot(northRun.span)) ?? take(westRun, RANGE_WIDTH_M, 0)
  const sinkRun = [westRun, northRun].find((run) => run !== null && run.wall === sinkSlot?.wall) ?? null
  const dishwasherSlot = sinkSlot === null ? null : take(sinkRun, DISHWASHER_WIDTH_M, sinkSlot.span[1] + DISHWASHER_WIDTH_M / 2)

  const runs = [westRun, northRun].filter((run) => run !== null)
  const upperTop = Math.min(UPPER_TOP_M, room.height_m - GAP_BELOW_CEILING_M)
  const hasUppers = northRun !== null && upperTop - UPPER_BOTTOM_M >= SHORTEST_UPPER_M
  const rangeOnNorth = rangeSlot !== null && rangeSlot.wall === north ? rangeSlot.span : null

  return [
    ...(fridgeSlot === null ? [] : [{ name: 'fridge', hidesWith: fridgeSlot.wall.side, parts: fridge(fridgeSlot) }]),
    ...runs.map((run) => ({ name: 'base cabinets', hidesWith: null, parts: baseCabinets(run, run.wall === west ? blindCorner : null) })),
    ...runs.map((run) => ({ name: 'counter', hidesWith: null, parts: counter(run, rangeSlot, sinkSlot) })),
    ...(sinkSlot === null ? [] : [{ name: 'sink', hidesWith: null, parts: sink(sinkSlot) }]),
    ...(rangeSlot === null ? [] : [{ name: 'range', hidesWith: null, parts: range(rangeSlot) }]),
    ...(dishwasherSlot === null ? [] : [{ name: 'dishwasher', hidesWith: null, parts: dishwasher(dishwasherSlot) }]),
    ...(hasUppers ? wallCabinets(northRun, upperTop, rangeOnNorth, taken) : []),
  ].filter((fixture) => fixture.parts.length > 0)
}

function longestRun(wall: WallFrame, taken: Box[]): Run | null {
  const spans = freeSpans(wall, [BASE_RUN], taken)
    .filter((span) => length(span) >= SHORTEST_RUN_M)
    .sort((first, second) => length(second) - length(first))
  return spans.length === 0 ? null : { wall, span: spans[0], open: [spans[0]] }
}

function sharedCorner(westRun: Run | null, northRun: Run | null): Span | null {
  if (westRun === null || northRun === null) {
    return null
  }
  const meets = westRun.span[1] > westRun.wall.length - 0.01 && northRun.span[0] < COUNTER_DEPTH_M + 0.01
  return meets ? [westRun.span[1] - COUNTER_DEPTH_M, westRun.span[1]] : null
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

function counter(run: Run, rangeSlot: Slot | null, sinkSlot: Slot | null): FixturePart[] {
  const rangeHere = rangeSlot !== null && rangeSlot.wall === run.wall ? [rangeSlot.span] : []
  const sinkHere = sinkSlot !== null && sinkSlot.wall === run.wall ? sinkSlot.span : null
  const up: Span = [BASE_TOP_M, COUNTER_TOP_M]
  const slabs = without(run.span, rangeHere).flatMap((along) => {
    const slab: Footprint = { along, out: [0, COUNTER_DEPTH_M] }
    return sinkHere !== null && spansOverlap(along, sinkHere) ? ring(run.wall, 'counter', slab, sinkOpening(sinkHere), up) : [part(run.wall, 'counter', { ...slab, up })]
  })
  return [...slabs, part(run.wall, 'tile', { along: run.span, out: [0, BACKSPLASH_THICKNESS_M], up: [COUNTER_TOP_M, COUNTER_TOP_M + LOW_BACKSPLASH_M] })]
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

function wallCabinets(run: Run, top: number, rangeSpan: Span | null, taken: Box[]): Fixture[] {
  const { wall } = run
  const uppers: Profile = { out: [0, UPPER_DEPTH_M], up: [UPPER_BOTTOM_M, top] }
  const clear = freeSpans(wall, [uppers], taken, [0, run.span[1]])
  const pieces = clear.flatMap((span) => without(span, rangeSpan === null ? [] : [rangeSpan])).filter((piece) => length(piece) >= NARROWEST_CABINET_M * 2)
  const cabinets = pieces.flatMap((along) => cabinet(wall, { along, depth: UPPER_DEPTH_M, up: uppers.up, material: 'cabinet', fronts: 'doors', pulls: 'bottom' }))
  const tiles = clear.map((along) => part(wall, 'tile', { along, out: [0, BACKSPLASH_THICKNESS_M], up: [COUNTER_TOP_M + LOW_BACKSPLASH_M, UPPER_BOTTOM_M] }))
  const hoodFits = rangeSpan !== null && clear.some((span) => span[0] <= rangeSpan[0] && span[1] >= rangeSpan[1])
  return [
    { name: 'upper cabinets', hidesWith: wall.side, parts: cabinets },
    { name: 'backsplash', hidesWith: wall.side, parts: tiles },
    ...(hoodFits ? [{ name: 'range hood', hidesWith: wall.side, parts: hood(wall, rangeSpan, top) }] : []),
  ]
}

function hood(wall: WallFrame, span: Span, top: number): FixturePart[] {
  const canopyTop = HOOD_BOTTOM_M + 0.07
  return [
    part(wall, 'steel', { along: inset(span, 0.004), out: [0, 0.5], up: [HOOD_BOTTOM_M, canopyTop] }),
    part(wall, 'steel', { along: around(middle(span), 0.3), out: [0, 0.3], up: [canopyTop, top] }),
  ]
}
