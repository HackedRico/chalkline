import type { CameraControls } from '@react-three/drei'
import { invalidate } from '@react-three/fiber'
import { useRef, type KeyboardEvent, type RefObject } from 'react'
import { Spherical } from 'three'
import {
  FIELD_OF_VIEW,
  tiltAngle,
  turnAngle,
  viewPose,
  zoomedDistance,
  type CameraPose,
  type ClearShare,
  type SceneBounds,
  type TurnDirection,
  type ViewName,
  type Zoom,
} from './camera.ts'
import type { Point2 } from './geometry.ts'
import type { ViewState } from './ViewControls.tsx'

export type Controls = CameraControls

type Steer = (controls: Controls, animate: boolean) => void

type SteeringInput = { bounds: SceneBounds; front: Point2; clear: ClearShare; reducedMotion: boolean; onSteer: () => void }

export type CameraSteering = {
  controlsRef: RefObject<Controls | null>
  startPose: (controls: Controls) => CameraPose
  openOnStartView: () => void
  keepFollowingStart: () => void
  stopFollowingStart: () => void
  steerWithKeyboard: (event: KeyboardEvent<HTMLDivElement>) => void
  turn: (direction: TurnDirection) => void
  zoom: (direction: Zoom) => void
  showAbove: () => void
  showStart: () => void
}

export const OPENING_VIEW: ViewState = { outlook: 'front', fromAbove: false, atStart: true }

export function aspectOf(controlsRef: Controls): number {
  const camera = controlsRef.camera
  return 'aspect' in camera ? camera.aspect : 1
}

export function moveCamera(controlsRef: Controls, pose: CameraPose, animate: boolean) {
  void controlsRef.setLookAt(...pose.position, ...pose.target, animate)
  controlsRef.normalizeRotations()
  invalidate()
}

export function useCameraSteering({ bounds, front, clear, reducedMotion, onSteer }: SteeringInput): CameraSteering {
  const controlsRef = useRef<Controls | null>(null)
  const followsStartRef = useRef(true)

  function steer(move: Steer, towardStart = false) {
    const controls = controlsRef.current
    if (controls === null) {
      return
    }
    onSteer()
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
  const zoomTo =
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
    ['+', { move: zoomTo('in'), towardStart: false }],
    ['=', { move: zoomTo('in'), towardStart: false }],
    ['-', { move: zoomTo('out'), towardStart: false }],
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

  return {
    controlsRef,
    startPose: (controls) => poseFor('front', controls),
    openOnStartView,
    keepFollowingStart: () => {
      if (followsStartRef.current) {
        openOnStartView()
      }
    },
    stopFollowingStart: () => {
      followsStartRef.current = false
    },
    steerWithKeyboard,
    turn: (direction) => steer(turnBy(turnAngle(direction), 0)),
    zoom: (direction) => steer(zoomTo(direction)),
    showAbove: () => steer(showView('top')),
    showStart: () => steer(showView('front'), true),
  }
}
