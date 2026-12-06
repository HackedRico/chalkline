import { clamp, type Point2 } from './geometry.ts'
import type { Insets, Size } from './layout.ts'
import type { Vec3 } from './schemas.ts'

export type ViewName = 'front' | 'back' | 'left' | 'right' | 'top'

export type CameraPose = { position: Vec3; target: Vec3 }

export type SceneBounds = { center: Vec3; size: Vec3 }

export type ClearShare = { width: number; height: number }

export type Fog = { near: number; far: number }

export type Fence = { min: Vec3; max: Vec3 }

export type PinReach = { fitShare: number; leastM: number }

export type SpaceCamera = { nearestM: number; maxPolarAngle: number; fenceM: number; pinReach: PinReach }

export const VIEW_NAMES: readonly ViewName[] = ['front', 'back', 'left', 'right', 'top']

export const FIELD_OF_VIEW = 32

const DEGREE = Math.PI / 180
const SIDE_VIEW_ELEVATION = 16 * DEGREE
const TOP_VIEW_ELEVATION = 88 * DEGREE
const PLAN_VIEW_MIN_ELEVATION = 62 * DEGREE
const THREE_QUARTER_TURN = 28 * DEGREE
const FIT_MARGIN = 0.92
const VIEW_FILL = 0.9
const TOP_VIEW_STAND_BACK = 1.4
const SMALLEST_CLEAR_SHARE = 0.3
const WHOLE_VIEW: ClearShare = { width: 1, height: 1 }
const MIN_PIN_ELEVATION = 22 * DEGREE
const MAX_PIN_ELEVATION = 42 * DEGREE
const PIN_AIM_PULL = 0.4
const FURTHEST_FIT_SHARE = 2.4
const FOG_NEAR_M = 70
const FOG_FAR_M = 190
const FOG_NEAR_RADII = 6
const FOG_FAR_RADII = 14
const SKY_FAR_M = 3000

export const ROOM_CAMERA: SpaceCamera = { nearestM: 0.8, maxPolarAngle: 84 * DEGREE, fenceM: 2, pinReach: { fitShare: 0.75, leastM: 0 } }

export const EXTERIOR_CAMERA: SpaceCamera = { nearestM: 3, maxPolarAngle: 86 * DEGREE, fenceM: 12, pinReach: { fitShare: 0.85, leastM: 18 } }

const TURN_FROM_FRONT: Record<ViewName, number> = {
  front: 0,
  right: 90 * DEGREE,
  back: 180 * DEGREE,
  left: 270 * DEGREE,
  top: 0,
}

export function azimuthOf(heading: Point2): number {
  return Math.atan2(heading[0], heading[1])
}

export function looksStraightDown(lookDirection: Vec3): boolean {
  return -lookDirection[1] >= Math.sin(PLAN_VIEW_MIN_ELEVATION) * Math.hypot(...lookDirection)
}

export function boundingRadius(bounds: SceneBounds): number {
  const [x, y, z] = bounds.size
  return Math.hypot(x, y, z) / 2
}

export function fitDistance(bounds: SceneBounds, fovDegrees: number, aspect: number): number {
  const halfVertical = (fovDegrees * DEGREE) / 2
  const halfHorizontal = Math.atan(Math.tan(halfVertical) * aspect)
  const limitingHalfAngle = Math.min(halfVertical, halfHorizontal)
  return (boundingRadius(bounds) / Math.sin(limitingHalfAngle)) * FIT_MARGIN
}

export function furthestDistance(bounds: SceneBounds, fovDegrees: number, aspect: number): number {
  return fitDistance(bounds, fovDegrees, aspect) * FURTHEST_FIT_SHARE
}

export function targetFence(bounds: SceneBounds, margin: number): Fence {
  const [halfX, halfZ] = [bounds.size[0] / 2 + margin, bounds.size[2] / 2 + margin]
  return {
    min: [bounds.center[0] - halfX, 0, bounds.center[2] - halfZ],
    max: [bounds.center[0] + halfX, bounds.size[1] + margin, bounds.center[2] + halfZ],
  }
}

export function fogRange(bounds: SceneBounds): Fog {
  const radius = boundingRadius(bounds)
  return { near: Math.max(FOG_NEAR_M, radius * FOG_NEAR_RADII), far: Math.max(FOG_FAR_M, radius * FOG_FAR_RADII) }
}

export function groundHalfSide(bounds: SceneBounds, fovDegrees: number, aspect: number): number {
  const fence = targetFence(bounds, EXTERIOR_CAMERA.fenceM)
  const furthestTarget = Math.max(...[fence.min[0], fence.max[0], fence.min[2], fence.max[2]].map(Math.abs))
  const cornerTangent = Math.tan((fovDegrees * DEGREE) / 2) * Math.hypot(1, aspect)
  const fadedOutAlongCorner = fogRange(bounds).far * Math.hypot(1, cornerTangent)
  return furthestTarget + furthestDistance(bounds, fovDegrees, aspect) + fadedOutAlongCorner
}

export function farPlane(bounds: SceneBounds): number {
  return Math.max(SKY_FAR_M, fogRange(bounds).far)
}

export function clearShare(area: Size, covered: Insets): ClearShare {
  if (area.width <= 0 || area.height <= 0) {
    return WHOLE_VIEW
  }
  return {
    width: Math.max(SMALLEST_CLEAR_SHARE, 1 - (covered.left + covered.right) / area.width),
    height: Math.max(SMALLEST_CLEAR_SHARE, 1 - (covered.top + covered.bottom) / area.height),
  }
}

export function clearCenterShift(covered: Insets): Point2 {
  return [(covered.left - covered.right) / 2, (covered.top - covered.bottom) / 2]
}

export function viewPose(input: { view: ViewName; bounds: SceneBounds; front: Point2; fovDegrees: number; aspect: number; clear?: ClearShare }): CameraPose {
  const { view, bounds, front, fovDegrees, aspect, clear = WHOLE_VIEW } = input
  const target: Vec3 = [bounds.center[0], bounds.size[1] * 0.4, bounds.center[2]]
  const elevation = view === 'top' ? TOP_VIEW_ELEVATION : SIDE_VIEW_ELEVATION
  const azimuth = azimuthOf(front) + TURN_FROM_FRONT[view] + (view === 'top' ? 0 : THREE_QUARTER_TURN)
  const closest = closestStandOff({ bounds, target, azimuth, elevation, fovDegrees, aspect, clear })
  return { position: orbitPoint(target, azimuth, elevation, view === 'top' ? closest * TOP_VIEW_STAND_BACK : closest), target }
}

function closestStandOff(input: { bounds: SceneBounds; target: Vec3; azimuth: number; elevation: number; fovDegrees: number; aspect: number; clear: ClearShare }): number {
  const { bounds, target, azimuth, elevation, fovDegrees, aspect, clear } = input
  const halfHeight = Math.tan((fovDegrees * DEGREE) / 2) * clear.height * VIEW_FILL
  const halfWidth = Math.tan((fovDegrees * DEGREE) / 2) * aspect * clear.width * VIEW_FILL
  const towardCamera: Vec3 = [Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation)]
  const screenRight: Vec3 = [Math.cos(azimuth), 0, -Math.sin(azimuth)]
  const screenUp: Vec3 = [-Math.sin(azimuth) * Math.sin(elevation), Math.cos(elevation), -Math.cos(azimuth) * Math.sin(elevation)]
  const standOffs = groundedCorners(bounds).map((corner) => {
    const fromTarget: Vec3 = [corner[0] - target[0], corner[1] - target[1], corner[2] - target[2]]
    const reach = Math.max(Math.abs(dot(fromTarget, screenRight)) / halfWidth, Math.abs(dot(fromTarget, screenUp)) / halfHeight)
    return dot(fromTarget, towardCamera) + reach
  })
  return Math.max(...standOffs)
}

function groundedCorners(bounds: SceneBounds): Vec3[] {
  const [halfX, halfZ] = [bounds.size[0] / 2, bounds.size[2] / 2]
  return [-1, 1].flatMap((sideX) => [0, bounds.size[1]].flatMap((y) => [-1, 1].map((sideZ): Vec3 => [bounds.center[0] + sideX * halfX, y, bounds.center[2] + sideZ * halfZ])))
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function orbitPoint(target: Vec3, azimuth: number, elevation: number, distance: number): Vec3 {
  const horizontal = Math.cos(elevation) * distance
  return [
    target[0] + Math.sin(azimuth) * horizontal,
    target[1] + Math.sin(elevation) * distance,
    target[2] + Math.cos(azimuth) * horizontal,
  ]
}

export function poseFacingPin(input: {
  position: Vec3
  normal: Vec3
  distance: number
  fallbackHeading: Point2
}): CameraPose {
  const { position, normal, distance, fallbackHeading } = input
  const horizontalLength = Math.hypot(normal[0], normal[2])
  const heading: Point2 =
    horizontalLength >= 0.3 ? [normal[0] / horizontalLength, normal[2] / horizontalLength] : fallbackHeading
  const elevation = clamp(Math.asin(clamp(normal[1], -1, 1)), MIN_PIN_ELEVATION, MAX_PIN_ELEVATION)
  const horizontal = Math.cos(elevation) * distance
  return {
    position: [
      position[0] + heading[0] * horizontal,
      Math.max(position[1] + Math.sin(elevation) * distance, 0.6),
      position[2] + heading[1] * horizontal,
    ],
    target: position,
  }
}

export function poseForPin(input: {
  pin: { position: Vec3; normal: Vec3 }
  bounds: SceneBounds
  reach: PinReach
  fovDegrees: number
  aspect: number
  fallbackHeading: Point2
}): CameraPose {
  const { pin, bounds, reach, fovDegrees, aspect, fallbackHeading } = input
  const distance = Math.max(reach.leastM, fitDistance(bounds, fovDegrees, aspect) * reach.fitShare)
  const aim: Vec3 = [
    pin.position[0] + (bounds.center[0] - pin.position[0]) * PIN_AIM_PULL,
    pin.position[1] + (bounds.center[1] - pin.position[1]) * PIN_AIM_PULL,
    pin.position[2] + (bounds.center[2] - pin.position[2]) * PIN_AIM_PULL,
  ]
  return poseFacingPin({ position: aim, normal: pin.normal, distance, fallbackHeading })
}

export type TurnDirection = 'left' | 'right'

export type Zoom = 'in' | 'out'

export type Tilt = 'up' | 'down'

export const OUTLOOKS = ['front', 'front_right_corner', 'right', 'back_right_corner', 'back', 'back_left_corner', 'left', 'front_left_corner'] as const

export type Outlook = (typeof OUTLOOKS)[number]

const TURN_STEP = 30 * DEGREE
const TILT_STEP = 12 * DEGREE
const ZOOM_IN_SHARE = 0.75
const QUARTER_TURN = 90 * DEGREE
const WALL_HALF_SPAN = 30 * DEGREE
const SAME_VIEW_SHARE = 0.02

export function turnAngle(turn: TurnDirection): number {
  return turn === 'left' ? TURN_STEP : -TURN_STEP
}

export function tiltAngle(tilt: Tilt): number {
  return tilt === 'up' ? -TILT_STEP : TILT_STEP
}

export function zoomedDistance(input: { distance: number; zoom: Zoom; nearest: number; furthest: number }): number {
  const { distance, zoom, nearest, furthest } = input
  return clamp(zoom === 'in' ? distance * ZOOM_IN_SHARE : distance / ZOOM_IN_SHARE, nearest, furthest)
}

export function outlookFrom(azimuth: number, front: Point2): Outlook {
  const turn = wrapTurn(azimuth - azimuthOf(front))
  const wall = Math.round(turn / QUARTER_TURN)
  const pastWall = turn - wall * QUARTER_TURN
  const eighth = Math.abs(pastWall) <= WALL_HALF_SPAN ? wall * 2 : wall * 2 + Math.sign(pastWall)
  return OUTLOOKS[(eighth + OUTLOOKS.length) % OUTLOOKS.length]
}

function wrapTurn(angle: number): number {
  const fullTurn = 4 * QUARTER_TURN
  return ((angle % fullTurn) + fullTurn) % fullTurn
}

export function seesFromAbove(polarAngle: number): boolean {
  return QUARTER_TURN - polarAngle >= PLAN_VIEW_MIN_ELEVATION
}

export function isSameView(view: CameraPose, other: CameraPose): boolean {
  const slack = distanceBetween(other.position, other.target) * SAME_VIEW_SHARE
  return distanceBetween(view.position, other.position) <= slack && distanceBetween(view.target, other.target) <= slack
}

function distanceBetween(from: Vec3, to: Vec3): number {
  return Math.hypot(from[0] - to[0], from[1] - to[1], from[2] - to[2])
}

export function headingFrom(from: Vec3, to: Vec3): Point2 {
  const dx = from[0] - to[0]
  const dz = from[2] - to[2]
  const length = Math.hypot(dx, dz)
  return length < 1e-6 ? [0, 1] : [dx / length, dz / length]
}

export function blocksView(input: { eye: Vec3; focus: Vec3; center: Vec3; radius: number }): boolean {
  const { eye, focus, center, radius } = input
  const sight: Vec3 = [focus[0] - eye[0], focus[1] - eye[1], focus[2] - eye[2]]
  const toCenter: Vec3 = [center[0] - eye[0], center[1] - eye[1], center[2] - eye[2]]
  const sightLengthSquared = sight[0] ** 2 + sight[1] ** 2 + sight[2] ** 2
  const along = (sight[0] * toCenter[0] + sight[1] * toCenter[1] + sight[2] * toCenter[2]) / sightLengthSquared
  if (along <= 0 || along >= 1) {
    return false
  }
  const closest: Vec3 = [eye[0] + sight[0] * along, eye[1] + sight[1] * along, eye[2] + sight[2] * along]
  return Math.hypot(center[0] - closest[0], center[1] - closest[1], center[2] - closest[2]) < radius
}
