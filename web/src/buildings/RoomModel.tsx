import { useFrame } from '@react-three/fiber'
import { memo, useEffect, useMemo, useState } from 'react'
import { PlaneGeometry, type Material } from 'three'
import { useDisposal } from './disposal.ts'
import type { Point2 } from './footprint.ts'
import { fixturesInView, furnish } from './furnishings/furnish.ts'
import { roomMaterials, type RoomMaterials } from './materials.ts'
import { RoomFixtures } from './RoomFixtures.tsx'
import { wallGeometry, wallPlacement, type Rect } from './meshes.ts'
import { hiddenSurfaces, roomOpenings, roomWalls, type RoomOpening, type RoomWall, type RoomWallSide } from './room.ts'
import type { Room } from './schemas.ts'

const WALL_THICKNESS_M = 0.14
const STUB_HEIGHT_M = 0.12
const BASEBOARD_HEIGHT_M = 0.11
const SLAB_DEPTH_M = 0.18

export const RoomModel = memo(function RoomModel({ room }: { room: Room }) {
  const materials = roomMaterials()
  const hidden = useHiddenSurfaces(room)
  const walls = useMemo(() => {
    const openings = roomOpenings(room)
    return roomWalls(room).map((wall) => ({ wall, openings: openings.filter((opening) => opening.side === wall.side) }))
  }, [room])
  const fixtures = useMemo(() => furnish(room), [room])
  const fixturesShown = useMemo(() => fixturesInView(fixtures, hidden.walls), [fixtures, hidden])
  return (
    <group>
      <Floor room={room} materials={materials} />
      <RoomFixtures fixtures={fixturesShown} />
      {walls.map(({ wall, openings }) => (
        <RoomWallMesh key={wall.side} wall={wall} openings={openings} isCut={hidden.walls.has(wall.side)} materials={materials} />
      ))}
      {hidden.ceiling ? (
        <mesh position={[0, room.height_m, 0]} rotation-x={Math.PI / 2} material={materials.cutCeiling} raycast={() => null} renderOrder={1}>
          <planeGeometry args={[room.width_m, room.depth_m]} />
        </mesh>
      ) : (
        <mesh position={[0, room.height_m, 0]} rotation-x={Math.PI / 2} material={materials.ceiling} receiveShadow>
          <planeGeometry args={[room.width_m, room.depth_m]} />
        </mesh>
      )}
    </group>
  )
})

function useHiddenSurfaces(room: Room): { walls: Set<RoomWallSide>; ceiling: boolean } {
  const [hidden, setHidden] = useState(() => ({ walls: new Set<RoomWallSide>(['south', 'east']), ceiling: true }))
  useFrame(({ camera }) => {
    const next = hiddenSurfaces(room, [camera.position.x, camera.position.y, camera.position.z])
    const changed = next.ceiling !== hidden.ceiling || next.walls.size !== hidden.walls.size || [...next.walls].some((side) => !hidden.walls.has(side))
    if (changed) {
      setHidden(next)
    }
  })
  return hidden
}

function Floor({ room, materials }: { room: Room; materials: RoomMaterials }) {
  const geometry = useMemo(() => {
    const plane = new PlaneGeometry(room.width_m, room.depth_m)
    const uv = plane.getAttribute('uv')
    for (let index = 0; index < uv.count; index += 1) {
      uv.setXY(index, uv.getX(index) * room.width_m, uv.getY(index) * room.depth_m)
    }
    plane.rotateX(-Math.PI / 2)
    return plane
  }, [room.width_m, room.depth_m])
  useDisposal(geometry)
  const outer = WALL_THICKNESS_M * 2
  return (
    <group>
      <mesh geometry={geometry} material={room.kind === 'bathroom' ? materials.tileFloor : materials.floor} receiveShadow />
      <mesh position={[0, -SLAB_DEPTH_M / 2 - 0.001, 0]} material={materials.slab} castShadow receiveShadow>
        <boxGeometry args={[room.width_m + outer, SLAB_DEPTH_M, room.depth_m + outer]} />
      </mesh>
    </group>
  )
}

function RoomWallMesh({ wall, openings, isCut, materials }: { wall: RoomWall; openings: RoomOpening[]; isCut: boolean; materials: RoomMaterials }) {
  const direction: Point2 = [-wall.outward[1], wall.outward[0]]
  const start: Point2 = [wall.center[0] - (direction[0] * wall.length) / 2, wall.center[2] - (direction[1] * wall.length) / 2]
  const height = isCut ? STUB_HEIGHT_M : wall.height
  const geometry = useMemo(
    () =>
      wallGeometry({
        length: wall.length,
        bottom: 0,
        profile: [
          { t: 0, y: height },
          { t: 1, y: height },
        ],
        holes: isCut ? [] : openings.filter((opening) => opening.kind === 'window'),
        thickness: WALL_THICKNESS_M,
        extendEnds: WALL_THICKNESS_M,
      }),
    [wall, openings, isCut, height],
  )
  useDisposal(geometry)
  const { position, rotationY } = wallPlacement(start, direction, WALL_THICKNESS_M)
  const door = isCut ? undefined : openings.find((opening) => opening.kind === 'door')
  const innerFace = WALL_THICKNESS_M
  return (
    <group position={position} rotation-y={rotationY}>
      {door ? (
        <WallWithDoorway door={door} wall={wall} materials={materials} />
      ) : (
        <mesh geometry={geometry} material={materials.wall} castShadow receiveShadow />
      )}
      <mesh position={[wall.length / 2, height + 0.004, WALL_THICKNESS_M / 2]} material={materials.cut}>
        <boxGeometry args={[wall.length + WALL_THICKNESS_M * 2, 0.008, WALL_THICKNESS_M + 0.002]} />
      </mesh>
      {!isCut && <Baseboards wall={wall} door={door} innerFace={innerFace} material={materials.trim} />}
      {!isCut &&
        openings.map((opening, index) =>
          opening.kind === 'door' ? (
            <InteriorDoor key={index} rect={opening} innerFace={innerFace} materials={materials} />
          ) : (
            <InteriorWindow key={index} rect={opening} innerFace={innerFace} materials={materials} />
          ),
        )}
    </group>
  )
}

function WallWithDoorway({ door, wall, materials }: { door: RoomOpening; wall: RoomWall; materials: RoomMaterials }) {
  const left = door.center - door.width / 2
  const right = door.center + door.width / 2
  const pieces = useMemo(() => {
    const flat = (y: number) => [
      { t: 0, y },
      { t: 1, y },
    ]
    return [
      { offset: -WALL_THICKNESS_M, geometry: wallGeometry({ length: left + WALL_THICKNESS_M, bottom: 0, profile: flat(wall.height), holes: [], thickness: WALL_THICKNESS_M }) },
      { offset: right, geometry: wallGeometry({ length: wall.length - right + WALL_THICKNESS_M, bottom: 0, profile: flat(wall.height), holes: [], thickness: WALL_THICKNESS_M }) },
      { offset: left, geometry: wallGeometry({ length: door.width, bottom: door.height, profile: flat(wall.height), holes: [], thickness: WALL_THICKNESS_M }) },
    ]
  }, [left, right, door, wall])
  useEffect(() => () => pieces.forEach((piece) => piece.geometry.dispose()), [pieces])
  return (
    <>
      {pieces.map((piece, index) => (
        <mesh key={index} position-x={piece.offset} geometry={piece.geometry} material={materials.wall} castShadow receiveShadow />
      ))}
    </>
  )
}

function Baseboards({ wall, door, innerFace, material }: { wall: RoomWall; door: RoomOpening | undefined; innerFace: number; material: Material }) {
  const spans = door
    ? [
        { from: 0, to: door.center - door.width / 2 - 0.08 },
        { from: door.center + door.width / 2 + 0.08, to: wall.length },
      ]
    : [{ from: 0, to: wall.length }]
  return (
    <>
      {spans
        .filter((span) => span.to - span.from > 0.05)
        .map((span, index) => (
          <mesh key={index} position={[(span.from + span.to) / 2, BASEBOARD_HEIGHT_M / 2, innerFace + 0.008]} material={material} castShadow receiveShadow>
            <boxGeometry args={[span.to - span.from, BASEBOARD_HEIGHT_M, 0.016]} />
          </mesh>
        ))}
    </>
  )
}

function Trim({ size, position, material }: { size: [number, number, number]; position: [number, number, number]; material: Material }) {
  return (
    <mesh position={position} material={material} castShadow receiveShadow>
      <boxGeometry args={size} />
    </mesh>
  )
}

function InteriorCasing({ rect, innerFace, material, fromFloor }: { rect: Rect; innerFace: number; material: Material; fromFloor: boolean }) {
  const casing = 0.075
  const left = rect.center - rect.width / 2
  const right = rect.center + rect.width / 2
  const sideHeight = rect.height + casing
  const sideBottom = fromFloor ? 0 : rect.bottom - casing
  const sideSpan = fromFloor ? sideHeight : sideHeight + casing
  return (
    <>
      <Trim size={[casing, sideSpan, 0.02]} position={[left - casing / 2, sideBottom + sideSpan / 2, innerFace + 0.01]} material={material} />
      <Trim size={[casing, sideSpan, 0.02]} position={[right + casing / 2, sideBottom + sideSpan / 2, innerFace + 0.01]} material={material} />
      <Trim size={[rect.width + casing * 2 + 0.02, casing, 0.024]} position={[rect.center, rect.bottom + rect.height + casing / 2, innerFace + 0.012]} material={material} />
    </>
  )
}

function InteriorWindow({ rect, innerFace, materials }: { rect: Rect; innerFace: number; materials: RoomMaterials }) {
  const { center, bottom, width, height } = rect
  return (
    <group>
      <mesh position={[center, bottom + height / 2, WALL_THICKNESS_M * 0.4]} material={materials.sky}>
        <planeGeometry args={[width, height]} />
      </mesh>
      <Trim size={[width, 0.04, 0.03]} position={[center, bottom + height / 2, WALL_THICKNESS_M * 0.42]} material={materials.trim} />
      <Trim size={[0.03, height, 0.03]} position={[center, bottom + height / 2, WALL_THICKNESS_M * 0.42]} material={materials.trim} />
      <InteriorCasing rect={rect} innerFace={innerFace} material={materials.trim} fromFloor={false} />
      <Trim size={[width + 0.24, 0.03, 0.09]} position={[center, bottom - 0.015, innerFace + 0.03]} material={materials.trim} />
    </group>
  )
}

function InteriorDoor({ rect, innerFace, materials }: { rect: Rect; innerFace: number; materials: RoomMaterials }) {
  const { center, bottom, width, height } = rect
  return (
    <group>
      <mesh position={[center, bottom + height / 2, innerFace - 0.035]} material={materials.door} castShadow receiveShadow>
        <boxGeometry args={[width, height, 0.04]} />
      </mesh>
      <mesh position={[center + width / 2 - 0.09, bottom + 0.95, innerFace - 0.005]} material={materials.hardware}>
        <sphereGeometry args={[0.028, 16, 12]} />
      </mesh>
      <InteriorCasing rect={rect} innerFace={innerFace} material={materials.trim} fromFloor />
    </group>
  )
}
