import { CameraControls } from '@react-three/drei'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, type ComponentType, type ReactNode, type RefObject } from 'react'
import { Box3, Matrix3, PerspectiveCamera, Vector3 } from 'three'
import {
  FIELD_OF_VIEW,
  furthestDistance,
  headingFrom,
  isSameView,
  outlookFrom,
  poseForPin,
  seesFromAbove,
  targetFence,
  type CameraPose,
  type ClearShare,
  type PinReach,
  type SceneBounds,
  type SpaceCamera,
} from './camera.ts'
import type { Point2 } from './geometry.ts'
import { isClick, type Pointer } from './input.ts'
import { placementFromHit } from './pins.ts'
import type { LightingProps } from './SceneLighting.tsx'
import type { Pin, Placement } from './schemas.ts'
import { aspectOf, moveCamera, OPENING_VIEW, type Controls } from './useCameraSteering.ts'
import type { ViewState } from './ViewControls.tsx'

export type SpaceSetup = { camera: SpaceCamera; Lighting: ComponentType<LightingProps> }

export type Frame = { key: string; label: string; bounds: SceneBounds; front: Point2 }

export function SceneSetup(props: {
  setup: SpaceSetup
  frame: Frame
  clear: ClearShare
  controlsRef: RefObject<Controls | null>
  onOpen: () => void
  onClearAreaChange: () => void
  onUserMove: () => void
}) {
  const { setup, frame, clear, controlsRef, onOpen, onClearAreaChange, onUserMove } = props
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
      <Lighting bounds={bounds} front={front} />
    </>
  )
}

export function ClearAreaShift({ shift }: { shift: Point2 }) {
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

export function ViewWatcher(props: { controlsRef: RefObject<Controls | null>; front: Point2; startPose: (controls: Controls) => CameraPose; onChange: (view: ViewState) => void }) {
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

export function PinFlight(props: {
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

export function Surfaces(props: {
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
