import type { Span } from '../geometry.ts'
import type { WallFrame } from '../room.ts'
import { around, inset, length, middle, part, ring, type FixtureMaterial, type FixturePart, type Footprint } from './parts.ts'

export const COUNTER_TOP_M = 0.91
export const COUNTER_DEPTH_M = 0.625
export const BASE_DEPTH_M = 0.6
export const UPPER_DEPTH_M = 0.33
export const UPPER_BOTTOM_M = 1.37
export const BASE_TOP_M = 0.87
export const TOE_KICK_M = 0.1

const TOE_KICK_SETBACK_M = 0.075
const FRONT_THICKNESS_M = 0.02
const SHADOW_GAP_M = 0.005
const FRONT_REVEAL_M = 0.003
const DRAWER_HEIGHT_M = 0.16
const TYPICAL_DOOR_WIDTH_M = 0.46
const PULL_LENGTH_M = 0.13
const PULL_THICKNESS_M = 0.012
const PULL_STANDOFF_M = 0.026
const PULL_FROM_EDGE_M = 0.04

export type Fronts = 'doors' | 'drawer over doors' | 'drawers'
export type PullEnd = 'top' | 'bottom'

type Cabinet = { along: Span; depth: number; up: Span; material: FixtureMaterial; fronts: Fronts; pulls: PullEnd }

export function bodyDepth(depth: number): number {
  return depth - FRONT_THICKNESS_M - SHADOW_GAP_M
}

export function carcass(wall: WallFrame, input: { along: Span; depth: number; up: Span; material: FixtureMaterial }): FixturePart {
  return part(wall, input.material, { along: input.along, out: [0, bodyDepth(input.depth)], up: input.up })
}

export function fronts(wall: WallFrame, input: Cabinet): FixturePart[] {
  const { along, depth, up, material, pulls } = input
  const doorCount = Math.max(1, Math.round(length(along) / TYPICAL_DOOR_WIDTH_M))
  const doorWidth = length(along) / doorCount
  const face: Span = [depth - FRONT_THICKNESS_M, depth]
  const pullOut: Span = [depth, depth + PULL_STANDOFF_M]
  const shadowGap = part(wall, 'shadow', { along: inset(along, FRONT_REVEAL_M), out: [bodyDepth(depth), face[0]], up: inset(up, FRONT_REVEAL_M) })
  const panels = Array.from({ length: doorCount }, (_, index) => {
    const door: Span = [along[0] + index * doorWidth, along[0] + (index + 1) * doorWidth]
    const hingeOnLeft = index % 2 === 0 && doorCount > 1
    const pullAt = hingeOnLeft ? door[1] - PULL_FROM_EDGE_M : door[0] + PULL_FROM_EDGE_M
    return rows(up, input.fronts).flatMap((row) => {
      const panel = part(wall, material, { along: inset(door, FRONT_REVEAL_M), out: face, up: inset(row.up, FRONT_REVEAL_M) })
      if (length(door) < PULL_LENGTH_M + PULL_FROM_EDGE_M) {
        return [panel]
      }
      const pull = row.isDrawer
        ? part(wall, 'steel', { along: around(middle(door), PULL_LENGTH_M), out: pullOut, up: around(middle(row.up), PULL_THICKNESS_M) })
        : part(wall, 'steel', { along: around(pullAt, PULL_THICKNESS_M), out: pullOut, up: doorPullHeights(row.up, pulls) })
      return [panel, pull]
    })
  })
  return [shadowGap, ...panels.flat()]
}

function rows(up: Span, kind: Fronts): { up: Span; isDrawer: boolean }[] {
  if (kind === 'doors') {
    return [{ up, isDrawer: false }]
  }
  if (kind === 'drawer over doors') {
    return [
      { up: [up[0], up[1] - DRAWER_HEIGHT_M], isDrawer: false },
      { up: [up[1] - DRAWER_HEIGHT_M, up[1]], isDrawer: true },
    ]
  }
  const drawerCount = Math.max(1, Math.round(length(up) / 0.26))
  const height = length(up) / drawerCount
  return Array.from({ length: drawerCount }, (_, index) => ({ up: [up[0] + index * height, up[0] + (index + 1) * height], isDrawer: true }))
}

function doorPullHeights(door: Span, pulls: PullEnd): Span {
  const size = Math.min(PULL_LENGTH_M, length(door) / 2)
  return pulls === 'top' ? [door[1] - PULL_FROM_EDGE_M - size, door[1] - PULL_FROM_EDGE_M] : [door[0] + PULL_FROM_EDGE_M, door[0] + PULL_FROM_EDGE_M + size]
}

export function cabinet(wall: WallFrame, input: Cabinet): FixturePart[] {
  return [carcass(wall, input), ...fronts(wall, input)]
}

export function toeKick(wall: WallFrame, along: Span, depth: number): FixturePart {
  return part(wall, 'shadow', { along, out: [0, depth - TOE_KICK_SETBACK_M], up: [0, TOE_KICK_M] })
}

export function baseCabinet(wall: WallFrame, along: Span, look: { material: FixtureMaterial; fronts: Fronts } = { material: 'cabinet', fronts: 'drawer over doors' }): FixturePart[] {
  return [toeKick(wall, along, BASE_DEPTH_M), ...cabinet(wall, { along, depth: BASE_DEPTH_M, up: [TOE_KICK_M, BASE_TOP_M], pulls: 'top', ...look })]
}

export function basin(wall: WallFrame, input: { opening: Footprint; rim: number; depth: number; material: FixtureMaterial; body: Footprint; bodyMaterial: FixtureMaterial }): FixturePart[] {
  const { opening, rim, depth, material, body, bodyMaterial } = input
  const liner = 0.012
  const shell: Footprint = { along: inset(opening.along, -liner), out: inset(opening.out, -liner) }
  const floor = rim - depth
  return [
    ...ring(wall, bodyMaterial, body, shell, [floor - liner, rim]),
    ...ring(wall, material, shell, opening, [floor, rim]),
    part(wall, material, { ...shell, up: [floor - liner, floor] }),
  ]
}

export function faucet(wall: WallFrame, input: { center: number; out: number; base: number; height: number; reach: number }): FixturePart[] {
  const { center, out, base, height, reach } = input
  const pipe = 0.028
  return [
    part(wall, 'chrome', { along: around(center, pipe), out: around(out, pipe), up: [base, base + height] }, { shape: 'cylinder' }),
    part(wall, 'chrome', { along: around(center, pipe * 0.8), out: [out, out + reach], up: [base + height - pipe, base + height] }, { round: 0.008 }),
    part(wall, 'chrome', { along: around(center + 0.075, 0.02), out: around(out, 0.05), up: [base, base + 0.03] }, { round: 0.008 }),
  ]
}
