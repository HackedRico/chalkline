import { Canvas } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useAerialPhoto } from './aerial.ts'
import { useElementSize, useMediaQuery } from './browserHooks.ts'
import { clearCenterShift, clearShare, EXTERIOR_CAMERA, FIELD_OF_VIEW, ROOM_CAMERA } from './camera.ts'
import { KEYS_HELP, lookAroundHint, movedThisSession, rememberMoved } from './hint.ts'
import { frontHeading, planHouse, SOUTH } from './house.ts'
import { HouseModel } from './HouseModel.tsx'
import type { Pointer } from './input.ts'
import { clearBox, coveredEdges, type Insets, type ScreenBox } from './layout.ts'
import { boxWithin, pageOverlayBoxes } from './overlays.ts'
import { PinBadges, PinProjector, SelectedSpot, type BadgeRegistry, type LabelRoom } from './PinMarkers.tsx'
import { RoomModel } from './RoomModel.tsx'
import { ClearAreaShift, PinFlight, SceneSetup, Surfaces, ViewWatcher, type Frame, type SpaceSetup } from './SceneParts.tsx'
import { OutdoorLighting, RoomLighting } from './SceneLighting.tsx'
import type { Pin, Placement, Space } from './schemas.ts'
import { OPENING_VIEW, useCameraSteering } from './useCameraSteering.ts'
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

const NOTHING_COVERED: Insets = { top: 0, right: 0, bottom: 0, left: 0 }
const EDGES = ['top', 'right', 'bottom', 'left'] as const

const SPACE_SETUP: Record<Space['kind'], SpaceSetup> = {
  room: { camera: ROOM_CAMERA, Lighting: RoomLighting },
  exterior: { camera: EXTERIOR_CAMERA, Lighting: OutdoorLighting },
}

export function SpaceViewer({ space, pins, selectedPinId, onSelectPin, hotPinId, onHoverPin, placing, onPlace }: SpaceViewerProps) {
  const viewerRef = useRef<HTMLDivElement | null>(null)
  const lookRef = useRef<HTMLDivElement | null>(null)
  const badgesRef = useRef<BadgeRegistry>(new Map())
  const labelRoomRef = useRef<LabelRoom | null>(null)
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
  const frame = useMemo(() => spaceFrame(space), [space])
  const { key: spaceKey, bounds, front } = frame
  const setup = SPACE_SETUP[space.kind]
  const building = space.kind === 'exterior' ? space.building : null
  const aerial = useAerialPhoto(building?.aerial_url ?? null)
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

  const steering = useCameraSteering({ bounds, front, clear, reducedMotion, onSteer: noteMoved })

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
        onKeyDown={steering.steerWithKeyboard}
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
          controlsRef={steering.controlsRef}
          onOpen={steering.openOnStartView}
          onClearAreaChange={steering.keepFollowingStart}
          onUserMove={() => {
            steering.stopFollowingStart()
            noteMoved()
          }}
        />
        <ClearAreaShift shift={clearCenterShift(covered)} />
        <ViewWatcher controlsRef={steering.controlsRef} front={front} startPose={steering.startPose} onChange={setView} />
        <PinFlight
          pins={pins}
          selectedPinId={selectedPinId}
          controlsRef={steering.controlsRef}
          reducedMotion={reducedMotion}
          onFlight={steering.stopFollowingStart}
          bounds={bounds}
          reach={setup.camera.pinReach}
        />
        <Surfaces placing={placing} ghostRef={ghostRef} pointerOriginRef={pointerOriginRef} onPlace={onPlace} onDeselect={() => onSelectPin(null)}>
          {space.kind === 'room' ? (
            <RoomModel room={space.room} />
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
        onTurn={steering.turn}
        onZoom={steering.zoom}
        onShowAbove={steering.showAbove}
        onShowStart={steering.showStart}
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
