import { ContactShadows, Environment, Lightformer, Sky } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { useLayoutEffect, useMemo } from 'react'
import { Vector3 } from 'three'
import { azimuthOf, boundingRadius, farPlane, fogRange, type SceneBounds } from './camera.ts'
import type { Point2 } from './geometry.ts'

export type LightingProps = { bounds: SceneBounds; front: Point2; withGround: boolean }

const SUN_OVER_SOUTH_FRONT = new Vector3(-0.42, 0.74, 0.7).normalize()
const UP = new Vector3(0, 1, 0)
const HORIZON = '#dfe7ec'
const ROOM_BACKDROP = '#E7E9E4'

export function OutdoorLighting({ bounds, front, withGround }: LightingProps) {
  const radius = boundingRadius(bounds)
  const reach = radius * 1.6 + 14
  const sunDirection = useMemo(() => SUN_OVER_SOUTH_FRONT.clone().applyAxisAngle(UP, azimuthOf(front)), [front])
  const sun = sunDirection.clone().multiplyScalar(reach * 2)
  const fog = fogRange(bounds)
  useFarPlane(farPlane(bounds))
  return (
    <>
      <Sky distance={2500} sunPosition={sunDirection.toArray()} turbidity={5} rayleigh={0.9} mieCoefficient={0.004} mieDirectionalG={0.82} />
      <fog attach="fog" args={[HORIZON, fog.near, fog.far]} />
      <Environment resolution={128} environmentIntensity={0.45}>
        <Sky distance={500} sunPosition={sunDirection.toArray()} turbidity={5} rayleigh={0.9} mieCoefficient={0.004} mieDirectionalG={0.82} />
        <mesh position={[0, -40, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[1000, 1000]} />
          <meshBasicMaterial color="#5f6b4c" />
        </mesh>
      </Environment>
      <hemisphereLight args={['#dfe9f4', '#7a8462', 0.45]} />
      <directionalLight
        position={sun.toArray()}
        intensity={3.1}
        color="#fff4e2"
        castShadow
        shadow-mapSize={[4096, 4096]}
        shadow-camera-left={-reach}
        shadow-camera-right={reach}
        shadow-camera-top={reach}
        shadow-camera-bottom={-reach}
        shadow-camera-near={1}
        shadow-camera-far={reach * 4}
        shadow-bias={-0.0002}
        shadow-normalBias={0.025}
        shadow-radius={3}
      />
      {withGround && <ContactShadows position={[0, 0.004, 0]} scale={radius * 3} resolution={1024} blur={2.6} opacity={0.55} far={5} frames={1} />}
    </>
  )
}

function useFarPlane(far: number) {
  const readState = useThree((state) => state.get)
  useLayoutEffect(() => {
    const { camera, invalidate } = readState()
    const previous = camera.far
    camera.far = far
    camera.updateProjectionMatrix()
    invalidate()
    return () => {
      camera.far = previous
      camera.updateProjectionMatrix()
    }
  }, [readState, far])
}

export function RoomLighting() {
  return (
    <>
      <color attach="background" args={[ROOM_BACKDROP]} />
      <Environment resolution={128} environmentIntensity={0.6}>
        <Lightformer form="rect" intensity={2.2} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[12, 12, 1]} />
        <Lightformer form="rect" intensity={1.1} position={[-8, 3, 4]} rotation-y={Math.PI / 2} scale={[10, 4, 1]} />
        <Lightformer form="rect" intensity={0.8} position={[8, 3, 4]} rotation-y={-Math.PI / 2} scale={[10, 4, 1]} />
      </Environment>
      <hemisphereLight args={['#ffffff', '#d8d2c4', 0.9]} />
      <directionalLight
        position={[-4, 9, 6]}
        intensity={1.9}
        color="#fff6ea"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-10}
        shadow-camera-right={10}
        shadow-camera-top={10}
        shadow-camera-bottom={-10}
        shadow-bias={-0.0003}
        shadow-normalBias={0.02}
        shadow-radius={4}
      />
      <ContactShadows position={[0, -0.19, 0]} scale={30} resolution={1024} blur={2.8} opacity={0.35} far={3} frames={1} />
    </>
  )
}
