import { useFrame, useThree } from '@react-three/fiber'
import { memo, useMemo, useState } from 'react'
import { Vector3, type Material } from 'three'
import type { AerialPhoto } from './aerial.ts'
import { AerialGround } from './AerialGround.tsx'
import { FIELD_OF_VIEW, groundHalfSide, looksStraightDown } from './camera.ts'
import { useDisposal } from './disposal.ts'
import { offsetRing, ringCentroid } from './footprint.ts'
import { type Point2 } from './geometry.ts'
import { FOUNDATION_TOP_M, PARAPET_M, planHouse, sitePatches, type HousePlan } from './house.ts'
import { Lawn, Plantings } from './Landscape.tsx'
import { houseMaterials, type HouseMaterials } from './materials.ts'
import {
  bandGeometry,
  flatPatchGeometry,
  prismGeometry,
  roofGeometry,
  segmentTransform,
  wallGeometry,
  wallPlacement,
  type Rect,
} from './meshes.ts'
import type { Opening } from './openings.ts'
import { profileAlong } from './roof.ts'
import type { Building } from './schemas.ts'
import { CORNER_BOARD_M, cornerBoard, DOOR_FACE_INSET_M } from './trim.ts'

const WALL_THICKNESS_M = 0.2
const DOOR_SLAB_M = 0.05
const FASCIA_DEPTH_M = 0.24
const TRIM_M = 0.1

export const HouseModel = memo(function HouseModel({ building, aerial }: { building: Building; aerial: AerialPhoto }) {
  const plan = useMemo(() => planHouse(building), [building])
  const materials = houseMaterials()
  return (
    <group>
      <Foundation plan={plan} materials={materials} />
      {plan.walls.map((_, index) => (
        <Facade key={index} plan={plan} wallIndex={index} materials={materials} />
      ))}
      <CornerBoards plan={plan} materials={materials} />
      {plan.roof.shape === 'flat' ? <FlatRoof plan={plan} materials={materials} /> : <PitchedRoof plan={plan} materials={materials} />}
      <Site plan={plan} materials={materials} aerial={aerial} />
    </group>
  )
})

function Foundation({ plan, materials }: { plan: HousePlan; materials: HouseMaterials }) {
  const geometry = useMemo(() => prismGeometry(offsetRing(plan.ring, 0.04), -0.2, FOUNDATION_TOP_M), [plan])
  useDisposal(geometry)
  return <mesh geometry={geometry} material={materials.foundation} castShadow receiveShadow />
}

function Facade({ plan, wallIndex, materials }: { plan: HousePlan; wallIndex: number; materials: HouseMaterials }) {
  const wall = plan.walls[wallIndex]
  const openings = useMemo(() => plan.openings.filter((opening) => opening.wallIndex === wallIndex), [plan, wallIndex])
  const geometry = useMemo(
    () =>
      wallGeometry({
        length: wall.length,
        bottom: FOUNDATION_TOP_M - 0.15,
        profile: plan.wallTops[wallIndex],
        holes: openings,
        thickness: WALL_THICKNESS_M,
      }),
    [plan, wall, wallIndex, openings],
  )
  useDisposal(geometry)
  const { position, rotationY } = wallPlacement(wall.start, wall.direction)
  const isFront = wallIndex === plan.frontWall
  const cladding = plan.roof.shape === 'flat' ? materials.brick : materials.siding
  return (
    <group position={position} rotation-y={rotationY}>
      <mesh geometry={geometry} material={cladding} castShadow receiveShadow />
      {openings.map((opening, index) => (
        <OpeningUnit key={index} opening={opening} materials={materials} withShutters={isFront && plan.roof.shape !== 'flat'} />
      ))}
    </group>
  )
}

function OpeningUnit({ opening, materials, withShutters }: { opening: Opening; materials: HouseMaterials; withShutters: boolean }) {
  switch (opening.kind) {
    case 'window':
      return <WindowUnit rect={opening} materials={materials} withShutters={withShutters} />
    case 'door':
      return <DoorUnit rect={opening} materials={materials} />
    case 'garage':
      return <GarageUnit rect={opening} materials={materials} />
    default: {
      const unreachable: never = opening.kind
      return unreachable
    }
  }
}

function Block({ size, position, material, rotationX = 0 }: { size: [number, number, number]; position: [number, number, number]; material: Material; rotationX?: number }) {
  return (
    <mesh position={position} rotation-x={rotationX} material={material} castShadow receiveShadow>
      <boxGeometry args={size} />
    </mesh>
  )
}

function Casing({ rect, materials, width }: { rect: Rect; materials: HouseMaterials; width: number }) {
  const { center, bottom, height } = rect
  const halfWidth = rect.width / 2
  return (
    <>
      <Block size={[width, height + width, 0.05]} position={[center - halfWidth - width / 2, bottom + (height + width) / 2, -0.025]} material={materials.trim} />
      <Block size={[width, height + width, 0.05]} position={[center + halfWidth + width / 2, bottom + (height + width) / 2, -0.025]} material={materials.trim} />
      <Block size={[rect.width + width * 2 + 0.08, width * 1.4, 0.07]} position={[center, bottom + height + width * 0.7, -0.035]} material={materials.trim} />
    </>
  )
}

function WindowUnit({ rect, materials, withShutters }: { rect: Rect; materials: HouseMaterials; withShutters: boolean }) {
  const { center, bottom, width, height } = rect
  const glassDepth = 0.09
  const sash = 0.05
  return (
    <group>
      <Casing rect={rect} materials={materials} width={TRIM_M} />
      <Block size={[width + TRIM_M * 2 + 0.12, 0.05, 0.12]} position={[center, bottom - 0.025, -0.05]} material={materials.trim} />
      <Block size={[width + 0.04, 0.08, 0.03]} position={[center, bottom - 0.1, -0.015]} material={materials.trim} />
      <mesh position={[center, bottom + height / 2, glassDepth]} rotation-y={Math.PI} material={materials.glass} castShadow>
        <planeGeometry args={[width, height]} />
      </mesh>
      <Block size={[width, sash, 0.04]} position={[center, bottom + sash / 2, glassDepth - 0.02]} material={materials.trim} />
      <Block size={[width, sash, 0.04]} position={[center, bottom + height - sash / 2, glassDepth - 0.02]} material={materials.trim} />
      <Block size={[sash, height, 0.04]} position={[center - width / 2 + sash / 2, bottom + height / 2, glassDepth - 0.02]} material={materials.trim} />
      <Block size={[sash, height, 0.04]} position={[center + width / 2 - sash / 2, bottom + height / 2, glassDepth - 0.02]} material={materials.trim} />
      <Block size={[width, 0.045, 0.05]} position={[center, bottom + height / 2, glassDepth - 0.03]} material={materials.trim} />
      <Block size={[0.022, height, 0.02]} position={[center, bottom + height / 2, glassDepth - 0.015]} material={materials.trim} />
      <Block size={[width, 0.022, 0.02]} position={[center, bottom + height * 0.25, glassDepth - 0.015]} material={materials.trim} />
      <Block size={[width, 0.022, 0.02]} position={[center, bottom + height * 0.75, glassDepth - 0.015]} material={materials.trim} />
      {withShutters &&
        [-1, 1].map((side) => (
          <Block
            key={side}
            size={[width * 0.48, height + 0.06, 0.035]}
            position={[center + side * (width / 2 + TRIM_M + width * 0.24 + 0.02), bottom + height / 2, -0.03]}
            material={materials.shutter}
          />
        ))}
    </group>
  )
}

function DoorUnit({ rect, materials }: { rect: Rect; materials: HouseMaterials }) {
  const { center, bottom, width, height } = rect
  const stoopDepth = 1.3
  return (
    <group>
      <Casing rect={rect} materials={materials} width={0.14} />
      <mesh position={[center, bottom + height / 2, DOOR_FACE_INSET_M + DOOR_SLAB_M / 2]} material={materials.frontDoor} castShadow receiveShadow>
        <boxGeometry args={[width, height, DOOR_SLAB_M]} />
      </mesh>
      <mesh position={[center + width / 2 - 0.1, bottom + 1.0, 0.065]} material={materials.hardware}>
        <sphereGeometry args={[0.035, 16, 12]} />
      </mesh>
      <Block size={[width + 1.4, bottom, stoopDepth]} position={[center, bottom / 2, -stoopDepth / 2]} material={materials.flatwork} />
      <Block size={[width + 1.0, bottom / 2, 0.4]} position={[center, bottom / 4, -stoopDepth - 0.2]} material={materials.flatwork} />
      <PorchLight position={[center - width / 2 - 0.35, bottom + 1.75, -0.08]} materials={materials} />
    </group>
  )
}

function PorchLight({ position, materials }: { position: [number, number, number]; materials: HouseMaterials }) {
  return (
    <group position={position}>
      <Block size={[0.14, 0.26, 0.12]} position={[0, 0, 0]} material={materials.shutter} />
      <Block size={[0.1, 0.18, 0.13]} position={[0, -0.01, 0]} material={materials.hardware} />
    </group>
  )
}

function GarageUnit({ rect, materials }: { rect: Rect; materials: HouseMaterials }) {
  const { center, bottom, width, height } = rect
  const apronLength = 2
  return (
    <group>
      <Casing rect={rect} materials={materials} width={0.14} />
      <mesh position={[center, bottom + height / 2, 0.08]} material={materials.garageDoor} castShadow receiveShadow>
        <boxGeometry args={[width, height, 0.05]} />
      </mesh>
      <Block
        size={[width + 0.6, 0.08, Math.hypot(apronLength, bottom)]}
        position={[center, bottom / 2 - 0.03, -apronLength / 2]}
        rotationX={-Math.atan2(bottom, apronLength)}
        material={materials.flatwork}
      />
    </group>
  )
}

function CornerBoards({ plan, materials }: { plan: HousePlan; materials: HouseMaterials }) {
  return (
    <>
      {plan.ring.map((_, index) => {
        const before = plan.walls[(index + plan.walls.length - 1) % plan.walls.length]
        const after = plan.walls[index]
        const board = cornerBoard(before, after)
        if (board === null) {
          return null
        }
        const top = plan.wallTops[index][0].y - (plan.roof.shape === 'flat' ? 0 : FASCIA_DEPTH_M)
        const height = top - FOUNDATION_TOP_M + 0.05
        const { rotationY } = wallPlacement(after.start, after.direction)
        return (
          <mesh
            key={index}
            position={[board.center[0], FOUNDATION_TOP_M - 0.05 + height / 2, board.center[1]]}
            rotation-y={rotationY}
            material={materials.trim}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[CORNER_BOARD_M, height, CORNER_BOARD_M]} />
          </mesh>
        )
      })}
    </>
  )
}

function PitchedRoof({ plan, materials }: { plan: HousePlan; materials: HouseMaterials }) {
  const roof = useMemo(() => roofGeometry(plan.roof.faces), [plan])
  useDisposal(roof)
  const soffit = useMemo(() => roofGeometry(plan.roof.faces).translate(0, -FASCIA_DEPTH_M + 0.03, 0), [plan])
  useDisposal(soffit)
  return (
    <group>
      <mesh geometry={roof} material={materials.roof} castShadow receiveShadow />
      <mesh geometry={soffit} material={materials.soffit} receiveShadow />
      <Fascia plan={plan} materials={materials} />
      {plan.roof.ridges.map((ridge, index) => {
        const { position, quaternion, length } = segmentTransform(ridge[0], ridge[1])
        return (
          <mesh key={index} position={[position[0], position[1] + 0.02, position[2]]} quaternion={quaternion} material={materials.ridgeCap} castShadow>
            <boxGeometry args={[length + 0.1, 0.07, 0.3]} />
          </mesh>
        )
      })}
      <Chimney plan={plan} materials={materials} />
    </group>
  )
}

function Fascia({ plan, materials }: { plan: HousePlan; materials: HouseMaterials }) {
  const outlineWalls = useMemo(() => {
    const outline = plan.roof.outline
    return outline.map((start, index) => {
      const end = outline[(index + 1) % outline.length]
      const length = Math.hypot(end[0] - start[0], end[1] - start[1])
      const direction: Point2 = [(end[0] - start[0]) / length, (end[1] - start[1]) / length]
      return { start, end, length, direction }
    })
  }, [plan])
  return (
    <>
      {outlineWalls.map((edge, index) => (
        <FasciaBoard key={index} plan={plan} edge={edge} materials={materials} />
      ))}
    </>
  )
}

function FasciaBoard({ plan, edge, materials }: { plan: HousePlan; edge: { start: Point2; end: Point2; length: number; direction: Point2 }; materials: HouseMaterials }) {
  const geometry = useMemo(() => {
    const profile = profileAlong(plan.roof.planes, edge.start, edge.end).map((point) => ({ ...point, y: point.y - 0.012 }))
    return bandGeometry({ length: edge.length, profile, depth: FASCIA_DEPTH_M - 0.01, thickness: 0.05 })
  }, [plan, edge])
  useDisposal(geometry)
  const { position, rotationY } = wallPlacement(edge.start, edge.direction, -0.025)
  return (
    <group position={position} rotation-y={rotationY}>
      <mesh geometry={geometry} material={materials.trim} castShadow receiveShadow />
    </group>
  )
}

function Chimney({ plan, materials }: { plan: HousePlan; materials: HouseMaterials }) {
  const ridge = plan.roof.ridges.reduce<HousePlan['roof']['ridges'][number] | null>(
    (best, candidate) => (best === null || Math.abs(candidate[0][1] - candidate[1][1]) < Math.abs(best[0][1] - best[1][1]) ? candidate : best),
    null,
  )
  if (ridge === null) {
    return null
  }
  const [from, to] = ridge
  const x = from[0] + (to[0] - from[0]) * 0.22
  const z = from[2] + (to[2] - from[2]) * 0.22
  const top = plan.roof.peakHeight + 0.9
  const height = top - plan.eaveHeight
  return (
    <group position={[x, plan.eaveHeight + height / 2, z]}>
      <mesh material={materials.brick} castShadow receiveShadow>
        <boxGeometry args={[0.75, height, 0.75]} />
      </mesh>
      <mesh position={[0, height / 2 + 0.04, 0]} material={materials.foundation} castShadow>
        <boxGeometry args={[0.88, 0.08, 0.88]} />
      </mesh>
    </group>
  )
}

function FlatRoof({ plan, materials }: { plan: HousePlan; materials: HouseMaterials }) {
  const deck = useMemo(() => flatPatchGeometry(plan.ring, plan.eaveHeight), [plan])
  useDisposal(deck)
  const [cx, cz] = ringCentroid(plan.ring)
  return (
    <group>
      <mesh geometry={deck} material={materials.membrane} receiveShadow />
      {plan.walls.map((wall, index) => {
        const { position, rotationY } = wallPlacement(wall.start, wall.direction)
        return (
          <group key={index} position={position} rotation-y={rotationY}>
            <Block
              size={[wall.length + 0.1, 0.08, WALL_THICKNESS_M + 0.1]}
              position={[wall.length / 2, plan.eaveHeight + PARAPET_M + 0.04, WALL_THICKNESS_M / 2 - 0.03]}
              material={materials.foundation}
            />
          </group>
        )
      })}
      <Block size={[1.8, 1.0, 1.2]} position={[cx, plan.eaveHeight + 0.5, cz]} material={materials.equipment} />
      <Block size={[1.0, 0.7, 0.9]} position={[cx + 2.2, plan.eaveHeight + 0.35, cz - 0.6]} material={materials.equipment} />
    </group>
  )
}

function Site({ plan, materials, aerial }: { plan: HousePlan; materials: HouseMaterials; aerial: AerialPhoto }) {
  const fromAbove = useLooksStraightDown()
  const aspect = useThree((state) => state.size.width / Math.max(state.size.height, 1))
  const halfSide = groundHalfSide(plan.bounds, FIELD_OF_VIEW, aspect)
  if (aerial.status === 'ready' && fromAbove) {
    return <AerialGround photo={aerial.texture} halfSide={halfSide} />
  }
  return <InventedSite plan={plan} materials={materials} halfSide={halfSide} />
}

function useLooksStraightDown(): boolean {
  const [fromAbove, setFromAbove] = useState(false)
  const lookDirection = useMemo(() => new Vector3(), [])
  useFrame(({ camera }) => {
    camera.getWorldDirection(lookDirection)
    setFromAbove(looksStraightDown([lookDirection.x, lookDirection.y, lookDirection.z]))
  })
  return fromAbove
}

function InventedSite({ plan, materials, halfSide }: { plan: HousePlan; materials: HouseMaterials; halfSide: number }) {
  const patches = useMemo(() => sitePatches(plan, halfSide), [plan, halfSide])
  return (
    <group>
      <Lawn material={materials.lawn} halfSide={halfSide} />
      {patches.map((patch, index) => (
        <FlatPatch key={index} polygon={patch.polygon} height={patch.height} material={patch.surface === 'asphalt' ? materials.asphalt : materials.flatwork} />
      ))}
      <Plantings plan={plan} materials={materials} />
    </group>
  )
}

function FlatPatch({ polygon, height, material }: { polygon: Point2[]; height: number; material: Material }) {
  const geometry = useMemo(() => flatPatchGeometry(polygon, height), [polygon, height])
  useDisposal(geometry)
  return <mesh geometry={geometry} material={material} receiveShadow />
}
