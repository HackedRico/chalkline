import { CameraControls } from '@react-three/drei'
import { Canvas, invalidate, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { Box3, Matrix3, PerspectiveCamera, Spherical, Vector3 } from 'three'
import { useAerialPhoto } from './aerial.ts'
import { useElementSize, useMediaQuery } from './browserHooks.ts'
import {
  boundingRadius,
  clearCenterShift,
  clearShare,
  EXTERIOR_CAMERA,
  FIELD_OF_VIEW,
  furthestDistance,
  headingFrom,
  isSameView,
  outlookFrom,
  poseForPin,
  ROOM_CAMERA,
  seesFromAbove,
  targetFence,
  tiltAngle,
  turnAngle,
  viewPose,
  zoomedDistance,
  type CameraPose,
  type ClearShare,
  type PinReach,
  type SceneBounds,
  type SpaceCamera,
  type ViewName,
  type Zoom,
} from './camera.ts'
import type { Point2 } from './geometry.ts'
import { KEYS_HELP, lookAroundHint, movedThisSession, rememberMoved } from './hint.ts'
import { frontHeading, planHouse, SOUTH } from './house.ts'
import { HouseModel } from './HouseModel.tsx'
import { isClick, type Pointer } from './input.ts'
import { clearBox, coveredEdges, type Insets, type ScreenBox } from './layout.ts'
import { boxWithin, pageOverlayBoxes } from './overlays.ts'
import { PhotorealTiles } from './PhotorealTiles.tsx'
import { googleMapsKey } from './photorealKey.ts'
import { PinBadges, PinProjector, SelectedSpot, type BadgeRegistry, type LabelRoom } from './PinMarkers.tsx'
import { placementFromHit } from './pins.ts'
import { RoomModel } from './RoomModel.tsx'
import { OutdoorLighting, RoomLighting, type LightingProps } from './SceneLighting.tsx'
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

type SpaceSetup = { camera: SpaceCamera; Lighting: ComponentType<LightingProps> }

type Frame = { key: string; label: string; bounds: SceneBounds; front: Point2 }

type Steer = (controls: Controls, animate: boolean) => void

const NOTHING_COVERED: Insets = { top: 0, right: 0, bottom: 0, left: 0 }
const EDGES = ['top', 'right', 'bottom', 'left'] as const
const OPENING_VIEW: ViewState = { outlook: 'front', fromAbove: false, atStart: true }

const SPACE_SETUP: Record<Space['kind'], SpaceSetup> = {
  room: { camera: ROOM_CAMERA, Lighting: RoomLighting },
  exterior: { camera: EXTERIOR_CAMERA, Lighting: OutdoorLighting },
}

export function SpaceViewer({ space, pins, selectedPinId, onSelectPin, hotPinId, onHoverPin, placing, onPlace }: SpaceViewerProps) {
  const viewerRef = useRef<HTMLDivElement | null>(null)
  const lookRef = useRef<HTMLDivElement | null>(null)
  const controlsRef = useRef<Controls | null>(null)
  const badgesRef = useRef<BadgeRegistry>(new Map())
  const labelRoomRef = useRef<LabelRoom | null>(null)
  const followsStartRef = useRef(true)
  const ghostRef = useRef<Placement | null>(null)
  const pointerOriginRef = useRef<Pointer | null>(null)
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
  const frame = useMemo(() => spaceFrame(space), [space])
  const { key: spaceKey, bounds, front } = frame
  const setup = SPACE_SETUP[space.kind]
  const building = space.kind === 'exterior' ? space.building : null
  const photorealKey = building !== null && apiKey !== null && failedTilesFor !== spaceKey ? apiKey : null
  const aerial = useAerialPhoto(building !== null && photorealKey === null ? (building.aerial_url ?? null) : null)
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
    invalidate()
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
        pointerOriginRef.current = { clientX: event.clientX, clientY: event.clientY }
      }}
    >
      <Canvas
        className="sv-canvas"
        frameloop="demand"
        shadows="percentage"
        dpr={[1, 2]}
        camera={{ fov: FIELD_OF_VIEW, near: 0.1, far: 3000, position: [20, 10, 30] }}
        gl={{ antialias: true }}
        tabIndex={0}
        role="application"
        aria-label={frame.label}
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
          setup={setup}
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
          reach={setup.camera.pinReach}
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
          building === null ? { kind: 'room' } : { kind: 'exterior', frontFacesStreet: building.street_direction != null, aerialPhoto: aerial.status === 'ready' }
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
    const { id, name, width_m, depth_m, height_m } = space.room
    return {
      key: `room:${id}:${width_m}:${depth_m}:${height_m}`,
      label: `3D model of the room ${name}`,
      bounds: { center: [0, height_m / 2, 0], size: [width_m + 0.3, height_m, depth_m + 0.3] },
      front: SOUTH,
    }
  }
  const plan = planHouse(space.building)
  return { key: `building:${space.building.id}`, label: '3D model of the building from outside', bounds: plan.bounds, front: frontHeading(plan) }
}

function aspectOf(controlsRef: Controls): number {
  const camera = controlsRef.camera
  return 'aspect' in camera ? camera.aspect : 1
}

function moveCamera(controlsRef: Controls, pose: CameraPose, animate: boolean) {
  void controlsRef.setLookAt(...pose.position, ...pose.target, animate)
  controlsRef.normalizeRotations()
  invalidate()
}

function SceneSetup(props: {
  setup: SpaceSetup
  frame: Frame
  clear: ClearShare
  controlsRef: RefObject<Controls | null>
  photoreal: boolean
  onOpen: () => void
  onClearAreaChange: () => void
  onUserMove: () => void
}) {
  const { setup, frame, clear, controlsRef, photoreal, onOpen, onClearAreaChange, onUserMove } = props
  const { camera, Lighting } = setup
  const { bounds, front } = frame
  const aspect = useThree((state) => state.size.width / Math.max(state.size.height, 1))

  const openFencedIn = useEffectEvent(() => {
    const fence = targetFence(bounds, camera.fenceM)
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
        minDistance={camera.nearestM}
        maxDistance={furthestDistance(bounds, FIELD_OF_VIEW, aspect)}
        maxPolarAngle={camera.maxPolarAngle}
        dollyToCursor
        onStart={onUserMove}
      />
      <Lighting bounds={bounds} front={front} withGround={!photoreal} />
    </>
  )
}

function ClearAreaShift({ shift }: { shift: Point2 }) {
  const camera = useThree((state) => state.camera)
  const size = useThree((state) => state.size)
  const requestFrame = useThree((state) => state.invalidate)
  const [rightward, downward] = shift
  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) {
      return
    }
    camera.setViewOffset(size.width, size.height, -rightward, -downward, size.width, size.height)
    requestFrame()
    return () => camera.clearViewOffset()
  }, [camera, size.width, size.height, rightward, downward, requestFrame])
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

function PinFlight(props: {
  pins: Pin[]
  selectedPinId: string | null
  controlsRef: RefObject<Controls | null>
  reducedMotion: boolean
  bounds: SceneBounds
  reach: PinReach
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
      reach: props.reach,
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
  pointerOriginRef: RefObject<Pointer | null>
  onPlace: (placement: Placement) => void
  onDeselect: () => void
}) {
  const { children, placing, ghostRef, pointerOriginRef, onPlace, onDeselect } = props
  const normalMatrix = useMemo(() => new Matrix3(), [])
  const requestFrame = useThree((state) => state.invalidate)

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
        if (placing) {
          requestFrame()
        }
      }}
      onPointerLeave={() => {
        ghostRef.current = null
        requestFrame()
      }}
      onPointerUp={(event) => {
        event.stopPropagation()
        const origin = pointerOriginRef.current
        pointerOriginRef.current = null
        if (origin === null || !isClick(origin, event.nativeEvent)) {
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
