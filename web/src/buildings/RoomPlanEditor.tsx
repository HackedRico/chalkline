import { useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { Point2 } from './footprint.ts'
import { added, alongWall, fixtureDepth, moved, nearestWall, removed, type Addition, type Piece } from './furnishings/arrange.ts'
import { FIXTURES, roomLayout, typicalLayout } from './furnishings/furnish.ts'
import { toRoomBox, type Box } from './furnishings/parts.ts'
import { wallFrame, type RoomWallSide } from './room.ts'
import { fixtureNameSchema, type FixtureName, type Room, type RoomLayout } from './schemas.ts'
import './RoomPlanEditor.css'

type Props = {
  room: Room
  onSave: (layout: RoomLayout) => Promise<boolean>
  onUseTypical: () => Promise<boolean>
  onDone: () => void
}

type Drag = { piece: Piece; pointerId: number; side: RoomWallSide; grab: number; start: Point2; travelled: boolean; preview: RoomLayout }

type Look = 'counter' | 'overhead' | 'item' | 'door' | 'window'
type Drawn = { piece: Piece; label: string; side: RoomWallSide; center: number; box: Box; look: Look }

const MARGIN_M = 0.45
const WALL_M = 0.14
const OPENING_REACH_M = 0.2
const STEP_M = 0.1
const BIG_STEP_M = 0.5
const DRAG_START_M = 0.05
const TALLEST_PLAN_PX = 320
const DRAWING_ORDER: readonly Look[] = ['counter', 'overhead', 'item', 'door', 'window']
const LOOKS: Partial<Record<FixtureName, Look>> = { counter: 'counter', upper_cabinets: 'overhead' }
const WALL_WORDS: Record<RoomWallSide, string> = { north: 'back', east: 'right', south: 'front', west: 'left' }
const ARROWS: Record<string, Point2> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }
type Choice = { value: string; label: string; addition: Addition }

const ADDITIONS: Choice[] = [
  { value: 'door', label: 'Door', addition: { kind: 'opening', opening: 'door' } },
  { value: 'window', label: 'Window', addition: { kind: 'opening', opening: 'window' } },
  ...fixtureNameSchema.options.map((name): Choice => ({ value: name, label: FIXTURES[name].label, addition: { kind: 'fixture', name } })),
]

export function RoomPlanEditor({ room, onSave, onUseTypical, onDone }: Props) {
  const saved = useMemo(() => roomLayout(room), [room])
  const [saving, setSaving] = useState<RoomLayout | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [selected, setSelected] = useState<Piece | null>(null)
  const [status, setStatus] = useState('')
  const sheetRef = useRef<HTMLDivElement>(null)
  const busy = useRef(false)
  const helpId = useId()
  const layout = drag?.preview ?? saving ?? saved
  const drawn = useMemo(() => piecesOnPlan(room, layout), [room, layout])
  const chosen = drawn.find((each) => samePiece(each.piece, selected)) ?? null
  const viewBox = { x: -room.width_m / 2 - MARGIN_M, y: -room.depth_m / 2 - MARGIN_M, width: room.width_m + 2 * MARGIN_M, height: room.depth_m + 2 * MARGIN_M }

  async function commit(change: () => Promise<boolean>, shown: RoomLayout, done: string) {
    if (busy.current) {
      return
    }
    busy.current = true
    setSaving(shown)
    setStatus('Saving…')
    const isSaved = await change()
    busy.current = false
    setSaving(null)
    setStatus(isSaved ? done : 'Not saved. The plan shows the last saved layout.')
  }

  function save(next: RoomLayout, done: string) {
    void commit(() => onSave(next), next, done)
  }

  function backToTypical() {
    void commit(onUseTypical, typicalLayout(room), 'The room is back to its typical layout.')
  }

  function spotUnder(pointer: { clientX: number; clientY: number }): Point2 | null {
    const edges = sheetRef.current?.getBoundingClientRect()
    if (edges === undefined || edges.width === 0 || edges.height === 0) {
      return null
    }
    return [viewBox.x + ((pointer.clientX - edges.left) / edges.width) * viewBox.width, viewBox.y + ((pointer.clientY - edges.top) / edges.height) * viewBox.height]
  }

  function grab(event: PointerEvent<SVGElement>, piece: Drawn) {
    const spot = spotUnder(event)
    if (spot === null || saving !== null) {
      return
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    const grabAlong = alongWall(room, piece.side, spot) - piece.center
    setDrag({ piece: piece.piece, pointerId: event.pointerId, side: piece.side, grab: grabAlong, start: spot, travelled: false, preview: layout })
  }

  function follow(event: PointerEvent<SVGElement>) {
    const spot = spotUnder(event)
    if (drag === null || spot === null || event.pointerId !== drag.pointerId) {
      return
    }
    const travelled = drag.travelled || Math.hypot(spot[0] - drag.start[0], spot[1] - drag.start[1]) > DRAG_START_M
    const wall = nearestWall(room, spot)
    const along = wall.side === drag.side ? wall.along - drag.grab : wall.along
    const preview = travelled ? (moved(room, saved, drag.piece, { side: wall.side, along }) ?? drag.preview) : drag.preview
    setDrag({ ...drag, travelled, preview })
  }

  function letGo(event: PointerEvent<SVGElement>) {
    if (drag === null || event.pointerId !== drag.pointerId) {
      return
    }
    setDrag(null)
    setSelected(drag.piece)
    if (drag.travelled && !sameLayout(drag.preview, saved)) {
      save(drag.preview, `Moved the ${labelOf(drag.preview, drag.piece).toLowerCase()}.`)
    }
  }

  function stepWithKeys(event: KeyboardEvent<SVGElement>, piece: Drawn) {
    if (saving !== null) {
      return
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      remove(piece)
      return
    }
    const arrow = ARROWS[event.key]
    const wall = wallFrame(room, piece.side)
    const direction = arrow === undefined ? 0 : arrow[0] * wall.along[0] + arrow[1] * wall.along[1]
    if (direction === 0) {
      return
    }
    event.preventDefault()
    const step = (event.shiftKey ? BIG_STEP_M : STEP_M) * direction
    const next = moved(room, saved, piece.piece, { side: piece.side, along: piece.center + step })
    if (next === null) {
      setStatus(`The ${piece.label.toLowerCase()} cannot go further that way.`)
      return
    }
    save(next, `Moved the ${piece.label.toLowerCase()}.`)
  }

  function remove(piece: Drawn) {
    if (saving !== null) {
      return
    }
    setSelected(null)
    save(removed(saved, piece.piece), `Removed the ${piece.label.toLowerCase()}.`)
  }

  function add(value: string) {
    const choice = ADDITIONS.find((each) => each.value === value)
    if (choice === undefined) {
      return
    }
    const next = added(room, saved, choice.addition)
    if (next === null) {
      setStatus(`No wall has room for a ${choice.label.toLowerCase()}.`)
      return
    }
    save(next, `Added a ${choice.label.toLowerCase()}.`)
  }

  return (
    <div className="room-plan">
      <div className="room-plan-head">
        <h2>Arrange {room.name}</h2>
        <button type="button" className="room-plan-button" onClick={onDone}>
          Done
        </button>
      </div>
      <p id={helpId} className="room-plan-help">
        Drag a door, window or fixture along a wall or onto another wall. The front wall is at the bottom. With a piece focused, the arrow keys slide it and Delete removes it.
      </p>
      <div
        ref={sheetRef}
        className="room-plan-sheet"
        style={{ aspectRatio: `${viewBox.width} / ${viewBox.height}`, maxWidth: `${(TALLEST_PLAN_PX * viewBox.width) / viewBox.height}px` }}
      >
        <svg viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`} preserveAspectRatio="none" role="group" aria-label={`Plan of ${room.name} from above`}>
          <rect className="room-plan-floor" x={-room.width_m / 2} y={-room.depth_m / 2} width={room.width_m} height={room.depth_m} />
          <rect className="room-plan-walls" x={-room.width_m / 2 - WALL_M / 2} y={-room.depth_m / 2 - WALL_M / 2} width={room.width_m + WALL_M} height={room.depth_m + WALL_M} />
          {drawn.map((piece) => (
            <rect
              key={`${piece.piece.kind}-${piece.piece.index}`}
              className={`room-plan-piece room-plan-${piece.look}`}
              data-selected={samePiece(piece.piece, selected) || undefined}
              data-dragging={samePiece(piece.piece, drag?.piece ?? null) || undefined}
              x={piece.box.min[0]}
              y={piece.box.min[2]}
              width={piece.box.max[0] - piece.box.min[0]}
              height={piece.box.max[2] - piece.box.min[2]}
              tabIndex={0}
              role="button"
              aria-label={`${piece.label} on the ${WALL_WORDS[piece.side]} wall`}
              aria-describedby={helpId}
              aria-pressed={samePiece(piece.piece, selected)}
              onPointerDown={(event) => grab(event, piece)}
              onPointerMove={follow}
              onPointerUp={letGo}
              onPointerCancel={() => setDrag(null)}
              onFocus={() => setSelected(piece.piece)}
              onKeyDown={(event) => stepWithKeys(event, piece)}
            />
          ))}
        </svg>
        {drawn
          .filter((piece) => piece.look === 'item')
          .map((piece) => (
            <span
              key={piece.piece.index}
              className="room-plan-label"
              data-turned={piece.side === 'east' || piece.side === 'west' || undefined}
              style={middleOf(viewBox, piece.box)}
              aria-hidden="true"
            >
              {piece.label}
            </span>
          ))}
      </div>
      {drawn.some((piece) => piece.look === 'counter' || piece.look === 'overhead') && (
        <p className="room-plan-help">Gray bars are counters. Dashed outlines are upper cabinets, over what stands below them.</p>
      )}
      <div className="room-plan-tools">
        <label className="room-plan-add">
          <span>Add</span>
          <select value="" onChange={(event) => add(event.target.value)} disabled={saving !== null}>
            <option value="" disabled>
              Pick one
            </option>
            {ADDITIONS.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>
        </label>
        {chosen !== null && (
          <button type="button" className="room-plan-button" onClick={() => remove(chosen)} disabled={saving !== null}>
            Remove the {chosen.label.toLowerCase()}
          </button>
        )}
        {room.layout !== null && (
          <button type="button" className="room-plan-link" onClick={backToTypical} disabled={saving !== null}>
            Go back to the typical layout
          </button>
        )}
      </div>
      <p className="room-plan-status" role="status">
        {status}
      </p>
    </div>
  )
}

function piecesOnPlan(room: Room, layout: RoomLayout): Drawn[] {
  const openings = layout.openings.map((opening, index): Drawn => {
    const box = toRoomBox(wallFrame(room, opening.side), {
      along: [opening.center - opening.width / 2, opening.center + opening.width / 2],
      out: [-WALL_M, OPENING_REACH_M],
      up: [0, 0],
    })
    return { piece: { kind: 'opening', index }, label: opening.kind === 'door' ? 'Door' : 'Window', side: opening.side, center: opening.center, box, look: opening.kind }
  })
  const fixtures = layout.fixtures.map((placed, index): Drawn => {
    const box = toRoomBox(wallFrame(room, placed.side), { along: placed.span, out: [0, fixtureDepth(room, placed)], up: [0, 0] })
    const look = LOOKS[placed.name] ?? 'item'
    return { piece: { kind: 'fixture', index }, label: FIXTURES[placed.name].label, side: placed.side, center: (placed.span[0] + placed.span[1]) / 2, box, look }
  })
  return [...fixtures, ...openings].sort((first, second) => DRAWING_ORDER.indexOf(first.look) - DRAWING_ORDER.indexOf(second.look))
}

function labelOf(layout: RoomLayout, piece: Piece): string {
  if (piece.kind === 'fixture') {
    return FIXTURES[layout.fixtures[piece.index].name].label
  }
  return layout.openings[piece.index].kind === 'door' ? 'Door' : 'Window'
}

function sameLayout(first: RoomLayout, second: RoomLayout): boolean {
  return JSON.stringify(first) === JSON.stringify(second)
}

function samePiece(first: Piece, second: Piece | null): boolean {
  return second !== null && first.kind === second.kind && first.index === second.index
}

function middleOf(viewBox: { x: number; y: number; width: number; height: number }, box: Box): { left: string; top: string } {
  const x = (box.min[0] + box.max[0]) / 2
  const z = (box.min[2] + box.max[2]) / 2
  return { left: `${((x - viewBox.x) / viewBox.width) * 100}%`, top: `${((z - viewBox.y) / viewBox.height) * 100}%` }
}
