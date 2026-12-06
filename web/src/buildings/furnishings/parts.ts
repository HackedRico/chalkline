import type { RoomWallSide, WallFrame } from '../room.ts'
import type { Vec3 } from '../schemas.ts'

export type Span = readonly [number, number]
export type Box = { min: Vec3; max: Vec3 }
export type Footprint = { along: Span; out: Span }
export type WallBox = Footprint & { up: Span }

export type FixtureMaterial =
  | 'cabinet'
  | 'shadow'
  | 'counter'
  | 'steel'
  | 'chrome'
  | 'darkGlass'
  | 'burner'
  | 'porcelain'
  | 'tile'
  | 'mirror'
  | 'wood'
  | 'fabric'
  | 'cushion'
  | 'linen'
  | 'duvet'
  | 'rug'
  | 'rugBorder'
  | 'lampShade'
  | 'door'
  | 'trim'

export type FixtureShape = 'box' | 'cylinder'
export type FixturePart = { shape: FixtureShape; material: FixtureMaterial; center: Vec3; size: Vec3; round: number }
export type Fixture = { name: string; hidesWith: RoomWallSide | null; parts: FixturePart[] }

const TOUCHING_M = 1e-6

export function toRoomBox(wall: WallFrame, box: WallBox): Box {
  const corner = (along: number, out: number, up: number): Vec3 => [
    wall.start[0] + wall.along[0] * along + wall.inward[0] * out,
    up,
    wall.start[1] + wall.along[1] * along + wall.inward[1] * out,
  ]
  const near = corner(box.along[0], box.out[0], box.up[0])
  const far = corner(box.along[1], box.out[1], box.up[1])
  return {
    min: [Math.min(near[0], far[0]), Math.min(near[1], far[1]), Math.min(near[2], far[2])],
    max: [Math.max(near[0], far[0]), Math.max(near[1], far[1]), Math.max(near[2], far[2])],
  }
}

export function toWallBox(wall: WallFrame, box: Box): WallBox {
  const measure = (axis: readonly [number, number], point: Vec3) => (point[0] - wall.start[0]) * axis[0] + (point[2] - wall.start[1]) * axis[1]
  const ordered = (first: number, second: number): Span => [Math.min(first, second), Math.max(first, second)]
  return {
    along: ordered(measure(wall.along, box.min), measure(wall.along, box.max)),
    out: ordered(measure(wall.inward, box.min), measure(wall.inward, box.max)),
    up: [box.min[1], box.max[1]],
  }
}

export function part(wall: WallFrame, material: FixtureMaterial, box: WallBox, look: { shape?: FixtureShape; round?: number } = {}): FixturePart {
  const { min, max } = toRoomBox(wall, box)
  return {
    shape: look.shape ?? 'box',
    round: look.round ?? 0,
    material,
    center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
    size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
  }
}

export function partBox({ center, size }: FixturePart): Box {
  return {
    min: [center[0] - size[0] / 2, center[1] - size[1] / 2, center[2] - size[2] / 2],
    max: [center[0] + size[0] / 2, center[1] + size[1] / 2, center[2] + size[2] / 2],
  }
}

export function ring(wall: WallFrame, material: FixtureMaterial, outer: Footprint, hole: Footprint, up: Span): FixturePart[] {
  const sides: Footprint[] = [
    { along: [outer.along[0], hole.along[0]], out: outer.out },
    { along: [hole.along[1], outer.along[1]], out: outer.out },
    { along: hole.along, out: [outer.out[0], hole.out[0]] },
    { along: hole.along, out: [hole.out[1], outer.out[1]] },
  ]
  return sides.filter((side) => length(side.along) > TOUCHING_M && length(side.out) > TOUCHING_M).map((side) => part(wall, material, { ...side, up }))
}

export function overlaps(first: Box, second: Box): boolean {
  return [0, 1, 2].every((axis) => first.min[axis] < second.max[axis] - TOUCHING_M && second.min[axis] < first.max[axis] - TOUCHING_M)
}

export function spansOverlap(first: Span, second: Span): boolean {
  return first[0] < second[1] - TOUCHING_M && second[0] < first[1] - TOUCHING_M
}

export function length(span: Span): number {
  return span[1] - span[0]
}

export function middle(span: Span): number {
  return (span[0] + span[1]) / 2
}

export function inset(span: Span, by: number): Span {
  return [span[0] + by, span[1] - by]
}

export function around(center: number, width: number): Span {
  return [center - width / 2, center + width / 2]
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}
