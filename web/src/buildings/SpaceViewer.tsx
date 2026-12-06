import { CameraControls, ContactShadows, Environment, Lightformer, Sky } from '@react-three/drei'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { Box3, Matrix3, PerspectiveCamera, Spherical, Vector3 } from 'three'
import {
  azimuthOf,
  boundingRadius,
  clearCenterShift,
  clearShare,
  farPlane,
  FIELD_OF_VIEW,
  fogRange,
  furthestDistance,
  headingFrom,
  isSameView,
  outlookFrom,
  poseForPin,
  seesFromAbove,
  targetFence,
  tiltAngle,
  turnAngle,
  viewPose,
  zoomedDistance,
  type SceneBounds,
  type CameraPose,
  type ClearShare,
  type ViewName,
  type Zoom,
} from './camera.ts'
import { useAerialPhoto } from './aerial.ts'
import type { Point2 } from './geometry.ts'
import { lookAroundHint, movedThisSession, rememberMoved } from './hint.ts'
import { frontHeading, planHouse, SOUTH } from './house.ts'
import { HouseModel } from './HouseModel.tsx'
import { clearBox, coveredEdges, type Insets, type ScreenBox, type Size } from './layout.ts'
import { boxWithin, pageOverlayBoxes } from './overlays.ts'
import { PhotorealTiles } from './PhotorealTiles.tsx'
import { googleMapsKey } from './photorealKey.ts'
import { PinBadges, PinProjector, SelectedSpot, type BadgeRegistry, type LabelRoom } from './PinMarkers.tsx'
import { placementFromHit } from './pins.ts'
import { RoomModel } from './RoomModel.tsx'
import type { Pin, Placement, Space } from './schemas.ts'
import { ViewControls, type ViewState } from './ViewControls.tsx'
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

type Frame = { bounds: SceneBounds; front: Point2 }

type Steer = (controls: Controls, animate: boolean) => void

const CLICK_TOLERANCE_PX = 5
const DEGREE = Math.PI / 180
const SUN_OVER_SOUTH_FRONT = new Vector3(-0.42, 0.74, 0.7).normalize()
const UP = new Vector3(0, 1, 0)
const HORIZON = '#dfe7ec'
const ROOM_BACKDROP = '#E7E9E4'
const NOT_MEASURED: Size = { width: 0, height: 0 }
const NOTHING_COVERED: Insets = { top: 0, right: 0, bottom: 0, left: 0 }
const EDGES = ['top', 'right', 'bottom', 'left'] as const
const OPENING_VIEW: ViewState = { outlook: 'front', fromAbove: false, atStart: true }
const KEYS_HELP = 'Arrow keys turn the model. Plus and minus zoom. Home goes back to the start view.'

export function SpaceViewer({ space, pins, selectedPinId, onSelectPin, hotPinId, onHoverPin, placing, onPlace }: SpaceViewerProps) {
  const viewerRef = useRef<HTMLDivElement | null>(null)
  const lookRef = useRef<HTMLDivElement | null>(null)
  const controlsRef = useRef<Controls | null>(null)
  const badgesRef = useRef<BadgeRegistry>(new Map())
  const labelRoomRef = useRef<LabelRoom | null>(null)
  const followsStartRef = useRef(true)
  const ghostRef = useRef<Placement | null>(null)
  const pointerOriginRef = useRef<PointerOrigin | null>(null)
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const coarsePointer = useMediaQuery('(pointer: coarse)')
  const area = useElementSize(viewerRef)
  const lookSize = useElementSize(lookRef)
  const [covered, setCovered] = useState<Insets>(NOTHING_COVERED)
  const [hasMoved, setHasMoved] = useState(movedThisSession)
  const [modelHasKeyboard, setModelHasKeyboard] = useState(false)
  const [view, setView] = useState<ViewState>(OPENING_VIEW)
  const apiKey = googleMapsKey()
  const [failedTilesFor, setFailedTilesFor] = useState<string | null>(null)
  const spaceKey = space.kind === 'exterior' ? `building:${space.building.id}` : `room:${space.room.id}:${space.room.width_m}:${space.room.depth_m}:${space.room.height_m}`
  const photorealKey = space.kind === 'exterior' && apiKey !== null && failedTilesFor !== spaceKey ? apiKey : null
  const aerial = useAerialPhoto(space.kind === 'exterior' && photorealKey === null ? (space.building.aerial_url ?? null) : null)
  const frame = useMemo(() => spaceFrame(space), [space])
  const { bounds, front } = frame
  const clear = useMemo(() => clearShare(area, covered), [area, covered])
  const hint = lookAroundHint({ placing, touch: coarsePointer, keyboard: modelHasKeyboard, hasMoved, pinSelected: selectedPinId !== null })

  useLayoutEffect(() => {
    labelRoomRef.current = { within: clearBox(area, covered), blocked: boxesOver(viewerRef.current, lookRef.current) }
  })
  useLayoutEffect(() => {
    const coveredNow = coveredEdges(area, boxesOver(viewerRef.current, lookRef.current))
    setCovered(coveredNow)
    for (const edge of EDGES) {
      viewerRef.current?.style.setProperty(`--sv-covered-${edge}`, `${coveredNow[edge]}px`)
    }
  }, [spaceKey, area, lookSize])

  function noteMoved() {
    if (!hasMoved) {
      rememberMoved()
      setHasMoved(true)
    }
  }

  function steer(move: Steer, towardStart = false) {
    const controls = controlsRef.current
    if (controls === null) {
      return
    }
    noteMoved()
    followsStartRef.current = towardStart
    move(controls, !reducedMotion)
  }

  const poseFor = (name: ViewName, controls: Controls) => viewPose({ view: name, bounds, front, fovDegrees: FIELD_OF_VIEW, aspect: aspectOf(controls), clear })
  const showView =
    (name: ViewName): Steer =>
    (controls, animate) =>
      moveCamera(controls, poseFor(name, controls), animate)
  const turnBy =
    (azimuth: number, polar: number): Steer =>
    (controls, animate) =>
      void controls.rotate(azimuth, polar, animate)
  const zoom =
    (direction: Zoom): Steer =>
    (controls, animate) => {
      const distance = controls.getSpherical(new Spherical(), true).radius
      void controls.dollyTo(zoomedDistance({ distance, zoom: direction, nearest: controls.minDistance, furthest: controls.maxDistance }), animate)
    }

  const moveByKey = new Map<string, { move: Steer; towardStart: boolean }>([
    ['ArrowLeft', { move: turnBy(turnAngle('left'), 0), towardStart: false }],
    ['ArrowRight', { move: turnBy(turnAngle('right'), 0), towardStart: false }],
    ['ArrowUp', { move: turnBy(0, tiltAngle('up')), towardStart: false }],
    ['ArrowDown', { move: turnBy(0, tiltAngle('down')), towardStart: false }],
    ['+', { move: zoom('in'), towardStart: false }],
    ['=', { move: zoom('in'), towardStart: false }],
    ['-', { move: zoom('out'), towardStart: false }],
    ['Home', { move: showView('front'), towardStart: true }],
  ])

  function openOnStartView() {
    const controls = controlsRef.current
    if (controls !== null) {
      followsStartRef.current = true
      moveCamera(controls, poseFor('front', controls), false)
    }
  }

  function steerWithKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    const keyed = moveByKey.get(event.key)
    if (event.target !== event.currentTarget || keyed === undefined || event.metaKey || event.ctrlKey || event.altKey) {
      return
    }
    event.preventDefault()
    steer(keyed.move, keyed.towardStart)
  }

  return (
    <div
      ref={viewerRef}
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
        tabIndex={0}
        role="application"
        aria-label={space.kind === 'room' ? `3D model of the room ${space.room.name}` : '3D model of the building from outside'}
        aria-description={KEYS_HELP}
        onKeyDown={steerWithKeyboard}
        onFocus={(event) => setModelHasKeyboard(event.target === event.currentTarget && event.currentTarget.matches(':focus-visible'))}
        onBlur={() => setModelHasKeyboard(false)}
        onPointerMissed={() => {
          if (!placing) {
            onSelectPin(null)
          }
        }}
      >
        <SceneSetup
          key={spaceKey}
          space={space}
          frame={frame}
          clear={clear}
          controlsRef={controlsRef}
          photoreal={photorealKey !== null}
          onOpen={openOnStartView}
          onClearAreaChange={() => {
            if (followsStartRef.current) {
              openOnStartView()
            }
          }}
          onUserMove={() => {
            followsStartRef.current = false
            noteMoved()
          }}
        />
        <ClearAreaShift shift={clearCenterShift(covered)} />
        <ViewWatcher controlsRef={controlsRef} front={front} startPose={(controls) => poseFor('front', controls)} onChange={setView} />
        <PinFlight
          pins={pins}
          selectedPinId={selectedPinId}
          controlsRef={controlsRef}
          reducedMotion={reducedMotion}
          onFlight={() => {
            followsStartRef.current = false
          }}
          bounds={bounds}
          isRoom={space.kind === 'room'}
        />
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
            <HouseModel building={space.building} aerial={aerial} />
          )}
        </Surfaces>
        <SelectedSpot pin={pins.find((pin) => pin.id === selectedPinId)} />
        <PinProjector pins={pins} badgesRef={badgesRef} ghostRef={ghostRef} labelRoomRef={labelRoomRef} />
      </Canvas>
      <p className="sv-hint" aria-live="polite" data-hidden={!hint.shown || undefined}>
        {hint.text}
      </p>
      <PinBadges
        pins={pins}
        selectedPinId={selectedPinId}
        hotPinId={hotPinId}
        onSelectPin={onSelectPin}
        onHoverPin={onHoverPin}
        interactive={!placing}
        badgesRef={badgesRef}
      />
      <ViewControls
        ref={lookRef}
        setting={
          space.kind === 'room'
            ? { kind: 'room' }
            : { kind: 'exterior', frontFacesStreet: space.building.street_direction != null, aerialPhoto: aerial.status === 'ready' }
        }
        view={view}
        onTurn={(turn) => steer(turnBy(turnAngle(turn), 0))}
        onZoom={(direction) => steer(zoom(direction))}
        onShowAbove={() => steer(showView('top'))}
        onShowStart={() => steer(showView('front'), true)}
      />
    </div>
  )
}

function boxesOver(viewer: HTMLElement | null, ownControls: HTMLElement | null): ScreenBox[] {
  if (viewer === null) {
    return []
  }
  const ownBox = ownControls === null ? null : boxWithin(viewer.getBoundingClientRect(), ownControls)
  return ownBox === null ? pageOverlayBoxes(viewer) : [...pageOverlayBoxes(viewer), ownBox]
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
  controlsRef.normalizeRotations()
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

function useElementSize(elementRef: RefObject<HTMLElement | null>): Size {
  const [size, setSize] = useState<Size>(NOT_MEASURED)
  useLayoutEffect(() => {
    const element = elementRef.current
    if (element === null) {
      return
    }
    const measure = () => {
      const { width, height } = element.getBoundingClientRect()
      setSize((last) => (last.width === width && last.height === height ? last : { width, height }))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [elementRef])
  return size
}

function SceneSetup(props: {
  space: Space
  frame: Frame
  clear: ClearShare
  controlsRef: RefObject<Controls | null>
  photoreal: boolean
  onOpen: () => void
  onClearAreaChange: () => void
  onUserMove: () => void
}) {
  const { space, frame, clear, controlsRef, photoreal, onOpen, onClearAreaChange, onUserMove } = props
  const { bounds, front } = frame
  const aspect = useThree((state) => state.size.width / Math.max(state.size.height, 1))
  const isRoom = space.kind === 'room'

  const openFencedIn = useEffectEvent(() => {
    const fence = targetFence(bounds, isRoom)
    controlsRef.current?.setBoundary(new Box3(new Vector3(...fence.min), new Vector3(...fence.max)))
    onOpen()
  })
  const reportClearArea = useEffectEvent(onClearAreaChange)
  useEffect(() => openFencedIn(), [])
  useEffect(() => reportClearArea(), [aspect, clear])

  return (
    <>
      <CameraControls
        ref={controlsRef}
        makeDefault
        smoothTime={0.32}
        draggingSmoothTime={0.1}
        minDistance={isRoom ? 0.8 : 3}
        maxDistance={furthestDistance(bounds, FIELD_OF_VIEW, aspect)}
        maxPolarAngle={(isRoom ? 84 : 86) * DEGREE}
        dollyToCursor
        onStart={onUserMove}
      />
      {isRoom ? <RoomLighting /> : <OutdoorLighting bounds={bounds} front={front} withGround={!photoreal} />}
    </>
  )
}

function ClearAreaShift({ shift }: { shift: Point2 }) {
  const camera = useThree((state) => state.camera)
  const size = useThree((state) => state.size)
  const [rightward, downward] = shift
  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) {
      return
    }
    camera.setViewOffset(size.width, size.height, -rightward, -downward, size.width, size.height)
    return () => camera.clearViewOffset()
  }, [camera, size.width, size.height, rightward, downward])
  return null
}

function ViewWatcher(props: { controlsRef: RefObject<Controls | null>; front: Point2; startPose: (controls: Controls) => CameraPose; onChange: (view: ViewState) => void }) {
  const { controlsRef, front, startPose, onChange } = props
  const reportedRef = useRef(OPENING_VIEW)
  const scratch = useMemo(() => ({ position: new Vector3(), target: new Vector3() }), [])
  useFrame(() => {
    const controls = controlsRef.current
    if (controls === null) {
      return
    }
    const position = controls.getPosition(scratch.position, true)
    const target = controls.getTarget(scratch.target, true)
    const seen: ViewState = {
      outlook: outlookFrom(controls.azimuthAngle, front),
      fromAbove: seesFromAbove(controls.polarAngle),
      atStart: isSameView({ position: [position.x, position.y, position.z], target: [target.x, target.y, target.z] }, startPose(controls)),
    }
    const reported = reportedRef.current
    if (seen.outlook !== reported.outlook || seen.fromAbove !== reported.fromAbove || seen.atStart !== reported.atStart) {
      reportedRef.current = seen
      onChange(seen)
    }
  })
  return null
}

function OutdoorLighting({ bounds, front, withGround }: { bounds: SceneBounds; front: Point2; withGround: boolean }) {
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
    const { camera } = readState()
    const previous = camera.far
    camera.far = far
    camera.updateProjectionMatrix()
    return () => {
      camera.far = previous
      camera.updateProjectionMatrix()
    }
  }, [readState, far])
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

function PinFlight(props: {
  pins: Pin[]
  selectedPinId: string | null
  controlsRef: RefObject<Controls | null>
  reducedMotion: boolean
  bounds: SceneBounds
  isRoom: boolean
  onFlight: () => void
}) {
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
    props.onFlight()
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
