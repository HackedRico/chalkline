import { distanceToRing, dot, ringCentroid, shoelaceArea, type Point2, type WallSegment } from './footprint.ts'
import { planHouse, type HousePlan } from './house.ts'
import { frontWallIndex as longestWallFacing, type Opening } from './openings.ts'
import { heightOnPlane, type RoofFace } from './roof.ts'
import type { Building, Placement, Vec3 } from './schemas.ts'
import { cornerBoard, cornerFacing, DOOR_FACE_INSET_M } from './trim.ts'

export const PLACES = [
  'front_wall',
  'back_wall',
  'left_wall',
  'right_wall',
  'front_left_corner',
  'front_right_corner',
  'back_left_corner',
  'back_right_corner',
  'roof',
  'front_door',
] as const

export type Place = (typeof PLACES)[number]

type Side = 'front' | 'back' | 'left' | 'right'

type Feature =
  | { kind: 'wall'; side: Side }
  | { kind: 'corner'; sides: readonly [Side, Side] }
  | { kind: 'roof' }
  | { kind: 'door' }

const FEATURES: Record<Place, Feature> = {
  front_wall: { kind: 'wall', side: 'front' },
  back_wall: { kind: 'wall', side: 'back' },
  left_wall: { kind: 'wall', side: 'left' },
  right_wall: { kind: 'wall', side: 'right' },
  front_left_corner: { kind: 'corner', sides: ['front', 'left'] },
  front_right_corner: { kind: 'corner', sides: ['front', 'right'] },
  back_left_corner: { kind: 'corner', sides: ['back', 'left'] },
  back_right_corner: { kind: 'corner', sides: ['back', 'right'] },
  roof: { kind: 'roof' },
  front_door: { kind: 'door' },
}

const CORNER_PIN_HEIGHT_M = 1
const MIN_CLEAR_STRETCH_M = 0.6
const ROOF_PIN_PULL_TO_STREET = 0.5
const EQUAL_FALL_TOWARD_STREET = 0.05
const TIE = 1e-6

export function placeOnBuilding(building: Building, place: Place): Placement {
  return placeOnPlan(planHouse(building), place)
}

export function placeOnPlan(plan: HousePlan, place: Place): Placement {
  const feature = FEATURES[place]
  const toward = directionsFromStreet(plan)
  switch (feature.kind) {
    case 'wall':
      return onWall(plan, feature.side === 'front' ? plan.frontWall : longestWallFacing(plan.walls, toward[feature.side]))
    case 'corner': {
      const [first, second] = feature.sides
      return onCorner(plan, [toward[first][0] + toward[second][0], toward[first][1] + toward[second][1]])
    }
    case 'roof':
      return onRoof(plan, toward.front)
    case 'door':
      return onFrontDoor(plan)
  }
}

function directionsFromStreet(plan: HousePlan): Record<Side, Point2> {
  const [x, z] = plan.walls[plan.frontWall].outward
  return { front: [x, z], back: [-x, -z], left: [-z, x], right: [z, -x] }
}

function onWall(plan: HousePlan, wallIndex: number): Placement {
  const wall = plan.walls[wallIndex]
  const height = (plan.wallBase + plan.eaveHeight) / 2
  const inTheWay = plan.openings.filter(
    (opening) => opening.wallIndex === wallIndex && opening.bottom <= height && height <= opening.bottom + opening.height,
  )
  return onWallSurface(wall, { along: clearSpotNearMiddle(wall.length, inTheWay), height, inset: 0 })
}

function clearSpotNearMiddle(wallLength: number, openings: Opening[]): number {
  const middle = wallLength / 2
  const edges = [...openings]
    .sort((a, b) => a.center - b.center)
    .flatMap((opening) => [opening.center - opening.width / 2, opening.center + opening.width / 2])
  const stops = [0, ...edges, wallLength]
  const clearMiddles = stops.flatMap((from, index) => {
    const to = stops[index + 1]
    return index % 2 === 0 && to - from >= MIN_CLEAR_STRETCH_M ? [(from + to) / 2] : []
  })
  return clearMiddles.length === 0 ? middle : firstBest(clearMiddles, (candidate) => -Math.abs(candidate - middle))
}

function onFrontDoor(plan: HousePlan): Placement {
  const door = plan.openings.find((opening) => opening.wallIndex === plan.frontWall && opening.kind === 'door')
  if (door === undefined) {
    return onWall(plan, plan.frontWall)
  }
  return onWallSurface(plan.walls[plan.frontWall], {
    along: door.center,
    height: door.bottom + door.height / 2,
    inset: DOOR_FACE_INSET_M,
  })
}

function onWallSurface(wall: WallSegment, spot: { along: number; height: number; inset: number }): Placement {
  const [outX, outZ] = wall.outward
  return {
    position: [
      wall.start[0] + wall.direction[0] * spot.along - outX * spot.inset,
      spot.height,
      wall.start[1] + wall.direction[1] * spot.along - outZ * spot.inset,
    ],
    normal: [outX, 0, outZ],
  }
}

function onCorner(plan: HousePlan, toward: Point2): Placement {
  const index = firstBest([...plan.ring.keys()], (corner) => dot(plan.ring[corner], toward))
  const before = plan.walls[(index + plan.walls.length - 1) % plan.walls.length]
  const after = plan.walls[index]
  const [x, z] = cornerBoard(before, after)?.outerEdge ?? plan.ring[index]
  const [outX, outZ] = cornerFacing(before, after)
  return { position: [x, CORNER_PIN_HEIGHT_M, z], normal: [outX, 0, outZ] }
}

function onRoof(plan: HousePlan, towardStreet: Point2): Placement {
  const face = faceTowardStreet(plan.roof.faces, towardStreet)
  const middle = deepestPoint(face.polygon)
  const reach = clearance(middle, face.polygon) * ROOF_PIN_PULL_TO_STREET
  const spot: Point2 = [middle[0] + towardStreet[0] * reach, middle[1] + towardStreet[1] * reach]
  const { a, b } = face.plane
  const steepness = Math.hypot(a, 1, b)
  const normal: Vec3 = [-a / steepness, 1 / steepness, -b / steepness]
  return { position: [spot[0], heightOnPlane(face.plane, spot), spot[1]], normal }
}

function faceTowardStreet(faces: RoofFace[], towardStreet: Point2): RoofFace {
  const fallTowardStreet = (face: RoofFace) => -dot([face.plane.a, face.plane.b], towardStreet)
  const steepestFall = Math.max(...faces.map(fallTowardStreet))
  const facingStreet = faces.filter((face) => fallTowardStreet(face) >= steepestFall - EQUAL_FALL_TOWARD_STREET)
  return firstBest(facingStreet, (face) => Math.abs(shoelaceArea(face.polygon)))
}

function deepestPoint(polygon: readonly Point2[]): Point2 {
  const betweenCorners = polygon.flatMap((first, index) =>
    polygon.slice(index + 1).map((second): Point2 => [(first[0] + second[0]) / 2, (first[1] + second[1]) / 2]),
  )
  return firstBest([ringCentroid(polygon), ...betweenCorners], (candidate) => clearance(candidate, polygon))
}

function clearance(point: Point2, polygon: readonly Point2[]): number {
  const toEdge = distanceToRing(point, polygon)
  return isInside(point, polygon) ? toEdge : -toEdge
}

function isInside([x, z]: Point2, polygon: readonly Point2[]): boolean {
  return polygon.reduce((inside, [startX, startZ], index) => {
    const [endX, endZ] = polygon[(index + 1) % polygon.length]
    const edgeSpansZ = startZ > z !== endZ > z
    const crossesRay = edgeSpansZ && x < startX + ((z - startZ) * (endX - startX)) / (endZ - startZ)
    return crossesRay ? !inside : inside
  }, false)
}

function firstBest<T>(candidates: readonly T[], score: (candidate: T) => number): T {
  return candidates.reduce((best, candidate) => (score(candidate) > score(best) + TIE ? candidate : best))
}
