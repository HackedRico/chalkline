import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { BufferAttribute, IcosahedronGeometry, MeshStandardMaterial, PlaneGeometry, type BufferGeometry, type Mesh } from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { blocksView } from './camera.ts'
import { useDisposal } from './disposal.ts'
import { dot, subtract, type Point2 } from './geometry.ts'
import type { HousePlan } from './house.ts'
import type { HouseMaterials } from './materials.ts'
import type { Vec3 } from './schemas.ts'

const LAWN_SEGMENTS = 200
const SHRUB_SPACING_M = 1.15
const SHRUB_SETBACK_M = 0.8
const CROWN_HEIGHT_M = 5
const CROWN_RADIUS_M = 2.6
const FADED_CROWN_OPACITY = 0.22
const SETTLED_OPACITY_GAP = 0.005

export function Lawn({ material, halfSide }: { material: HouseMaterials['lawn']; halfSide: number }) {
  const geometry = useMemo(() => lawnGeometry(halfSide * 2), [halfSide])
  useDisposal(geometry)
  return <mesh geometry={geometry} material={material} receiveShadow />
}

function lawnGeometry(side: number): BufferGeometry {
  const geometry = new PlaneGeometry(side, side, LAWN_SEGMENTS, LAWN_SEGMENTS)
  geometry.rotateX(-Math.PI / 2)
  const uv = geometry.getAttribute('uv')
  const position = geometry.getAttribute('position')
  const colors = new Float32Array(position.count * 3)
  for (let index = 0; index < position.count; index += 1) {
    uv.setXY(index, uv.getX(index) * side, uv.getY(index) * side)
    const x = position.getX(index)
    const z = position.getZ(index)
    const patchiness = 0.5 + 0.25 * Math.sin(x * 0.13 + Math.sin(z * 0.07) * 2) + 0.25 * Math.sin(z * 0.11 + Math.cos(x * 0.05) * 2.5)
    const tone = 0.86 + patchiness * 0.2
    colors.set([tone * (0.97 + patchiness * 0.06), tone, tone * (0.9 + (1 - patchiness) * 0.08)], index * 3)
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  return geometry
}

export function Plantings({ plan, materials }: { plan: HousePlan; materials: HouseMaterials }) {
  const shrub = useMemo(() => clumpGeometry({ count: 9, spread: [0.45, 0.3, 0.45], blobRadius: 0.32, seed: 3 }), [])
  useDisposal(shrub)
  const crown = useMemo(() => clumpGeometry({ count: 34, spread: [2.1, 1.7, 2.1], blobRadius: 0.85, seed: 11 }), [])
  useDisposal(crown)
  const layout = useMemo(() => plantingLayout(plan), [plan])
  return (
    <group>
      {layout.shrubs.map((spot, index) => (
        <mesh key={index} geometry={shrub} material={materials.hedge} position={[spot.at[0], 0.36 * spot.size, spot.at[1]]} scale={spot.size} rotation-y={spot.turn} castShadow receiveShadow />
      ))}
      {layout.trees.map((spot, index) => (
        <Tree key={index} spot={spot} crown={crown} materials={materials} focus={plan.bounds.center} />
      ))}
    </group>
  )
}

function Tree({ spot, crown, materials, focus }: { spot: Spot; crown: BufferGeometry; materials: HouseMaterials; focus: Vec3 }) {
  const foliage = useMemo(() => {
    const material = materials.foliage.clone()
    material.transparent = true
    return material
  }, [materials.foliage])
  useDisposal(foliage)
  const crownRef = useRef<Mesh>(null)
  const crownCenter: Vec3 = [spot.at[0], CROWN_HEIGHT_M * spot.size, spot.at[1]]
  useFrame(({ camera, invalidate }, delta) => {
    const material = crownRef.current?.material
    if (!(material instanceof MeshStandardMaterial)) {
      return
    }
    const eye: Vec3 = [camera.position.x, camera.position.y, camera.position.z]
    const hidden = blocksView({ eye, focus, center: crownCenter, radius: CROWN_RADIUS_M * spot.size })
    const goal = hidden ? FADED_CROWN_OPACITY : 1
    material.opacity += (goal - material.opacity) * Math.min(1, delta * 6)
    material.depthWrite = material.opacity > 0.95
    if (Math.abs(goal - material.opacity) > SETTLED_OPACITY_GAP) {
      invalidate()
    }
  })
  return (
    <group position={[spot.at[0], 0, spot.at[1]]} scale={spot.size} rotation-y={spot.turn}>
      <mesh position={[0, 1.9, 0]} material={materials.bark} castShadow>
        <cylinderGeometry args={[0.13, 0.22, 3.8, 10]} />
      </mesh>
      <mesh ref={crownRef} geometry={crown} material={foliage} position={[0, CROWN_HEIGHT_M, 0]} castShadow receiveShadow />
    </group>
  )
}

type Spot = { at: Point2; size: number; turn: number }

function plantingLayout(plan: HousePlan): { shrubs: Spot[]; trees: Spot[] } {
  const front = plan.walls[plan.frontWall]
  const at = (along: number, out: number): Point2 => [
    front.start[0] + front.direction[0] * along + front.outward[0] * out,
    front.start[1] + front.direction[1] * along + front.outward[1] * out,
  ]
  const blocked = plan.openings
    .filter((opening) => opening.wallIndex === plan.frontWall && opening.kind !== 'window')
    .map((opening) => ({ from: opening.center - opening.width / 2 - 0.9, to: opening.center + opening.width / 2 + 0.9 }))
  const shrubs: Spot[] = []
  for (let along = 0.8; along < front.length - 0.5; along += SHRUB_SPACING_M) {
    if (!blocked.some((span) => along > span.from && along < span.to)) {
      shrubs.push({ at: at(along, SHRUB_SETBACK_M), size: 0.95 + pseudoRandom(along) * 0.35, turn: pseudoRandom(along * 3) * Math.PI * 2 })
    }
  }
  const depth = -Math.min(...plan.ring.map((point) => dot(subtract(point, front.start), front.outward)))
  const trees: Spot[] = [
    { at: at(front.length + 5, -2), size: 1.05, turn: 0.4 },
    { at: at(front.length * 0.3, -depth - 6), size: 1.2, turn: 2.1 },
    { at: at(-6, -depth * 0.6), size: 0.9, turn: 4.0 },
  ]
  return { shrubs, trees }
}

function pseudoRandom(value: number): number {
  const fraction = Math.sin(value * 12.9898 + 78.233) * 43758.5453
  return fraction - Math.floor(fraction)
}

function clumpGeometry(input: { count: number; spread: [number, number, number]; blobRadius: number; seed: number }): BufferGeometry {
  const { count, spread, blobRadius, seed } = input
  const blobs = Array.from({ length: count }, (_, index) => {
    const random = (salt: number) => pseudoRandom(seed * 97 + index * 13 + salt)
    const theta = random(1) * Math.PI * 2
    const phi = Math.acos(2 * random(2) - 1)
    const reach = Math.cbrt(random(3)) * 0.85
    const radius = blobRadius * (0.65 + random(4) * 0.55)
    const blob = mergeVertices(new IcosahedronGeometry(radius, 3).deleteAttribute('normal').deleteAttribute('uv'))
    roughen(blob, seed + index)
    blob.translate(
      Math.sin(phi) * Math.cos(theta) * spread[0] * reach,
      Math.cos(phi) * spread[1] * reach,
      Math.sin(phi) * Math.sin(theta) * spread[2] * reach,
    )
    return blob
  })
  const merged = mergeGeometries(blobs)
  merged.computeVertexNormals()
  blobs.forEach((blob) => blob.dispose())
  return merged
}

function roughen(geometry: BufferGeometry, seed: number): void {
  const position = geometry.getAttribute('position')
  for (let index = 0; index < position.count; index += 1) {
    const [x, y, z] = [position.getX(index), position.getY(index), position.getZ(index)]
    const bump = 0.93 + pseudoRandom(x * 17.1 + y * 31.7 + z * 11.3 + seed) * 0.12
    position.setXYZ(index, x * bump, y * bump, z * bump)
  }
}
