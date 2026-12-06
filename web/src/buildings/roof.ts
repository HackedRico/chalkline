import { distanceToRing, isConvex, offsetRing, orientedBoundingBox, shoelaceArea, wallSegments } from './footprint.ts'
import { dot, type Point2 } from './geometry.ts'

export type RoofShape = 'gable' | 'hip' | 'flat'

export type RoofPlane = { a: number; b: number; c: number }

export type RoofFace = { plane: RoofPlane; polygon: Point2[] }

export type Segment3 = readonly [readonly [number, number, number], readonly [number, number, number]]

export type ProfilePoint = { t: number; y: number }

export type Roof = {
  shape: RoofShape
  outline: Point2[]
  planes: RoofPlane[]
  faces: RoofFace[]
  ridges: Segment3[]
  peakHeight: number
}

export const ROOF_PITCH = 0.55
export const ROOF_OVERHANG_M = 0.45
const MAX_ROOF_RISE_M = 4.2

export function planRoof(input: { ring: Point2[]; shape: RoofShape; eaveHeight: number }): Roof {
  const { ring, shape, eaveHeight } = input
  const planes = roofPlanes(ring, shape, eaveHeight)
  const outline = shape === 'flat' ? ring : offsetRing(ring, ROOF_OVERHANG_M)
  const faces = planes
    .map((plane, index) => ({ plane, polygon: faceRegion(outline, planes, index) }))
    .filter((face) => face.polygon.length >= 3 && Math.abs(shoelaceArea(face.polygon)) > 1e-4)
  const peakHeight = Math.max(
    ...faces.flatMap((face) => face.polygon.map((point) => heightOnPlane(face.plane, point))),
  )
  return { shape, outline, planes, faces, ridges: ridgeSegments(faces, outline), peakHeight }
}

export function roofPlanes(ring: Point2[], shape: RoofShape, eaveHeight: number): RoofPlane[] {
  if (shape === 'flat') {
    return [{ a: 0, b: 0, c: eaveHeight }]
  }
  const box = orientedBoundingBox(ring)
  const slope = Math.min(ROOF_PITCH, MAX_ROOF_RISE_M / Math.max(box.halfWidth, 1e-3))
  const longSides = [1, -1].map((side) => {
    const edgePoint: Point2 = [
      box.center[0] + box.minorAxis[0] * box.halfWidth * side,
      box.center[1] + box.minorAxis[1] * box.halfWidth * side,
    ]
    const inward: Point2 = [-box.minorAxis[0] * side, -box.minorAxis[1] * side]
    return planeRisingFrom(edgePoint, inward, eaveHeight, slope)
  })
  if (shape === 'gable') {
    return longSides
  }
  if (isConvex(ring)) {
    return wallSegments(ring).map((wall) =>
      planeRisingFrom(wall.start, [-wall.outward[0], -wall.outward[1]], eaveHeight, slope),
    )
  }
  const shortSides = [1, -1].map((side) => {
    const edgePoint: Point2 = [
      box.center[0] + box.majorAxis[0] * box.halfLength * side,
      box.center[1] + box.majorAxis[1] * box.halfLength * side,
    ]
    const inward: Point2 = [-box.majorAxis[0] * side, -box.majorAxis[1] * side]
    return planeRisingFrom(edgePoint, inward, eaveHeight, slope)
  })
  return [...longSides, ...shortSides]
}

function planeRisingFrom(edgePoint: Point2, inward: Point2, eaveHeight: number, slope: number): RoofPlane {
  return {
    a: slope * inward[0],
    b: slope * inward[1],
    c: eaveHeight - slope * dot(edgePoint, inward),
  }
}

export function heightOnPlane(plane: RoofPlane, [x, z]: Point2): number {
  return plane.a * x + plane.b * z + plane.c
}

export function roofHeightAt(planes: RoofPlane[], point: Point2): number {
  return Math.min(...planes.map((plane) => heightOnPlane(plane, point)))
}

function faceRegion(outline: Point2[], planes: RoofPlane[], index: number): Point2[] {
  const own = planes[index]
  return planes.reduce<Point2[]>((region, other, otherIndex) => {
    if (otherIndex === index || region.length === 0) {
      return region
    }
    const difference = { a: own.a - other.a, b: own.b - other.b, c: own.c - other.c }
    const isConstant = Math.abs(difference.a) < 1e-9 && Math.abs(difference.b) < 1e-9
    if (isConstant) {
      const ownIsLower = difference.c < -1e-9 || (Math.abs(difference.c) <= 1e-9 && index < otherIndex)
      return ownIsLower ? region : []
    }
    return clipBelow(region, difference)
  }, outline)
}

function clipBelow(polygon: Point2[], plane: RoofPlane): Point2[] {
  const clipped: Point2[] = []
  polygon.forEach((current, index) => {
    const next = polygon[(index + 1) % polygon.length]
    const currentValue = heightOnPlane(plane, current)
    const nextValue = heightOnPlane(plane, next)
    if (currentValue <= 0) {
      clipped.push(current)
    }
    if ((currentValue < 0 && nextValue > 0) || (currentValue > 0 && nextValue < 0)) {
      const t = currentValue / (currentValue - nextValue)
      clipped.push([current[0] + (next[0] - current[0]) * t, current[1] + (next[1] - current[1]) * t])
    }
  })
  return clipped
}

export function profileAlong(planes: RoofPlane[], start: Point2, end: Point2): ProfilePoint[] {
  const pointAt = (t: number): Point2 => [start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t]
  const crossings = planes.flatMap((first, i) =>
    planes.slice(i + 1).flatMap((second) => {
      const atStart = heightOnPlane(first, start) - heightOnPlane(second, start)
      const atEnd = heightOnPlane(first, end) - heightOnPlane(second, end)
      const changesSign = (atStart < 0 && atEnd > 0) || (atStart > 0 && atEnd < 0)
      return changesSign ? [atStart / (atStart - atEnd)] : []
    }),
  )
  const ts = [...new Set([0, 1, ...crossings])].sort((x, y) => x - y)
  const points = ts.map((t) => ({ t, y: roofHeightAt(planes, pointAt(t)) }))
  return points.filter((point, index) => {
    if (index === 0 || index === points.length - 1) {
      return true
    }
    const before = points[index - 1]
    const after = points[index + 1]
    const expected = before.y + ((after.y - before.y) * (point.t - before.t)) / (after.t - before.t)
    return Math.abs(expected - point.y) > 1e-6
  })
}

function ridgeSegments(faces: RoofFace[], outline: Point2[]): Segment3[] {
  const seen = new Set<string>()
  return faces.flatMap((face) =>
    face.polygon.flatMap((start, index): Segment3[] => {
      const end = face.polygon[(index + 1) % face.polygon.length]
      const middle: Point2 = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2]
      const isInterior = distanceToRing(middle, outline) > 1e-3
      const key = [start, end]
        .map(([x, z]) => `${x.toFixed(3)},${z.toFixed(3)}`)
        .sort()
        .join('|')
      if (!isInterior || seen.has(key) || Math.hypot(end[0] - start[0], end[1] - start[1]) < 1e-3) {
        return []
      }
      seen.add(key)
      return [
        [
          [start[0], heightOnPlane(face.plane, start), start[1]],
          [end[0], heightOnPlane(face.plane, end), end[1]],
        ],
      ]
    }),
  )
}
