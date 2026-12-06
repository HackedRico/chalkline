import type { Span } from '../geometry.ts'
import type { WallFrame } from '../room.ts'
import { inset, part, type FixturePart } from './parts.ts'

export const RUG_THICKNESS_M = 0.012

const BORDER_M = 0.1
const PILE_M = 0.004

export function rug(wall: WallFrame, along: Span, out: Span): FixturePart[] {
  return [
    part(wall, 'rugBorder', { along, out, up: [0, RUG_THICKNESS_M - PILE_M] }),
    part(wall, 'rug', { along: inset(along, BORDER_M), out: inset(out, BORDER_M), up: [RUG_THICKNESS_M - PILE_M, RUG_THICKNESS_M] }),
  ]
}
