import { dot, type Point2, type WallSegment } from './footprint.ts'

export type OpeningKind = 'window' | 'door' | 'garage'

export type Opening = {
  wallIndex: number
  kind: OpeningKind
  center: number
  bottom: number
  width: number
  height: number
}

export type FacadeInput = {
  walls: WallSegment[]
  levels: number
  wallBase: number
  levelHeight: number
  frontDirection: Point2
}

export const WINDOW_WIDTH_M = 0.9
export const DOOR_WIDTH_M = 0.95
export const DOOR_HEIGHT_M = 2.1
const GARAGE_HEIGHT_M = 2.2
const SINGLE_GARAGE_WIDTH_M = 2.7
const DOUBLE_GARAGE_WIDTH_M = 4.9
const MIN_WALL_FOR_SINGLE_GARAGE_M = 13
const MIN_WALL_FOR_DOUBLE_GARAGE_M = 16
const CORNER_MARGIN_M = 0.75
const DOOR_CLEARANCE_M = 0.6
const WINDOW_PITCH_M = 2.4
const STREET_FACING_COSINE = Math.cos(Math.PI / 4)

type Span = { from: number; to: number }

export function frontWallIndex(walls: WallSegment[], frontDirection: Point2): number {
  const facing = walls.map((wall, index) => ({ index, facing: dot(wall.outward, frontDirection), length: wall.length }))
  const streetFacing = facing.filter((wall) => wall.facing >= STREET_FACING_COSINE && wall.length >= 2.5)
  if (streetFacing.length > 0) {
    return streetFacing.reduce((best, wall) => (wall.length > best.length ? wall : best)).index
  }
  return facing.reduce((best, wall) => (wall.facing > best.facing ? wall : best)).index
}

export function windowSize(levelHeight: number): { sill: number; height: number } {
  return { sill: Math.min(0.9, levelHeight * 0.3), height: Math.min(1.45, levelHeight * 0.5) }
}

export function windowCenters(span: Span): number[] {
  const usable = span.to - span.from
  if (usable < WINDOW_WIDTH_M + 0.2) {
    return []
  }
  const count = Math.max(1, Math.floor(usable / WINDOW_PITCH_M))
  return Array.from({ length: count }, (_, index) => span.from + (usable * (index + 0.5)) / count)
}

export function planOpenings(input: FacadeInput): Opening[] {
  const { walls, levels, wallBase, levelHeight, frontDirection } = input
  const front = frontWallIndex(walls, frontDirection)
  const { sill, height } = windowSize(levelHeight)
  const windowAt = (wallIndex: number, level: number, center: number): Opening => ({
    wallIndex,
    kind: 'window',
    center,
    bottom: wallBase + level * levelHeight + sill,
    width: WINDOW_WIDTH_M,
    height,
  })
  return walls.flatMap((wall, wallIndex) => {
    const fullSpan = { from: CORNER_MARGIN_M, to: wall.length - CORNER_MARGIN_M }
    const levelIndexes = Array.from({ length: levels }, (_, level) => level)
    if (wallIndex !== front) {
      return levelIndexes.flatMap((level) => windowCenters(fullSpan).map((center) => windowAt(wallIndex, level, center)))
    }
    const entry = entryOpenings(wall, wallIndex, wallBase)
    const groundSpans = spansAround(fullSpan, entry)
    const groundWindows = groundSpans.flatMap(windowCenters)
    const upperCenters = [
      ...groundWindows,
      ...entry.flatMap((opening) =>
        opening.kind === 'door'
          ? [opening.center]
          : windowCenters({ from: opening.center - opening.width / 2, to: opening.center + opening.width / 2 }),
      ),
    ].sort((a, b) => a - b)
    return [
      ...entry,
      ...groundWindows.map((center) => windowAt(wallIndex, 0, center)),
      ...levelIndexes.slice(1).flatMap((level) => upperCenters.map((center) => windowAt(wallIndex, level, center))),
    ]
  })
}

function entryOpenings(wall: WallSegment, wallIndex: number, wallBase: number): Opening[] {
  const garageWidth = garageWidthFor(wall.length)
  if (garageWidth === null) {
    return [{ wallIndex, kind: 'door', center: wall.length / 2, bottom: wallBase, width: DOOR_WIDTH_M, height: DOOR_HEIGHT_M }]
  }
  const garageCenter = wall.length - CORNER_MARGIN_M - garageWidth / 2
  const garageStart = garageCenter - garageWidth / 2
  return [
    { wallIndex, kind: 'door', center: (CORNER_MARGIN_M + garageStart - DOOR_CLEARANCE_M) / 2, bottom: wallBase, width: DOOR_WIDTH_M, height: DOOR_HEIGHT_M },
    { wallIndex, kind: 'garage', center: garageCenter, bottom: wallBase, width: garageWidth, height: GARAGE_HEIGHT_M },
  ]
}

function garageWidthFor(wallLength: number): number | null {
  if (wallLength >= MIN_WALL_FOR_DOUBLE_GARAGE_M) {
    return DOUBLE_GARAGE_WIDTH_M
  }
  return wallLength >= MIN_WALL_FOR_SINGLE_GARAGE_M ? SINGLE_GARAGE_WIDTH_M : null
}

function spansAround(span: Span, blockers: Opening[]): Span[] {
  const sorted = [...blockers].sort((a, b) => a.center - b.center)
  const spans: Span[] = []
  let cursor = span.from
  for (const blocker of sorted) {
    spans.push({ from: cursor, to: blocker.center - blocker.width / 2 - DOOR_CLEARANCE_M })
    cursor = blocker.center + blocker.width / 2 + DOOR_CLEARANCE_M
  }
  spans.push({ from: cursor, to: span.to })
  return spans.filter((candidate) => candidate.to > candidate.from)
}
