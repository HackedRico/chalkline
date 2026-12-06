export type Point2 = readonly [number, number]

export type WallSegment = {
  start: Point2
  end: Point2
  length: number
  direction: Point2
  outward: Point2
}

export type OrientedBox = {
  center: Point2
  majorAxis: Point2
  minorAxis: Point2
  halfLength: number
  halfWidth: number
}

const EPSILON = 1e-9

export function shoelaceArea(ring: readonly Point2[]): number {
  let twiceArea = 0
  ring.forEach(([x, z], index) => {
    const [nextX, nextZ] = ring[(index + 1) % ring.length]
    twiceArea += x * nextZ - nextX * z
  })
  return twiceArea / 2
}

export function normalizedRing(ring: readonly Point2[]): Point2[] {
  const withoutClosingPoint = closesOnItself(ring) ? ring.slice(0, -1) : ring
  const deduplicated = withoutClosingPoint.filter((point, index) => {
    const next = withoutClosingPoint[(index + 1) % withoutClosingPoint.length]
    return distance(point, next) > 1e-6
  })
  return shoelaceArea(deduplicated) < 0 ? [...deduplicated].reverse() : [...deduplicated]
}

function closesOnItself(ring: readonly Point2[]): boolean {
  return ring.length > 1 && distance(ring[0], ring[ring.length - 1]) < 1e-6
}

export function ringCentroid(ring: readonly Point2[]): Point2 {
  const area = shoelaceArea(ring)
  if (Math.abs(area) < EPSILON) {
    const sum = ring.reduce<[number, number]>((acc, [x, z]) => [acc[0] + x, acc[1] + z], [0, 0])
    return [sum[0] / ring.length, sum[1] / ring.length]
  }
  let cx = 0
  let cz = 0
  ring.forEach(([x, z], index) => {
    const [nextX, nextZ] = ring[(index + 1) % ring.length]
    const cross = x * nextZ - nextX * z
    cx += (x + nextX) * cross
    cz += (z + nextZ) * cross
  })
  return [cx / (6 * area), cz / (6 * area)]
}

export function wallSegments(ring: readonly Point2[]): WallSegment[] {
  return ring.map((start, index) => {
    const end = ring[(index + 1) % ring.length]
    const length = distance(start, end)
    const direction: Point2 = [(end[0] - start[0]) / length, (end[1] - start[1]) / length]
    return { start, end, length, direction, outward: [direction[1], -direction[0]] }
  })
}

export function isConvex(ring: readonly Point2[]): boolean {
  return ring.every((point, index) => {
    const previous = ring[(index + ring.length - 1) % ring.length]
    const next = ring[(index + 1) % ring.length]
    return cross(subtract(point, previous), subtract(next, point)) >= -1e-6
  })
}

export function orientedBoundingBox(ring: readonly Point2[]): OrientedBox {
  const candidates = wallSegments(ring).map(({ direction }) => boxAlong(ring, direction))
  const smallest = candidates.reduce((best, box) =>
    box.halfLength * box.halfWidth < best.halfLength * best.halfWidth - 1e-6 ? box : best,
  )
  return smallest
}

function boxAlong(ring: readonly Point2[], axis: Point2): OrientedBox {
  const normal: Point2 = [-axis[1], axis[0]]
  const along = ring.map((point) => dot(point, axis))
  const across = ring.map((point) => dot(point, normal))
  const [minAlong, maxAlong] = [Math.min(...along), Math.max(...along)]
  const [minAcross, maxAcross] = [Math.min(...across), Math.max(...across)]
  const midAlong = (minAlong + maxAlong) / 2
  const midAcross = (minAcross + maxAcross) / 2
  const center: Point2 = [
    axis[0] * midAlong + normal[0] * midAcross,
    axis[1] * midAlong + normal[1] * midAcross,
  ]
  const spanAlong = (maxAlong - minAlong) / 2
  const spanAcross = (maxAcross - minAcross) / 2
  return spanAlong >= spanAcross
    ? { center, majorAxis: axis, minorAxis: normal, halfLength: spanAlong, halfWidth: spanAcross }
    : { center, majorAxis: normal, minorAxis: axis, halfLength: spanAcross, halfWidth: spanAlong }
}

export function offsetRing(ring: readonly Point2[], amount: number): Point2[] {
  const walls = wallSegments(ring)
  return ring.map((point, index) => {
    const before = walls[(index + walls.length - 1) % walls.length].outward
    const after = walls[index].outward
    const bisector = normalize([before[0] + after[0], before[1] + after[1]])
    const cosHalfAngle = Math.max(dot(bisector, after), 0.35)
    const reach = amount / cosHalfAngle
    return [point[0] + bisector[0] * reach, point[1] + bisector[1] * reach]
  })
}

export function distanceToRing(point: Point2, ring: readonly Point2[]): number {
  return Math.min(...wallSegments(ring).map((wall) => distanceToSegment(point, wall)))
}

export function distanceToSegment(point: Point2, wall: WallSegment): number {
  const along = Math.min(Math.max(dot(subtract(point, wall.start), wall.direction), 0), wall.length)
  const closest: Point2 = [
    wall.start[0] + wall.direction[0] * along,
    wall.start[1] + wall.direction[1] * along,
  ]
  return distance(point, closest)
}

export function isInsideRing([x, z]: Point2, ring: readonly Point2[]): boolean {
  return ring.reduce((inside, [startX, startZ], index) => {
    const [endX, endZ] = ring[(index + 1) % ring.length]
    const edgeSpansZ = startZ > z !== endZ > z
    const crossesRay = edgeSpansZ && x < startX + ((z - startZ) * (endX - startX)) / (endZ - startZ)
    return crossesRay ? !inside : inside
  }, false)
}

export function dot(a: Point2, b: Point2): number {
  return a[0] * b[0] + a[1] * b[1]
}

export function cross(a: Point2, b: Point2): number {
  return a[0] * b[1] - a[1] * b[0]
}

export function subtract(a: Point2, b: Point2): Point2 {
  return [a[0] - b[0], a[1] - b[1]]
}

export function distance(a: Point2, b: Point2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

export function normalize(vector: Point2): Point2 {
  const length = Math.hypot(vector[0], vector[1])
  return length < EPSILON ? [0, 0] : [vector[0] / length, vector[1] / length]
}

export function rectangleAlong(input: { origin: Point2; direction: Point2; from: number; to: number; near: number; far: number }): Point2[] {
  const { origin, direction, from, to, near, far } = input
  const outward: Point2 = [direction[1], -direction[0]]
  const corner = (along: number, out: number): Point2 => [
    origin[0] + direction[0] * along + outward[0] * out,
    origin[1] + direction[1] * along + outward[1] * out,
  ]
  return [corner(from, near), corner(to, near), corner(to, far), corner(from, far)]
}
