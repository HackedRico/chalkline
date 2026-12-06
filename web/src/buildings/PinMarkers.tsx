import { invalidate, useFrame } from '@react-three/fiber'
import { useEffect, useMemo, type RefObject } from 'react'
import { Quaternion, Vector3 } from 'three'
import type { Point2 } from './geometry.ts'
import { calloutSpot, type ScreenBox } from './layout.ts'
import { spreadBadges } from './pins.ts'
import type { Pin, Placement } from './schemas.ts'

export type BadgeRegistry = Map<string, HTMLElement>

export type LabelRoom = { within: ScreenBox; blocked: readonly ScreenBox[] }

export const GHOST_BADGE = 'ghost'

const FACING_Z = new Vector3(0, 0, 1)
const TAPE = '#F5C518'
const SPOT_RADIUS_M = 0.18
const SPOT_LIFT_M = 0.012

export function PinBadges(props: {
  pins: Pin[]
  selectedPinId: string | null
  hotPinId: string | null
  onSelectPin: (id: string) => void
  onHoverPin: (id: string | null) => void
  interactive: boolean
  badgesRef: RefObject<BadgeRegistry>
}) {
  const { pins, selectedPinId, hotPinId, onSelectPin, onHoverPin, interactive, badgesRef } = props
  const register = (id: string) => (element: HTMLElement | null) => {
    if (element === null) {
      badgesRef.current.delete(id)
      return
    }
    badgesRef.current.set(id, element)
  }
  useEffect(() => invalidate())
  return (
    <div className="sv-pins">
      {pins.map((pin) => {
        const isSelected = pin.id === selectedPinId
        return (
          <div key={pin.id} ref={register(pin.id)} className="sv-marker" data-selected={isSelected || undefined} data-hot={pin.id === hotPinId || undefined}>
            <button
              type="button"
              className="sv-pin"
              data-status={pin.status}
              aria-label={pin.description}
              title={pin.description}
              aria-pressed={isSelected}
              tabIndex={interactive ? 0 : -1}
              onClick={() => {
                if (interactive) {
                  onSelectPin(pin.id)
                }
              }}
              onPointerEnter={() => onHoverPin(pin.id)}
              onPointerLeave={() => onHoverPin(null)}
              onFocus={() => onHoverPin(pin.id)}
              onBlur={() => onHoverPin(null)}
            >
              {pin.label}
            </button>
            {isSelected && (
              <div className="sv-callout" aria-hidden="true">
                <span className="sv-callout-title">{pin.title}</span>
                {pin.price !== null && <span className="sv-callout-price">{pin.price}</span>}
              </div>
            )}
          </div>
        )
      })}
      <div ref={register(GHOST_BADGE)} className="sv-marker" aria-hidden="true">
        <span className="sv-pin sv-pin--ghost">+</span>
      </div>
    </div>
  )
}

function placeCallout(marker: HTMLElement, pin: Point2, room: LabelRoom) {
  const callout = marker.querySelector<HTMLElement>('.sv-callout')
  if (callout === null) {
    return
  }
  const label = { width: callout.offsetWidth, height: callout.offsetHeight }
  const [left, top] = calloutSpot({ pin, label, within: room.within, blocked: room.blocked })
  callout.style.transform = `translate(${Math.round(left - pin[0])}px, ${Math.round(top - pin[1])}px)`
}

type Projection = { element: HTMLElement; screen: Point2; distance: number; facing: boolean }

export function PinProjector(props: { pins: Pin[]; badgesRef: RefObject<BadgeRegistry>; ghostRef: RefObject<Placement | null>; labelRoomRef: RefObject<LabelRoom | null> }) {
  const { pins, badgesRef, ghostRef, labelRoomRef } = props
  const scratch = useMemo(() => ({ point: new Vector3(), normal: new Vector3(), toCamera: new Vector3() }), [])
  useFrame(({ camera, size }) => {
    const project = (element: HTMLElement | undefined, placement: Placement | null): Projection | null => {
      if (element === undefined) {
        return null
      }
      if (placement === null) {
        element.style.visibility = 'hidden'
        return null
      }
      const point = scratch.point.set(...placement.position)
      const facing = scratch.toCamera.copy(camera.position).sub(point).dot(scratch.normal.set(...placement.normal)) >= 0
      const distance = point.distanceTo(camera.position)
      point.project(camera)
      if (point.z > 1) {
        element.style.visibility = 'hidden'
        return null
      }
      return { element, screen: [((point.x + 1) / 2) * size.width, ((1 - point.y) / 2) * size.height], distance, facing }
    }
    const shown = pins.flatMap((pin) => project(badgesRef.current.get(pin.id), pin) ?? [])
    const spread = spreadBadges(shown.map((projection) => projection.screen))
    shown.forEach((projection, index) => {
      const { element, distance, facing } = projection
      const [x, y] = spread[index]
      const isRaised = element.dataset.selected !== undefined || element.dataset.hot !== undefined
      element.style.visibility = 'visible'
      element.style.transform = `translate(${x}px, ${y}px)`
      element.style.zIndex = String(Math.max(1, 1000 - Math.round(distance * 10)) + (isRaised ? 1000 : 0))
      element.dataset.facing = facing ? 'toward' : 'away'
      placeCallout(element, [x, y], labelRoomRef.current ?? { within: { left: 0, top: 0, right: size.width, bottom: size.height }, blocked: [] })
    })
    const ghost = project(badgesRef.current.get(GHOST_BADGE), ghostRef.current)
    if (ghost !== null) {
      ghost.element.style.visibility = 'visible'
      ghost.element.style.transform = `translate(${ghost.screen[0]}px, ${ghost.screen[1]}px)`
      ghost.element.style.zIndex = '2500'
    }
  })
  return null
}

export function SelectedSpot({ pin }: { pin: Pin | undefined }) {
  const pose = useMemo(() => {
    if (pin === undefined) {
      return null
    }
    const normal = new Vector3(...pin.normal).normalize()
    return {
      position: new Vector3(...pin.position).addScaledVector(normal, SPOT_LIFT_M),
      rotation: new Quaternion().setFromUnitVectors(FACING_Z, normal),
    }
  }, [pin])
  if (pose === null) {
    return null
  }
  return (
    <mesh position={pose.position} quaternion={pose.rotation} raycast={() => null} renderOrder={2}>
      <circleGeometry args={[SPOT_RADIUS_M, 40]} />
      <meshBasicMaterial color={TAPE} toneMapped={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
    </mesh>
  )
}
