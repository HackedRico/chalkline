import { memo, useMemo } from 'react'
import type { Material } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { useDisposal } from './disposal.ts'
import type { Fixture, FixturePart } from './furnishings/parts.ts'
import { fixtureMaterials } from './materials.ts'

const TOO_FLAT_TO_CAST_A_SHADOW_M = 0.02
const CYLINDER_SIDES = 32
const ROUNDING_STEPS = 3

export function RoomFixtures({ fixtures }: { fixtures: Fixture[] }) {
  return (
    <>
      {fixtures.map((fixture, index) => (
        <FixtureMeshes key={`${fixture.name}-${index}`} fixture={fixture} />
      ))}
    </>
  )
}

const FixtureMeshes = memo(function FixtureMeshes({ fixture }: { fixture: Fixture }) {
  const materials = fixtureMaterials()
  return (
    <group name={fixture.name}>
      {fixture.parts.map((part, index) => (
        <PartMesh key={index} part={part} material={materials[part.material]} />
      ))}
    </group>
  )
})

function PartMesh({ part, material }: { part: FixturePart; material: Material }) {
  const castsShadow = part.size[1] > TOO_FLAT_TO_CAST_A_SHADOW_M
  if (part.shape === 'cylinder') {
    return (
      <mesh position={part.center} scale={part.size} material={material} castShadow={castsShadow} receiveShadow>
        <cylinderGeometry args={[0.5, 0.5, 1, CYLINDER_SIDES]} />
      </mesh>
    )
  }
  if (part.round > 0) {
    return <RoundedPart part={part} material={material} castsShadow={castsShadow} />
  }
  return (
    <mesh position={part.center} material={material} castShadow={castsShadow} receiveShadow>
      <boxGeometry args={part.size} />
    </mesh>
  )
}

function RoundedPart({ part, material, castsShadow }: { part: FixturePart; material: Material; castsShadow: boolean }) {
  const [width, height, depth] = part.size
  const geometry = useMemo(() => {
    const radius = Math.min(part.round, Math.min(width, height, depth) / 2)
    return new RoundedBoxGeometry(width, height, depth, ROUNDING_STEPS, radius)
  }, [part.round, width, height, depth])
  useDisposal(geometry)
  return <mesh position={part.center} geometry={geometry} material={material} castShadow={castsShadow} receiveShadow />
}
