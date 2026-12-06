import { useId, useMemo, useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import { isArrowKey, overlap, planSheet, roomOnPlan, shareOfSheet, spotOnSheet, steppedFrom, windowsNote, type PlanBox, type PlanSheet, type RoomOnPlan } from './floorPlan.ts'
import type { Point2 } from './footprint.ts'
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

type Drawn = { sheet: PlanSheet; others: { room: FloorPlanRoom; box: PlanBox }[]; marked: MarkedRoom | null; mark: RoomOnPlan | null }

const BIG_STEP = 5
const TALLEST_PLAN_PX = 340
const MARKED_CLASS = 'plan-marked'

export function FloorPlan({ building, level, rooms, marked, onMove }: Props) {
  const sheet = useMemo(() => planSheet(building), [building])
  const others = useMemo(() => rooms.map((room) => ({ room, box: roomOnPlan(building, sheet, room, level).box })), [building, sheet, rooms, level])
  const mark = marked === null ? null : roomOnPlan(building, sheet, marked, level)
  const drawn: Drawn = { sheet, others, marked, mark }
  const floor = floorName(level).toLowerCase()
  const shape = { aspectRatio: `${sheet.box.width} / ${sheet.box.height}`, maxWidth: `${(TALLEST_PLAN_PX * sheet.box.width) / sheet.box.height}px` }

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
  shape: { aspectRatio: string; maxWidth: string }
  onMove: (center: Point2) => void
}

function MovablePlan({ drawn, marked, mark, floor, shape, onMove }: MovableProps) {
  const { sheet } = drawn
  const sheetRef = useRef<HTMLDivElement>(null)
  const grabbedAt = useRef<Point2 | null>(null)
  const readoutId = useId()
  const overlapped = drawn.others.filter((other) => overlap(mark.box, other.box)).map((other) => other.room.name)

  function spotUnder(pointer: { clientX: number; clientY: number }): Point2 | null {
    const edges = sheetRef.current?.getBoundingClientRect()
    if (edges === undefined || edges.width === 0 || edges.height === 0) {
      return null
    }
    return spotOnSheet(sheet, (pointer.clientX - edges.left) / edges.width, (pointer.clientY - edges.top) / edges.height)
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
    if ('setPointerCapture' in event.currentTarget) {
      event.currentTarget.setPointerCapture(event.pointerId)
    }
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
    if (!isArrowKey(event.key)) {
      return
    }
    event.preventDefault()
    onMove(steppedFrom(sheet, mark.place.center, event.key, event.shiftKey ? BIG_STEP : 1))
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
  const { sheet, others, marked, mark } = drawn
  const { box } = sheet
  return (
    <>
      <svg viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`} preserveAspectRatio="none" aria-hidden="true">
        <rect className="plan-street" {...sheet.street} />
        <polygon className="plan-house" points={sheet.outline.map(([x, y]) => `${x},${y}`).join(' ')} />
        {others.map(({ room, box: roomBox }) => (
          <rect key={room.id} className="plan-room" {...roomBox} />
        ))}
        {mark !== null && <rect className={MARKED_CLASS} {...mark.box} {...hold} />}
        {mark?.windows.map((line, index) => (
          <line key={index} className="plan-window" x1={line.from[0]} y1={line.from[1]} x2={line.to[0]} y2={line.to[1]} />
        ))}
      </svg>
      <span className="plan-label plan-street-name" style={middleOf(sheet, sheet.street)}>
        Street
      </span>
      {others.map(({ room, box: roomBox }) => (
        <span key={room.id} className="plan-label plan-room-name" style={middleOf(sheet, roomBox)}>
          {room.name}
        </span>
      ))}
      {mark !== null && marked !== null && (
        <span className="plan-label plan-marked-name" style={middleOf(sheet, mark.box)}>
          {marked.name}
          {marked.caption !== undefined && <small>{marked.caption}</small>}
        </span>
      )}
    </>
  )
}

function middleOf(sheet: PlanSheet, box: PlanBox): { left: string; top: string } {
  const [across, down] = shareOfSheet(sheet, [box.x + box.width / 2, box.y + box.height / 2])
  return { left: `${across * 100}%`, top: `${down * 100}%` }
}
