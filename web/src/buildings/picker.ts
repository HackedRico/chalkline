import type { LonLat, Near } from './schemas.ts'

export type PickerView = { center: LonLat; sideM: number }
export type Box = { west: number; south: number; east: number; north: number }
export type Fraction = { x: number; y: number }

const METERS_PER_DEGREE = (6_371_008.8 * Math.PI) / 180
const PICK_DECIMALS = 6
const BOX_DECIMALS = 7
export const PICKER_SIDES_M = [150, 300, 600, 1200, 2400] as const
const STARTING_SIDE_M: Record<Near['pinpoints'], number> = { street: 600, area: 2400 }

export function startingView(near: Near): PickerView {
  return { center: { lon: near.lon, lat: near.lat }, sideM: STARTING_SIDE_M[near.pinpoints] }
}

function spanOf({ center, sideM }: PickerView): { lon: number; lat: number } {
  const lat = sideM / METERS_PER_DEGREE
  return { lon: lat / Math.cos((center.lat * Math.PI) / 180), lat }
}

function rounded(degrees: number, decimals: number): number {
  return Number(degrees.toFixed(decimals))
}

export function boxOf(view: PickerView): Box {
  const span = spanOf(view)
  const { lon, lat } = view.center
  return {
    west: rounded(lon - span.lon / 2, BOX_DECIMALS),
    south: rounded(lat - span.lat / 2, BOX_DECIMALS),
    east: rounded(lon + span.lon / 2, BOX_DECIMALS),
    north: rounded(lat + span.lat / 2, BOX_DECIMALS),
  }
}

/** Return the spot at a fraction of the photo, measured from its top left corner. */
export function spotAt(view: PickerView, at: Fraction): LonLat {
  const span = spanOf(view)
  return {
    lon: rounded(view.center.lon + (at.x - 0.5) * span.lon, PICK_DECIMALS),
    lat: rounded(view.center.lat - (at.y - 0.5) * span.lat, PICK_DECIMALS),
  }
}

export function fractionOf(view: PickerView, spot: LonLat): Fraction {
  const span = spanOf(view)
  return {
    x: 0.5 + (spot.lon - view.center.lon) / span.lon,
    y: 0.5 - (spot.lat - view.center.lat) / span.lat,
  }
}

export function isOnPhoto({ x, y }: Fraction): boolean {
  return x >= 0 && x <= 1 && y >= 0 && y <= 1
}

/** Return the view after the photo moves by a fraction of its size, right and down positive. */
export function panned(view: PickerView, moved: Fraction): PickerView {
  const span = spanOf(view)
  const center = {
    lon: view.center.lon - moved.x * span.lon,
    lat: view.center.lat + moved.y * span.lat,
  }
  return { ...view, center }
}

export function zoomed(view: PickerView, steps: 1 | -1): PickerView | null {
  const sides: readonly number[] = PICKER_SIDES_M
  const sideM = sides[sides.indexOf(view.sideM) - steps]
  return sideM === undefined ? null : { ...view, sideM }
}
