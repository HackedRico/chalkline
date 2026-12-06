import { expect, test } from 'vitest'
import {
  azimuthOf,
  blocksView,
  clearCenterShift,
  clearShare,
  EXTERIOR_CAMERA,
  farPlane,
  FIELD_OF_VIEW,
  fitDistance,
  fogRange,
  furthestDistance,
  groundHalfSide,
  headingFrom,
  isSameView,
  looksStraightDown,
  outlookFrom,
  poseFacingPin,
  poseForPin,
  ROOM_CAMERA,
  seesFromAbove,
  targetFence,
  tiltAngle,
  turnAngle,
  viewPose,
  zoomedDistance,
  type CameraPose,
  type SceneBounds,
  type ViewName,
} from './camera.ts'
import type { Vec3 } from './schemas.ts'

const house: SceneBounds = { center: [0, 4, 0], size: [13, 9, 9] }
const metropolitanMuseum: SceneBounds = { center: [0.67, 2.05, 6.25], size: [288, 4.1, 346] }
const SOUTH: [number, number] = [0, 1]
const WEST: [number, number] = [-1, 0]

function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

test('with the street to the south each named view looks from its own side of the building', () => {
  const pose = (view: 'front' | 'back' | 'left' | 'right') =>
    viewPose({ view, bounds: house, front: SOUTH, fovDegrees: 35, aspect: 1.6 }).position

  expect(pose('front')[2]).toBeGreaterThan(0)
  expect(pose('back')[2]).toBeLessThan(0)
  expect(pose('left')[0]).toBeLessThan(0)
  expect(pose('right')[0]).toBeGreaterThan(0)
})

test('with the street to the west the front view stands in the street and left and right are the sides seen from there', () => {
  const pose = (view: 'front' | 'back' | 'left' | 'right') =>
    viewPose({ view, bounds: house, front: WEST, fovDegrees: 35, aspect: 1.6 }).position

  expect(pose('front')[0]).toBeLessThan(0)
  expect(pose('back')[0]).toBeGreaterThan(0)
  expect(pose('left')[2]).toBeLessThan(0)
  expect(pose('right')[2]).toBeGreaterThan(0)
})

test('the front view shows the front wall at a three quarter angle', () => {
  const { position, target } = viewPose({ view: 'front', bounds: house, front: WEST, fovDegrees: 35, aspect: 1.6 })
  const turn = Math.atan2(Math.abs(position[2] - target[2]), Math.abs(position[0] - target[0]))

  expect(turn).toBeGreaterThan((20 * Math.PI) / 180)
  expect(turn).toBeLessThan((40 * Math.PI) / 180)
})

test('the top view looks down from above the building', () => {
  const { position, target } = viewPose({ view: 'top', bounds: house, front: SOUTH, fovDegrees: 35, aspect: 1.6 })

  expect(position[1] - target[1]).toBeGreaterThan(0.99 * distance(position, target))
})

test('a view stands far enough back to keep every corner of the building in frame', () => {
  const { position, target } = viewPose({ view: 'front', bounds: house, front: SOUTH, fovDegrees: 35, aspect: 1.6 })
  const look = unit(subtract(target, position))
  const corners = [-1, 1].flatMap((sx) =>
    [0, 1].flatMap((sy) =>
      [-1, 1].map((sz): Vec3 => [house.center[0] + (sx * house.size[0]) / 2, sy * house.size[1], house.center[2] + (sz * house.size[2]) / 2]),
    ),
  )

  const right = unit(cross(look, [0, 1, 0]))
  const up = cross(right, look)
  const tanHalfVertical = Math.tan((35 / 2) * (Math.PI / 180))

  for (const corner of corners) {
    const toCorner = subtract(corner, position)
    const depth = dotProduct(toCorner, look)
    expect(Math.abs(dotProduct(toCorner, up) / depth)).toBeLessThanOrEqual(tanHalfVertical)
    expect(Math.abs(dotProduct(toCorner, right) / depth)).toBeLessThanOrEqual(tanHalfVertical * 1.6)
  }
})

function dotProduct(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

function unit(vector: Vec3): Vec3 {
  const length = Math.hypot(...vector)
  return [vector[0] / length, vector[1] / length, vector[2] / length]
}

test('a narrow viewport stands further back than a wide one', () => {
  const wide = viewPose({ view: 'front', bounds: house, front: SOUTH, fovDegrees: 35, aspect: 2 })
  const narrow = viewPose({ view: 'front', bounds: house, front: SOUTH, fovDegrees: 35, aspect: 0.5 })

  expect(distance(narrow.position, narrow.target)).toBeGreaterThan(distance(wide.position, wide.target))
})

test('flying to a wall pin faces the wall from outside and a little above', () => {
  const pose = poseFacingPin({ position: [-6.1, 3, 0], normal: [-1, 0, 0], distance: 8, fallbackHeading: [0, 1] })

  expect(pose.target).toEqual([-6.1, 3, 0])
  expect(pose.position[0]).toBeLessThan(-12)
  expect(pose.position[1]).toBeGreaterThan(3)
  expect(distance(pose.position, pose.target)).toBeCloseTo(8)
})

test('flying to a floor or ceiling pin keeps the heading the viewer already had', () => {
  const floor = poseFacingPin({ position: [0, 0, 0], normal: [0, 1, 0], distance: 4, fallbackHeading: [1, 0] })
  const ceiling = poseFacingPin({ position: [0, 2.6, 0], normal: [0, -1, 0], distance: 4, fallbackHeading: [0, 1] })

  expect(floor.position[0]).toBeGreaterThan(0)
  expect(floor.position[1]).toBeGreaterThan(2)
  expect(ceiling.position[2]).toBeGreaterThan(0)
  expect(ceiling.position[1]).toBeGreaterThan(2.6)
})

test('a selected outside pin is framed from its own side with most of the building in view', () => {
  const fit = fitDistance(house, 35, 1.6)
  const pin: { position: Vec3; normal: Vec3 } = { position: [-6.5, 3, 0], normal: [-1, 0, 0] }
  const pose = poseForPin({ pin, bounds: house, reach: EXTERIOR_CAMERA.pinReach, fovDegrees: 35, aspect: 1.6, fallbackHeading: [0, 1] })

  expect(pose.position[0]).toBeLessThan(-6.5)
  expect(distance(pose.position, pose.target)).toBeGreaterThanOrEqual(Math.max(18, 0.85 * fit) - 1e-6)
  expect(pose.target[0]).toBeCloseTo(-6.5 * 0.6)
  expect(pose.position[1] - pose.target[1]).toBeGreaterThanOrEqual(Math.sin((22 * Math.PI) / 180) * distance(pose.position, pose.target) - 1e-6)
})

test('a selected room pin stands back three quarters of the way that fits the room', () => {
  const room: SceneBounds = { center: [0, 1.3, 0], size: [5.5, 2.6, 4.4] }
  const pin: { position: Vec3; normal: Vec3 } = { position: [0, 1.3, -2.2], normal: [0, 0, 1] }
  const pose = poseForPin({ pin, bounds: room, reach: ROOM_CAMERA.pinReach, fovDegrees: 35, aspect: 1.6, fallbackHeading: [0, 1] })

  expect(pose.position[2]).toBeGreaterThan(0)
  expect(distance(pose.position, pose.target)).toBeCloseTo(0.75 * fitDistance(room, 35, 1.6))
})

test('a tree between the eye and the building blocks the view and one beside or behind it does not', () => {
  const eye: Vec3 = [0, 2, 30]
  const focus: Vec3 = [0, 2, 0]

  expect(blocksView({ eye, focus, center: [1, 3, 15], radius: 2.5 })).toBe(true)
  expect(blocksView({ eye, focus, center: [8, 3, 15], radius: 2.5 })).toBe(false)
  expect(blocksView({ eye, focus, center: [0, 3, -10], radius: 2.5 })).toBe(false)
})

test('the heading points from the target toward the camera on the ground plane', () => {
  expect(headingFrom([10, 5, 0], [0, 0, 0])).toEqual([1, 0])
  expect(headingFrom([0, 9, 0], [0, 0, 0])).toEqual([0, 1])
})

test('the top view looks straight down and the side views do not', () => {
  const look = (view: 'front' | 'top') => {
    const { position, target } = viewPose({ view, bounds: house, front: [0, 1], fovDegrees: 35, aspect: 1.6 })
    return subtract(target, position)
  }

  expect(looksStraightDown(look('top'))).toBe(true)
  expect(looksStraightDown(look('front'))).toBe(false)
  expect(looksStraightDown([0, -1, 1])).toBe(false)
})

function azimuthAt({ position, target }: CameraPose): number {
  return Math.atan2(position[0] - target[0], position[2] - target[2])
}

function polarAt({ position, target }: CameraPose): number {
  return Math.acos((position[1] - target[1]) / distance(position, target))
}

function shareOfFrame(pose: CameraPose, corner: Vec3, fovDegrees: number, aspect: number): { across: number; upward: number } {
  const look = unit(subtract(pose.target, pose.position))
  const right = unit(cross(look, [0, 1, 0]))
  const up = cross(right, look)
  const toCorner = subtract(corner, pose.position)
  const depth = dotProduct(toCorner, look)
  const halfHeight = Math.tan((fovDegrees / 2) * (Math.PI / 180))
  return { across: Math.abs(dotProduct(toCorner, right) / depth) / (halfHeight * aspect), upward: Math.abs(dotProduct(toCorner, up) / depth) / halfHeight }
}

function cornersOf(bounds: SceneBounds): Vec3[] {
  return [-1, 1].flatMap((sx) => [0, 1].flatMap((sy) => [-1, 1].map((sz): Vec3 => [bounds.center[0] + (sx * bounds.size[0]) / 2, sy * bounds.size[1], bounds.center[2] + (sz * bounds.size[2]) / 2])))
}

test('the model opens on the front and each named view is named for the wall it faces', () => {
  const outlookOf = (view: ViewName, front: [number, number]) => outlookFrom(azimuthAt(viewPose({ view, bounds: house, front, fovDegrees: 35, aspect: 1.6 })), front)

  for (const front of [SOUTH, WEST]) {
    expect(outlookOf('front', front)).toBe('front')
    expect(outlookOf('right', front)).toBe('right')
    expect(outlookOf('back', front)).toBe('back')
    expect(outlookOf('left', front)).toBe('left')
  }
})

test('steps to the left from the opening view show the front right corner, then the right side, and steps to the right the other corner', () => {
  const opening = azimuthAt(viewPose({ view: 'front', bounds: house, front: WEST, fovDegrees: 35, aspect: 1.6 }))

  expect(outlookFrom(opening + turnAngle('left'), WEST)).toBe('front_right_corner')
  expect(outlookFrom(opening + 2 * turnAngle('left'), WEST)).toBe('right')
  expect(outlookFrom(opening + 2 * turnAngle('right'), WEST)).toBe('front_left_corner')
})

test('a step right undoes a step left and whole turns change nothing', () => {
  expect(turnAngle('left') + turnAngle('right')).toBeCloseTo(0)
  expect(outlookFrom(azimuthOf(SOUTH) + 4 * Math.PI, SOUTH)).toBe('front')
  expect(outlookFrom(azimuthOf(SOUTH) - Math.PI, SOUTH)).toBe('back')
})

test('tilting up raises the camera toward the top view and tilting down undoes it', () => {
  const side = polarAt(viewPose({ view: 'front', bounds: house, front: SOUTH, fovDegrees: 35, aspect: 1.6 }))

  expect(side + tiltAngle('up')).toBeLessThan(side)
  expect(tiltAngle('up') + tiltAngle('down')).toBeCloseTo(0)
})

test('zooming in moves closer, zooming out undoes it and neither passes the limits', () => {
  const closer = zoomedDistance({ distance: 20, zoom: 'in', nearest: 3, furthest: 60 })

  expect(closer).toBeLessThan(20)
  expect(zoomedDistance({ distance: closer, zoom: 'out', nearest: 3, furthest: 60 })).toBeCloseTo(20)
  expect(zoomedDistance({ distance: 3.2, zoom: 'in', nearest: 3, furthest: 60 })).toBe(3)
  expect(zoomedDistance({ distance: 58, zoom: 'out', nearest: 3, furthest: 60 })).toBe(60)
})

test('the top view counts as seen from above and the opening view does not', () => {
  const polarOf = (view: ViewName) => polarAt(viewPose({ view, bounds: house, front: SOUTH, fovDegrees: 35, aspect: 1.6 }))

  expect(seesFromAbove(polarOf('top'))).toBe(true)
  expect(seesFromAbove(polarOf('front'))).toBe(false)
})

test('a view is the start view until the camera turns or zooms away from it', () => {
  const start = viewPose({ view: 'front', bounds: house, front: SOUTH, fovDegrees: 35, aspect: 1.6 })
  const settled: CameraPose = { position: [start.position[0] + 0.01, start.position[1], start.position[2]], target: start.target }
  const zoomedIn: CameraPose = { position: [start.position[0] * 0.75, start.position[1] * 0.75, start.position[2] * 0.75], target: start.target }

  expect(isSameView(settled, start)).toBe(true)
  expect(isSameView(viewPose({ view: 'right', bounds: house, front: SOUTH, fovDegrees: 35, aspect: 1.6 }), start)).toBe(false)
  expect(isSameView(zoomedIn, start)).toBe(false)
})

test('with controls over part of the view the building fits inside the part left clear', () => {
  const phoneBand = { width: 390, height: 388 }
  const clear = clearShare(phoneBand, { top: 52, right: 0, bottom: 56, left: 80 })
  const aspect = phoneBand.width / phoneBand.height
  const pose = viewPose({ view: 'front', bounds: house, front: SOUTH, fovDegrees: 35, aspect, clear })
  const uncovered = viewPose({ view: 'front', bounds: house, front: SOUTH, fovDegrees: 35, aspect })

  expect(clear.width).toBeCloseTo(310 / 390)
  expect(clear.height).toBeCloseTo(280 / 388)
  expect(distance(pose.position, pose.target)).toBeGreaterThan(distance(uncovered.position, uncovered.target))
  for (const corner of cornersOf(house)) {
    const share = shareOfFrame(pose, corner, 35, aspect)
    expect(share.across).toBeLessThanOrEqual(clear.width)
    expect(share.upward).toBeLessThanOrEqual(clear.height)
  }
})

test('the middle of the clear part sits half the covered width away from the middle of the view', () => {
  expect(clearCenterShift({ top: 52, right: 0, bottom: 56, left: 80 })).toEqual([40, -2])
  expect(clearCenterShift({ top: 0, right: 0, bottom: 0, left: 0 })).toEqual([0, 0])
})

test('a view not measured yet counts as all clear', () => {
  expect(clearShare({ width: 0, height: 0 }, { top: 52, right: 0, bottom: 56, left: 80 })).toEqual({ width: 1, height: 1 })
})

test('the top view stands back far enough to show the lot around the building', () => {
  const pose = viewPose({ view: 'top', bounds: house, front: SOUTH, fovDegrees: 35, aspect: 1.6 })

  for (const corner of cornersOf(house)) {
    const share = shareOfFrame(pose, corner, 35, 1.6)
    expect(Math.max(share.across, share.upward)).toBeLessThanOrEqual(0.7)
  }
})

test.each([
  ['a house', house],
  ['a building the size of the Metropolitan Museum of Art', metropolitanMuseum],
])('the ground reaches past every spot the camera sees before the fog hides it, for %s', (_, bounds) => {
  const fovDegrees = FIELD_OF_VIEW
  const fogFar = fogRange(bounds).far
  const fence = targetFence(bounds, EXTERIOR_CAMERA.fenceM)
  const targets: Vec3[] = [bounds.center, ...[fence.min[0], fence.max[0]].flatMap((x) => [fence.min[2], fence.max[2]].map((z): Vec3 => [x, 0, z]))]
  const unfoggedOffGround: Vec3[] = []

  for (const aspect of [0.46, 1.6, 2.4]) {
    const halfSide = groundHalfSide(bounds, fovDegrees, aspect)
    const reach = furthestDistance(bounds, fovDegrees, aspect)
    const tanHalfVertical = Math.tan((fovDegrees / 2) * (Math.PI / 180))
    for (const target of targets) {
      for (let azimuthDegrees = 0; azimuthDegrees < 360; azimuthDegrees += 15) {
        for (const elevationDegrees of [4, 10, 20, 35, 50, 70, 89]) {
          const [azimuth, elevation] = [azimuthDegrees * (Math.PI / 180), elevationDegrees * (Math.PI / 180)]
          const back: Vec3 = [Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation)]
          const eye: Vec3 = [target[0] + back[0] * reach, target[1] + back[1] * reach, target[2] + back[2] * reach]
          const look: Vec3 = [-back[0], -back[1], -back[2]]
          const right = unit(cross(look, [0, 1, 0]))
          const up = cross(right, look)
          for (const across of [-1, -0.5, 0, 0.5, 1]) {
            for (const upward of [-1, -0.5, 0, 0.5, 1]) {
              const ray: Vec3 = [0, 1, 2].map((axis) => look[axis] + right[axis] * across * tanHalfVertical * aspect + up[axis] * upward * tanHalfVertical) as Vec3
              const depth = ray[1] < 0 ? -eye[1] / ray[1] : Infinity
              const hit: Vec3 = [eye[0] + ray[0] * depth, 0, eye[2] + ray[2] * depth]
              if (depth < fogFar && Math.max(Math.abs(hit[0]), Math.abs(hit[2])) > halfSide) {
                unfoggedOffGround.push(hit)
              }
            }
          }
        }
      }
    }
  }

  expect(unfoggedOffGround.slice(0, 3)).toEqual([])
  expect(farPlane(bounds)).toBeGreaterThanOrEqual(fogFar)
})
