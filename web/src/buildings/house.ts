import type { SceneBounds } from './camera.ts'
import { normalizedRing, rectangleAlong, wallSegments, type WallSegment } from './footprint.ts'
import { dot, subtract, type Point2 } from './geometry.ts'
import { frontWallIndex, planOpenings, type Opening } from './openings.ts'
import { planRoof, profileAlong, type ProfilePoint, type Roof } from './roof.ts'
import type { Building } from './schemas.ts'

export type HousePlan = {
  ring: Point2[]
  walls: WallSegment[]
  wallTops: ProfilePoint[][]
  roof: Roof
  openings: Opening[]
  frontWall: number
  frontSetback: number
  wallBase: number
  eaveHeight: number
  bounds: SceneBounds
}

export const FOUNDATION_TOP_M = 0.35
export const PARAPET_M = 0.9
const MIN_EAVE_M = 2.6
const YARD_DEPTH_M = 7
const WALL_UNDER_ROOF_M = 0.04
export const SOUTH: Point2 = [0, 1]

export function planHouse(building: Building): HousePlan {
  const streetDirection = building.street_direction ?? SOUTH
  const ring = normalizedRing(building.footprint)
  const walls = wallSegments(ring)
  const eaveHeight = Math.max(building.height_m, MIN_EAVE_M)
  const levelHeight = (eaveHeight - FOUNDATION_TOP_M) / building.levels
  const roof = planRoof({ ring, shape: building.roof_shape, eaveHeight })
  const wallTops = walls.map((wall) =>
    roof.shape === 'flat'
      ? [{ t: 0, y: eaveHeight + PARAPET_M }, { t: 1, y: eaveHeight + PARAPET_M }]
      : profileAlong(roof.planes, wall.start, wall.end).map((point) => ({ ...point, y: point.y - WALL_UNDER_ROOF_M })),
  )
  const openings = planOpenings({ walls, levels: building.levels, wallBase: FOUNDATION_TOP_M, levelHeight, frontDirection: streetDirection })
  const frontWall = frontWallIndex(walls, streetDirection)
  const front = walls[frontWall]
  const deepestReach = Math.max(...ring.map((point) => dot(subtract(point, front.start), front.outward)))
  return {
    ring,
    walls,
    wallTops,
    roof,
    openings,
    frontWall,
    frontSetback: deepestReach + YARD_DEPTH_M,
    wallBase: FOUNDATION_TOP_M,
    eaveHeight,
    bounds: houseBounds(roof, Math.max(roof.peakHeight, eaveHeight + (roof.shape === 'flat' ? PARAPET_M : 0))),
  }
}

export function frontHeading(plan: HousePlan): Point2 {
  return plan.walls[plan.frontWall].outward
}

export type SitePatch = { polygon: Point2[]; height: number; surface: 'asphalt' | 'concrete' }

export function sitePatches(plan: HousePlan, groundHalfSide: number): SitePatch[] {
  const front = plan.walls[plan.frontWall]
  const setback = plan.frontSetback
  const streetEnd = groundHalfSide * 2
  const along = (from: number, to: number, near: number, far: number) =>
    rectangleAlong({ origin: front.start, direction: front.direction, from, to, near, far })
  const entries = plan.openings.filter((opening) => opening.wallIndex === plan.frontWall)
  const door = entries.find((opening) => opening.kind === 'door')
  const garage = entries.find((opening) => opening.kind === 'garage')
  const street: SitePatch[] = [
    { polygon: along(-streetEnd, streetEnd, setback + 1.8, setback + 9.3), height: 0.012, surface: 'asphalt' },
    { polygon: along(-streetEnd, streetEnd, setback, setback + 1.5), height: 0.03, surface: 'concrete' },
    { polygon: along(-streetEnd, streetEnd, setback + 1.5, setback + 1.8), height: 0.05, surface: 'concrete' },
  ]
  const walk: SitePatch[] = door ? [{ polygon: along(door.center - 0.6, door.center + 0.6, 1.6, setback), height: 0.025, surface: 'concrete' }] : []
  const driveway: SitePatch[] = garage
    ? [{ polygon: along(garage.center - garage.width / 2 - 0.4, garage.center + garage.width / 2 + 0.4, 1.95, setback + 1.8), height: 0.022, surface: 'concrete' }]
    : []
  return [...street, ...walk, ...driveway]
}

function houseBounds(roof: Roof, top: number): SceneBounds {
  const xs = roof.outline.map(([x]) => x)
  const zs = roof.outline.map(([, z]) => z)
  const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
  return { center: [(minX + maxX) / 2, top / 2, (minZ + maxZ) / 2], size: [maxX - minX, top, maxZ - minZ] }
}
