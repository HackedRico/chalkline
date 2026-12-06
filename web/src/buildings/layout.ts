import type { Point2 } from './geometry.ts'

export type Size = { width: number; height: number }

export type ScreenBox = { left: number; top: number; right: number; bottom: number }

export type Insets = { top: number; right: number; bottom: number; left: number }

type Edge = keyof Insets

const LARGEST_EDGE_BAND_SHARE = 0.45
const CALLOUT_GAP_PX = 30
const CALLOUT_EDGE_PX = 8
const PIN_REACH_PX = 24

export function coveredEdges(area: Size, covers: readonly ScreenBox[]): Insets {
  const covered: Insets = { top: 0, right: 0, bottom: 0, left: 0 }
  for (const cover of covers) {
    const band = cheapestBand(area, cover)
    if (band !== null) {
      covered[band.edge] = Math.max(covered[band.edge], band.depth)
    }
  }
  return covered
}

function cheapestBand(area: Size, cover: ScreenBox): { edge: Edge; depth: number } | null {
  const bands: { edge: Edge; depth: number; share: number }[] = [
    { edge: 'top', depth: cover.bottom, share: cover.bottom / area.height },
    { edge: 'bottom', depth: area.height - cover.top, share: (area.height - cover.top) / area.height },
    { edge: 'left', depth: cover.right, share: cover.right / area.width },
    { edge: 'right', depth: area.width - cover.left, share: (area.width - cover.left) / area.width },
  ]
  const cheapest = bands.reduce((best, band) => (band.share < best.share ? band : best))
  return cheapest.share > 0 && cheapest.share <= LARGEST_EDGE_BAND_SHARE ? cheapest : null
}

export function clearBox(area: Size, covered: Insets): ScreenBox {
  return { left: covered.left, top: covered.top, right: area.width - covered.right, bottom: area.height - covered.bottom }
}

export function calloutSpot(input: { pin: Point2; label: Size; within: ScreenBox; blocked: readonly ScreenBox[] }): Point2 {
  const { pin, label, within, blocked } = input
  const [x, y] = pin
  const beside = y - label.height / 2
  const centered = x - label.width / 2
  const wanted: Point2[] = [
    [x + CALLOUT_GAP_PX, beside],
    [x - CALLOUT_GAP_PX - label.width, beside],
    [centered, y + CALLOUT_GAP_PX],
    [centered, y - CALLOUT_GAP_PX - label.height],
  ]
  const pinBox: ScreenBox = { left: x - PIN_REACH_PX, top: y - PIN_REACH_PX, right: x + PIN_REACH_PX, bottom: y + PIN_REACH_PX }
  const keepOff = [...blocked, pinBox]
  const spots = wanted.map((spot) => keptInside(spot, label, within))
  const hidden = spots.map((spot) => overlapWith(boxAt(spot, label), keepOff))
  return spots[hidden.indexOf(Math.min(...hidden))]
}

function keptInside([left, top]: Point2, label: Size, within: ScreenBox): Point2 {
  return [
    Math.max(within.left + CALLOUT_EDGE_PX, Math.min(left, within.right - label.width - CALLOUT_EDGE_PX)),
    Math.max(within.top + CALLOUT_EDGE_PX, Math.min(top, within.bottom - label.height - CALLOUT_EDGE_PX)),
  ]
}

function boxAt([left, top]: Point2, size: Size): ScreenBox {
  return { left, top, right: left + size.width, bottom: top + size.height }
}

function overlapWith(box: ScreenBox, others: readonly ScreenBox[]): number {
  return others.reduce((total, other) => {
    const width = Math.min(box.right, other.right) - Math.max(box.left, other.left)
    const height = Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top)
    return width > 0 && height > 0 ? total + width * height : total
  }, 0)
}
