import {
  BufferGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Path,
  Quaternion,
  Shape,
  ShapeGeometry,
  ShapeUtils,
  Vector2,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Point2 } from './footprint.ts'
import type { ProfilePoint, RoofFace } from './roof.ts'
import type { Vec3 } from './schemas.ts'

export type Rect = { center: number; bottom: number; width: number; height: number }

export type Placement3 = { position: Vec3; rotationY: number }

export function wallPlacement(start: Point2, direction: Point2, outwardOffset = 0): Placement3 {
  const outward: Point2 = [direction[1], -direction[0]]
  return {
    position: [start[0] + outward[0] * outwardOffset, 0, start[1] + outward[1] * outwardOffset],
    rotationY: Math.atan2(-direction[1], direction[0]),
  }
}

export function wallGeometry(input: {
  length: number
  bottom: number
  profile: ProfilePoint[]
  holes: Rect[]
  thickness: number
  extendEnds?: number
}): BufferGeometry {
  const { length, bottom, profile, holes, thickness, extendEnds = 0 } = input
  const shape = new Shape()
  shape.moveTo(-extendEnds, bottom)
  shape.lineTo(length + extendEnds, bottom)
  const top = [...profile].reverse().map((point) => new Vector2(point.t * length, point.y))
  top[0].x += extendEnds
  top[top.length - 1].x -= extendEnds
  top.forEach((point) => shape.lineTo(point.x, point.y))
  shape.closePath()
  shape.holes = holes.map(rectPath)
  return new ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false })
}

function rectPath(rect: Rect): Path {
  const left = rect.center - rect.width / 2
  const right = rect.center + rect.width / 2
  const path = new Path()
  path.moveTo(left, rect.bottom)
  path.lineTo(left, rect.bottom + rect.height)
  path.lineTo(right, rect.bottom + rect.height)
  path.lineTo(right, rect.bottom)
  path.closePath()
  return path
}

export function bandGeometry(input: { length: number; profile: ProfilePoint[]; depth: number; thickness: number }): BufferGeometry {
  const { length, profile, depth, thickness } = input
  const upper = profile.map((point) => new Vector2(point.t * length, point.y))
  const lower = [...profile].reverse().map((point) => new Vector2(point.t * length, point.y - depth))
  return new ExtrudeGeometry(new Shape([...upper, ...lower]), { depth: thickness, bevelEnabled: false })
}

export function roofGeometry(faces: RoofFace[]): BufferGeometry {
  const parts = faces.map((face) => {
    const { a, b, c } = face.plane
    const normal = new Vector3(-a, 1, -b).normalize()
    const slope = Math.hypot(a, b)
    const uphill: Point2 = slope < 1e-9 ? [0, -1] : [a / slope, b / slope]
    const along: Point2 = [-uphill[1], uphill[0]]
    const stretch = Math.sqrt(1 + slope * slope)
    const contour = face.polygon.map(([x, z]) => new Vector2(x, z))
    const triangles = ShapeUtils.triangulateShape(contour, [])
    const positions: number[] = []
    const normals: number[] = []
    const uvs: number[] = []
    for (const triangle of triangles) {
      const corners = triangle.map((index) => face.polygon[index])
      const [p0, p1, p2] = corners
      const facesUp = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]) < 0
      for (const [x, z] of facesUp ? corners : [p0, p2, p1]) {
        positions.push(x, a * x + b * z + c, z)
        normals.push(normal.x, normal.y, normal.z)
        uvs.push(x * along[0] + z * along[1], (x * uphill[0] + z * uphill[1]) * stretch)
      }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
    geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    return geometry
  })
  return mergeGeometries(parts)
}

export function flatPatchGeometry(polygon: Point2[], height: number): BufferGeometry {
  const geometry = new ShapeGeometry(new Shape(polygon.map(([x, z]) => new Vector2(x, -z))))
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, height, 0)
  return geometry
}

export function prismGeometry(ring: Point2[], bottom: number, top: number): BufferGeometry {
  const geometry = new ExtrudeGeometry(new Shape(ring.map(([x, z]) => new Vector2(x, -z))), {
    depth: top - bottom,
    bevelEnabled: false,
  })
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, bottom, 0)
  return geometry
}

export function segmentTransform(from: readonly [number, number, number], to: readonly [number, number, number]): { position: Vec3; quaternion: Quaternion; length: number } {
  const start = new Vector3(...from)
  const end = new Vector3(...to)
  const direction = end.clone().sub(start)
  const length = direction.length()
  const quaternion = new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), direction.normalize())
  const middle = start.add(end).multiplyScalar(0.5)
  return { position: [middle.x, middle.y, middle.z], quaternion, length }
}
