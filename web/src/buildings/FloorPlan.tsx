import { useId, useMemo, useRef, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import { housePlan, overlap, roomOnPlan, spotOnPlan, steppedFrom, windowsNote, type HousePlan, type RoomOnPlan } from './floorPlan.ts'
import type { Point2 } from './geometry.ts'
import { arrowOf, type Pointer } from './input.ts'
import { arrowStepM, middleOf, pointUnder, sheetShape, viewBoxOf, type PlanBox } from './planSheet.ts'
import { floorName, type PlacedRoom } from './roomPlace.ts'
import type { Building } from './schemas.ts'
import './FloorPlan.css'

export type FloorPlanRoom = PlacedRoom & { id: string; name: string }
export type MarkedRoom = PlacedRoom & { name: string; caption?: string }

type Props = {
  building: Building
  level: number
  rooms: readonly FloorPlanRoom[]
  marked: MarkedRoom | null
  onMove?: (center: Point2) => void
}

type Drawn = { plan: HousePlan; others: { room: FloorPlanRoom; box: PlanBox }[]; marked: MarkedRoom | null; mark: RoomOnPlan | null }

const MARKED_CLASS = 'plan-marked'

export function FloorPlan({ building, level, rooms, marked, onMove }: Props) {
  const plan = useMemo(() => housePlan(building), [building])
  const others = useMemo(() => rooms.map((room) => ({ room, box: roomOnPlan(building, plan, room, level).box })), [building, plan, rooms, level])
  const mark = marked === null ? null : roomOnPlan(building, plan, marked, level)
  const drawn: Drawn = { plan, others, marked, mark }
  const floor = floorName(level).toLowerCase()
  const shape = sheetShape(plan.box)

  if (onMove === undefined || marked === null || mark === null) {
    const where = mark === null || marked === null ? '' : ` ${marked.name}: ${mark.place.description}.`
    return (
      <div className="plan plan-small" role="img" aria-label={`Plan of the ${floor}, with the street at the bottom.${where}`} style={shape}>
        <Drawing drawn={drawn} />
      </div>
    )
  }
  return <MovablePlan drawn={drawn} marked={marked} mark={mark} floor={floor} shape={shape} onMove={onMove} />
}

type MovableProps = {
  drawn: Drawn
  marked: MarkedRoom
  mark: RoomOnPlan
  floor: string
  shape: CSSProperties
  onMove: (center: Point2) => void
}

function MovablePlan({ drawn, marked, mark, floor, shape, onMove }: MovableProps) {
  const { plan } = drawn
  const sheetRef = useRef<HTMLDivElement>(null)
  const grabbedAt = useRef<Point2 | null>(null)
  const readoutId = useId()
  const overlapped = drawn.others.filter((other) => overlap(mark.box, other.box)).map((other) => other.room.name)

  function spotUnder(pointer: Pointer): Point2 | null {
    const point = pointUnder(sheetRef.current, plan.box, pointer)
    return point === null ? null : spotOnPlan(plan, point)
  }

  function putWhereClicked(event: MouseEvent<HTMLDivElement>) {
    const spot = spotUnder(event)
    const onTheRoomItself = event.target instanceof Element && event.target.classList.contains(MARKED_CLASS)
    if (spot !== null && !onTheRoomItself) {
      onMove(spot)
    }
  }

  function grab(event: PointerEvent<SVGRectElement>) {
    const spot = spotUnder(event)
    if (spot === null) {
      return
    }
    grabbedAt.current = [spot[0] - mark.place.center[0], spot[1] - mark.place.center[1]]
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function drag(event: PointerEvent<SVGRectElement>) {
    const spot = spotUnder(event)
    if (spot !== null && grabbedAt.current !== null) {
      onMove([spot[0] - grabbedAt.current[0], spot[1] - grabbedAt.current[1]])
    }
  }

  function letGo() {
    grabbedAt.current = null
  }

  function stepWithArrows(event: KeyboardEvent<HTMLDivElement>) {
    const arrow = arrowOf(event.key)
    if (arrow === null) {
      return
    }
    event.preventDefault()
    onMove(steppedFrom(plan, mark.place.center, arrow, arrowStepM(event.shiftKey)))
  }

  return (
    <div className="plan-frame">
      <div
        ref={sheetRef}
        className="plan"
        role="application"
        tabIndex={0}
        aria-label={`Plan of the ${floor}, with the street at the bottom. Arrow keys move ${marked.name}.`}
        aria-describedby={readoutId}
        style={shape}
        onClick={putWhereClicked}
        onKeyDown={stepWithArrows}
      >
        <Drawing drawn={drawn} hold={{ onPointerDown: grab, onPointerMove: drag, onPointerUp: letGo, onPointerCancel: letGo }} />
      </div>
      <p id={readoutId} className="plan-readout" role="status">
        <strong>{mark.place.description}.</strong> {windowsNote(mark.place)}
        {overlapped.length > 0 && ` It overlaps ${overlapped.join(' and ')}.`}
      </p>
    </div>
  )
}

type Hold = {
  onPointerDown: (event: PointerEvent<SVGRectElement>) => void
  onPointerMove: (event: PointerEvent<SVGRectElement>) => void
  onPointerUp: () => void
  onPointerCancel: () => void
}

function Drawing({ drawn, hold }: { drawn: Drawn; hold?: Hold }) {
  const { plan, others, marked, mark } = drawn
  const { box } = plan
  return (
    <>
      <svg viewBox={viewBoxOf(box)} preserveAspectRatio="none" aria-hidden="true">
        <rect className="plan-street" {...plan.street} />
        <polygon className="plan-house" points={plan.outline.map(([x, y]) => `${x},${y}`).join(' ')} />
        {others.map(({ room, box: roomBox }) => (
          <rect key={room.id} className="plan-room" {...roomBox} />
        ))}
        {mark !== null && <rect className={MARKED_CLASS} {...mark.box} {...hold} />}
        {mark?.windows.map((line, index) => (
          <line key={index} className="plan-window" x1={line.from[0]} y1={line.from[1]} x2={line.to[0]} y2={line.to[1]} />
        ))}
      </svg>
      <span className="plan-label plan-street-name" style={middleOf(box, plan.street)}>
        Street
      </span>
      {others.map(({ room, box: roomBox }) => (
        <span key={room.id} className="plan-label plan-room-name" style={middleOf(box, roomBox)}>
          {room.name}
        </span>
      ))}
      {mark !== null && marked !== null && (
        <span className="plan-label plan-marked-name" style={middleOf(box, mark.box)}>
          {marked.name}
          {marked.caption !== undefined && <small>{marked.caption}</small>}
        </span>
      )}
    </>
  )
}
