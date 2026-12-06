import { CameraControls, ContactShadows, Environment, Lightformer, Sky } from '@react-three/drei'
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react'
import { Box3, Matrix3, Vector3 } from 'three'
import { azimuthOf, boundingRadius, fitDistance, headingFrom, poseForPin, VIEW_NAMES, viewPose, type Bounds, type CameraPose, type ViewName } from './camera.ts'
import type { Point2 } from './footprint.ts'
import { frontHeading, planHouse, SOUTH } from './house.ts'
import { HouseModel } from './HouseModel.tsx'
import { PhotorealTiles } from './PhotorealTiles.tsx'
import { googleMapsKey } from './photorealKey.ts'
import { PinBadges, PinProjector, SelectedSpot, type BadgeRegistry } from './PinMarkers.tsx'
import { placementFromHit } from './pins.ts'
import { RoomModel } from './RoomModel.tsx'
import type { Pin, Placement, Space } from './schemas.ts'
import './SpaceViewer.css'

type SpaceViewerProps = {
  space: Space
  pins: Pin[]
  selectedPinId: string | null
  onSelectPin: (id: string | null) => void
  hotPinId: string | null
  onHoverPin: (id: string | null) => void
  placing: boolean
  onPlace: (placement: Placement) => void
}

type Controls = CameraControls

type PointerOrigin = { x: number; y: number }

type Frame = { bounds: Bounds; front: Point2 }

const FIELD_OF_VIEW = 32
const CLICK_TOLERANCE_PX = 5
const HINT_LIFETIME_MS = 6000
const DEGREE = Math.PI / 180
const SUN_OVER_SOUTH_FRONT = new Vector3(-0.42, 0.74, 0.7).normalize()
const UP = new Vector3(0, 1, 0)
const HORIZON = '#dfe7ec'
const ROOM_BACKDROP = '#E7E9E4'

const VIEW_LABELS: Record<ViewName, string> = { front: 'Front', back: 'Back', left: 'Left', right: 'Right', top: 'Top' }

export function SpaceViewer({ space, pins, selectedPinId, onSelectPin, hotPinId, onHoverPin, placing, onPlace }: SpaceViewerProps) {
  const controlsRef = useRef<Controls | null>(null)
  const badgesRef = useRef<BadgeRegistry>(new Map())
  const ghostRef = useRef<Placement | null>(null)
  const pointerOriginRef = useRef<PointerOrigin | null>(null)
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const coarsePointer = useMediaQuery('(pointer: coarse)')
  const [hintExpired, setHintExpired] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setHintExpired(true), HINT_LIFETIME_MS)
    return () => window.clearTimeout(timer)
  }, [])
  const apiKey = googleMapsKey()
  const [failedTilesFor, setFailedTilesFor] = useState<string | null>(null)
  const spaceKey = space.kind === 'exterior' ? `building:${space.building.id}` : `room:${space.room.id}:${space.room.width_m}:${space.room.depth_m}:${space.room.height_m}`
  const photorealKey = space.kind === 'exterior' && apiKey !== null && failedTilesFor !== spaceKey ? apiKey : null
  const frame = useMemo(() => spaceFrame(space), [space])
  const { bounds, front } = frame

  function showView(view: ViewName) {
    const current = controlsRef.current
    if (current === null) {
      return
    }
    moveCamera(current, viewPose({ view, bounds, front, fovDegrees: FIELD_OF_VIEW, aspect: aspectOf(current) }), !reducedMotion)
  }

  return (
    <div
      className="sv"
      data-placing={placing || undefined}
      data-space={space.kind}
      onPointerDownCapture={(event) => {
        pointerOriginRef.current = { x: event.clientX, y: event.clientY }
      }}
    >
      <Canvas
        className="sv-canvas"
        shadows="percentage"
        dpr={[1, 2]}
        camera={{ fov: FIELD_OF_VIEW, near: 0.1, far: 3000, position: [20, 10, 30] }}
        gl={{ antialias: true }}
        onPointerMissed={() => {
          if (!placing) {
            onSelectPin(null)
          }
        }}
      >
        <SceneSetup key={spaceKey} space={space} frame={frame} controlsRef={controlsRef} photoreal={photorealKey !== null} onUserMove={() => setHintExpired(true)} />
        <PinFlight pins={pins} selectedPinId={selectedPinId} controlsRef={controlsRef} reducedMotion={reducedMotion} bounds={bounds} isRoom={space.kind === 'room'} />
        <Surfaces placing={placing} ghostRef={ghostRef} pointerOriginRef={pointerOriginRef} onPlace={onPlace} onDeselect={() => onSelectPin(null)}>
          {space.kind === 'room' ? (
            <RoomModel room={space.room} />
          ) : photorealKey !== null ? (
            <PhotorealTiles
              apiKey={photorealKey}
              lat={space.building.lat}
              lon={space.building.lon}
              clearRadius={boundingRadius(bounds) + 4}
              onFailure={() => setFailedTilesFor(spaceKey)}
            />
          ) : (
            <HouseModel building={space.building} />
          )}
        </Surfaces>
        <SelectedSpot pin={pins.find((pin) => pin.id === selectedPinId)} />
        <PinProjector pins={pins} badgesRef={badgesRef} ghostRef={ghostRef} />
      </Canvas>
      <PinBadges
        pins={pins}
        selectedPinId={selectedPinId}
        hotPinId={hotPinId}
        onSelectPin={onSelectPin}
        onHoverPin={onHoverPin}
        interactive={!placing}
        badgesRef={badgesRef}
      />
      <div className="sv-dock">
        <p className="sv-hint" aria-live="polite" data-faded={(!placing && hintExpired) || undefined}>
          {hintText({ placing, coarsePointer })}
        </p>
        <div className="sv-views" role="group" aria-label="Camera view">
          {VIEW_NAMES.map((view) => (
            <button key={view} type="button" className="sv-view" onClick={() => showView(view)}>
              {VIEW_LABELS[view]}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function hintText({ placing, coarsePointer }: { placing: boolean; coarsePointer: boolean }): string {
  if (placing) {
    return coarsePointer ? 'Tap a surface to drop the pin.' : 'Click a surface to drop the pin.'
  }
  return coarsePointer ? 'Drag to turn. Pinch to zoom.' : 'Drag to turn. Scroll to zoom. Right-drag to slide.'
}

function spaceFrame(space: Space): Frame {
  if (space.kind === 'room') {
    const { width_m, depth_m, height_m } = space.room
    return { bounds: { center: [0, height_m / 2, 0], size: [width_m + 0.3, height_m, depth_m + 0.3] }, front: SOUTH }
  }
  const plan = planHouse(space.building)
  return { bounds: plan.bounds, front: frontHeading(plan) }
}

function aspectOf(controlsRef: Controls): number {
  const camera = controlsRef.camera
  return 'aspect' in camera ? camera.aspect : 1
}

function moveCamera(controlsRef: Controls, pose: CameraPose, animate: boolean) {
  void controlsRef.setLookAt(...pose.position, ...pose.target, animate)
}

function useMediaQuery(media: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(media)
      query.addEventListener('change', notify)
      return () => query.removeEventListener('change', notify)
    },
    () => window.matchMedia(media).matches,
  )
}

function SceneSetup(props: { space: Space; frame: Frame; controlsRef: RefObject<Controls | null>; photoreal: boolean; onUserMove: () => void }) {
  const { space, frame, controlsRef, photoreal, onUserMove } = props
  const { bounds, front } = frame
  const aspect = useThree((state) => state.size.width / Math.max(state.size.height, 1))
  const fit = fitDistance(bounds, FIELD_OF_VIEW, aspect)
  const isRoom = space.kind === 'room'
  const radius = boundingRadius(bounds)

  const frameSpace = useEffectEvent(() => {
    const current = controlsRef.current
    if (current === null) {
      return
    }
    const margin = isRoom ? 2 : 12
    current.setBoundary(
      new Box3(
        new Vector3(bounds.center[0] - bounds.size[0] / 2 - margin, 0, bounds.center[2] - bounds.size[2] / 2 - margin),
        new Vector3(bounds.center[0] + bounds.size[0] / 2 + margin, bounds.size[1] + margin, bounds.center[2] + bounds.size[2] / 2 + margin),
      ),
    )
    moveCamera(current, viewPose({ view: 'front', bounds, front, fovDegrees: FIELD_OF_VIEW, aspect: aspectOf(current) }), false)
  })
  useEffect(() => frameSpace(), [])

  return (
    <>
      <CameraControls
        ref={controlsRef}
        makeDefault
        smoothTime={0.32}
        draggingSmoothTime={0.1}
        minDistance={isRoom ? 0.8 : 3}
        maxDistance={fit * 2.4}
        maxPolarAngle={(isRoom ? 84 : 86) * DEGREE}
        dollyToCursor
        onStart={onUserMove}
      />
      {isRoom ? <RoomLighting /> : <OutdoorLighting radius={radius} front={front} withGround={!photoreal} />}
    </>
  )
}

function OutdoorLighting({ radius, front, withGround }: { radius: number; front: Point2; withGround: boolean }) {
  const reach = radius * 1.6 + 14
  const sunDirection = useMemo(() => SUN_OVER_SOUTH_FRONT.clone().applyAxisAngle(UP, azimuthOf(front)), [front])
  const sun = sunDirection.clone().multiplyScalar(reach * 2)
  return (
    <>
      <Sky distance={2500} sunPosition={sunDirection.toArray()} turbidity={5} rayleigh={0.9} mieCoefficient={0.004} mieDirectionalG={0.82} />
      <fog attach="fog" args={[HORIZON, 70, 190]} />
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

function RoomLighting() {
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

function PinFlight(props: { pins: Pin[]; selectedPinId: string | null; controlsRef: RefObject<Controls | null>; reducedMotion: boolean; bounds: Bounds; isRoom: boolean }) {
  const { selectedPinId, controlsRef } = props
  const flyTo = useEffectEvent((pinId: string) => {
    const current = controlsRef.current
    const pin = props.pins.find((candidate) => candidate.id === pinId)
    if (current === null || pin === undefined) {
      return
    }
    const camera = current.camera.position
    const pose = poseForPin({
      pin,
      bounds: props.bounds,
      isRoom: props.isRoom,
      fovDegrees: FIELD_OF_VIEW,
      aspect: aspectOf(current),
      fallbackHeading: headingFrom([camera.x, camera.y, camera.z], pin.position),
    })
    moveCamera(current, pose, !props.reducedMotion)
  })
  useEffect(() => {
    if (selectedPinId !== null) {
      flyTo(selectedPinId)
    }
  }, [selectedPinId])
  return null
}

function Surfaces(props: {
  children: ReactNode
  placing: boolean
  ghostRef: RefObject<Placement | null>
  pointerOriginRef: RefObject<PointerOrigin | null>
  onPlace: (placement: Placement) => void
  onDeselect: () => void
}) {
  const { children, placing, ghostRef, pointerOriginRef, onPlace, onDeselect } = props
  const normalMatrix = useMemo(() => new Matrix3(), [])

  useEffect(() => {
    if (!placing) {
      ghostRef.current = null
    }
  }, [placing, ghostRef])

  function placementAt(event: ThreeEvent<PointerEvent | MouseEvent>): Placement | null {
    if (event.face == null) {
      return null
    }
    const normal = event.face.normal.clone().applyNormalMatrix(normalMatrix.getNormalMatrix(event.object.matrixWorld)).normalize()
    return placementFromHit({
      point: [event.point.x, event.point.y, event.point.z],
      normal: [normal.x, normal.y, normal.z],
      rayDirection: [event.ray.direction.x, event.ray.direction.y, event.ray.direction.z],
    })
  }

  return (
    <group
      onPointerMove={(event) => {
        event.stopPropagation()
        ghostRef.current = placing ? placementAt(event) : null
      }}
      onPointerLeave={() => {
        ghostRef.current = null
      }}
      onPointerUp={(event) => {
        event.stopPropagation()
        const origin = pointerOriginRef.current
        pointerOriginRef.current = null
        if (origin === null || Math.hypot(event.nativeEvent.clientX - origin.x, event.nativeEvent.clientY - origin.y) > CLICK_TOLERANCE_PX) {
          return
        }
        if (!placing) {
          onDeselect()
          return
        }
        const placement = placementAt(event)
        if (placement !== null) {
          onPlace(placement)
        }
      }}
    >
      {children}
    </group>
  )
}
