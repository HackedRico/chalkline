import { useId, useRef, useState, type FormEvent } from 'react'
import { FloorPlan, floorName, floorsOf, type Building } from '../buildings/index.ts'
import type { NewRoom } from './api.ts'
import { Dialog } from './Dialog.tsx'
import {
  addLabel,
  chooseFloor,
  chooseKind,
  draftPlace,
  draftProblems,
  moveRoom,
  ROOM_KIND_CHOICES,
  ROOM_KINDS_IN_ORDER,
  roomFromDraft,
  sideToFix,
  sizeInWords,
  sizeOnPlan,
  startRoomDraft,
  typeFeet,
  typeName,
  type House,
  type RoomFeet,
} from './roomDraft.ts'
import { roomsOnFloor } from './roomList.ts'
import type { ProjectRoom } from './schemas.ts'

type Props = {
  building: Building
  rooms: readonly ProjectRoom[]
  onAdd: (room: NewRoom) => Promise<boolean>
  onClose: () => void
}

export function AddRoomDialog({ building, rooms, onAdd, onClose }: Props) {
  const house: House = { building, rooms }
  const [draft, setDraft] = useState(() => startRoomDraft(house))
  const [saving, setSaving] = useState(false)
  const [checked, setChecked] = useState(false)
  const [sizeOpen, setSizeOpen] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const sizeRefs = useRef<Partial<Record<keyof RoomFeet, HTMLInputElement | null>>>({})
  const nameProblemId = useId()
  const sizeProblemId = useId()

  const problems = draftProblems(draft, house)
  const place = draftPlace(draft, house)
  const shownProblems = checked ? problems : { name: null, size: null }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const room = roomFromDraft(draft, house)
    if (room === null) {
      setChecked(true)
      if (problems.size !== null) setSizeOpen(true)
      const nameIsWrong = problems.name !== null
      window.requestAnimationFrame(() => (nameIsWrong ? nameRef.current : sizeRefs.current[sideToFix(draft)])?.focus())
      return
    }
    setSaving(true)
    await onAdd(room)
    setSaving(false)
  }

  function lengthField(label: string, side: keyof RoomFeet) {
    return (
      <label className="field">
        <span>{label}</span>
        <input
          ref={(field) => {
            sizeRefs.current[side] = field
          }}
          type="number"
          inputMode="decimal"
          min="3"
          max="200"
          step="0.5"
          value={draft.feet[side]}
          aria-invalid={shownProblems.size !== null && side === sideToFix(draft)}
          aria-describedby={shownProblems.size === null ? undefined : sizeProblemId}
          onChange={(event) => setDraft(typeFeet(draft, side, event.target.value, house))}
        />
      </label>
    )
  }

  return (
    <Dialog title="Add a room" onClose={onClose}>
      <form className="room-form" onSubmit={submit} noValidate>
        <fieldset className="room-step room-what">
          <legend>
            <span aria-hidden="true">1</span>What room is it?
          </legend>
          <div className="room-kinds">
            {ROOM_KINDS_IN_ORDER.map((kind) => (
              <label key={kind} className={kind === draft.kind ? 'room-kind room-choice-on' : 'room-kind'}>
                <input type="radio" name="room-kind" checked={kind === draft.kind} onChange={() => setDraft(chooseKind(draft, kind, house))} />
                {ROOM_KIND_CHOICES[kind].label}
              </label>
            ))}
          </div>
          <label className="field">
            <span>Room name</span>
            <input
              ref={nameRef}
              value={draft.name}
              placeholder="Garage"
              aria-invalid={shownProblems.name !== null}
              aria-describedby={shownProblems.name === null ? undefined : nameProblemId}
              onChange={(event) => setDraft(typeName(draft, event.target.value))}
            />
          </label>
          {shownProblems.name !== null && (
            <p id={nameProblemId} className="room-problem" role="alert">
              {shownProblems.name}
            </p>
          )}
        </fieldset>

        <fieldset className="room-step room-where">
          <legend>
            <span aria-hidden="true">2</span>Where is it?
          </legend>
          <div className="room-floors">
            {floorsOf(building).map((level) => (
              <label key={level} className={level === draft.level ? 'room-floor room-choice-on' : 'room-floor'}>
                <input type="radio" name="room-floor" checked={level === draft.level} onChange={() => setDraft(chooseFloor(draft, level, house))} />
                {floorName(level)}
              </label>
            ))}
          </div>
          <FloorPlan
            building={building}
            level={draft.level}
            rooms={roomsOnFloor(rooms, draft.level)}
            marked={{ ...draft.size, center: place.center, name: draft.name.trim() === '' ? 'New room' : draft.name.trim(), caption: sizeOnPlan(draft) }}
            onMove={(center) => setDraft(moveRoom(draft, center))}
          />
          <p className="room-hint">Tap the plan to put the room there, drag it, or move it with the arrow keys.</p>
        </fieldset>

        <fieldset className="room-step room-how-big">
          <legend>
            <span aria-hidden="true">3</span>How big is it?
          </legend>
          <p className="room-size">
            {sizeInWords(draft)}{' '}
            <button type="button" className="link" aria-expanded={sizeOpen} onClick={() => setSizeOpen(!sizeOpen)}>
              {sizeOpen ? 'Hide the sizes' : 'Change the size'}
            </button>
          </p>
          {sizeOpen && (
            <div className="room-sizes">
              <div className="field-row">
                {lengthField('Width, in feet', 'width')}
                {lengthField('Depth, in feet', 'depth')}
                {lengthField('Ceiling height, in feet', 'height')}
              </div>
              <p className="room-hint">Measure wall to wall. Width runs along the front of the house, depth from front to back.</p>
            </div>
          )}
          {shownProblems.size !== null && (
            <p id={sizeProblemId} className="room-problem" role="alert">
              {shownProblems.size}
            </p>
          )}
        </fieldset>

        <div className="room-actions">
          <button type="submit" className="button button-primary" disabled={saving}>
            {saving ? 'Adding' : addLabel(draft)}
          </button>
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  )
}
