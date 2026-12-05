import { useMemo } from 'react'
import type { Texture } from 'three'
import { AERIAL_SIDE_M } from './aerial.ts'
import { aerialMaterial } from './aerialMaterial.ts'
import { useDisposal } from './disposal.ts'
import { SITE_SIZE_M } from './house.ts'

const FLAT = -Math.PI / 2
const SURROUNDINGS = '#5b6650'
const SHADOW_OPACITY = 0.38

export function AerialGround({ photo }: { photo: Texture }) {
  const material = useMemo(() => aerialMaterial(photo), [photo])
  useDisposal(material)
  return (
    <group>
      <mesh rotation-x={FLAT} position-y={-0.05}>
        <planeGeometry args={[SITE_SIZE_M, SITE_SIZE_M]} />
        <meshBasicMaterial color={SURROUNDINGS} toneMapped={false} />
      </mesh>
      <mesh rotation-x={FLAT} renderOrder={-2} material={material}>
        <planeGeometry args={[AERIAL_SIDE_M, AERIAL_SIDE_M]} />
      </mesh>
      <mesh rotation-x={FLAT} position-y={0.002} renderOrder={-1} receiveShadow>
        <planeGeometry args={[AERIAL_SIDE_M, AERIAL_SIDE_M]} />
        <shadowMaterial opacity={SHADOW_OPACITY} depthWrite={false} />
      </mesh>
    </group>
  )
}
