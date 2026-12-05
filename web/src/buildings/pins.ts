import type { Point2 } from './footprint.ts'
import type { PinStatus, Placement, Vec3 } from './schemas.ts'

export const PIN_COLORS: Record<PinStatus, string> = {
  included: '#1B5FC1',
  excluded: '#8A938D',
  done: '#17201C',
}

const BADGE_CROWDING_PX = 32
const BADGE_PUSH_PX = 18

export function placementFromHit(input: { point: Vec3; normal: Vec3; rayDirection: Vec3 }): Placement {
  const { point, normal, rayDirection } = input
  const length = Math.hypot(...normal)
  const unit: Vec3 = length < 1e-9 ? [0, 1, 0] : [normal[0] / length, normal[1] / length, normal[2] / length]
  const facesRay = unit[0] * rayDirection[0] + unit[1] * rayDirection[1] + unit[2] * rayDirection[2] <= 0
  const towardViewer: Vec3 = facesRay ? unit : [-unit[0], -unit[1], -unit[2]]
  return { position: mapVec3(point, roundToThousandth), normal: mapVec3(towardViewer, roundToThousandth) }
}

function mapVec3([x, y, z]: Vec3, transform: (value: number) => number): Vec3 {
  return [transform(x), transform(y), transform(z)]
}

export function spreadBadges(points: readonly Point2[]): Point2[] {
  const spread = points.map((point): Point2 => [point[0], point[1]])
  for (let first = 0; first < points.length; first += 1) {
    for (let second = first + 1; second < points.length; second += 1) {
      const dx = points[second][0] - points[first][0]
      const dy = points[second][1] - points[first][1]
      const gap = Math.hypot(dx, dy)
      if (gap >= BADGE_CROWDING_PX) {
        continue
      }
      const [ux, uy] = gap < 1e-6 ? [1, 0] : [dx / gap, dy / gap]
      const half = BADGE_PUSH_PX / 2
      spread[first] = [spread[first][0] - ux * half, spread[first][1] - uy * half]
      spread[second] = [spread[second][0] + ux * half, spread[second][1] + uy * half]
    }
  }
  return spread
}

function roundToThousandth(value: number): number {
  return Math.round(value * 1000) / 1000 || 0
}
