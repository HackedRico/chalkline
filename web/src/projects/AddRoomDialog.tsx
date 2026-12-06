import { useState, type FormEvent } from 'react'
import { roomKindSchema } from '../buildings/index.ts'
import type { NewRoom } from './api.ts'
import { Dialog } from './Dialog.tsx'
import { chooseKind, ROOM_KIND_CHOICES, ROOM_KINDS_IN_ORDER, roomFromDraft, startRoomDraft, typeFeet, typeName, type RoomFeet } from './roomDraft.ts'

type Props = { onAdd: (room: NewRoom) => Promise<boolean>; onClose: () => void }

export function AddRoomDialog({ onAdd, onClose }: Props) {
  const [draft, setDraft] = useState(startRoomDraft)
  const [nameProblem, setNameProblem] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (draft.name.trim() === '') {
      setNameProblem('Give the room a name, such as Garage.')
      return
    }
    setSaving(true)
    await onAdd(roomFromDraft(draft))
    setSaving(false)
  }

  function lengthField(label: string, side: keyof RoomFeet) {
    return (
      <label className="field">
        <span>{label}</span>
        <input
          type="number"
          min="3"
          max="200"
          step="0.5"
          value={draft.feet[side]}
          onChange={(event) => setDraft(typeFeet(draft, side, event.target.value))}
          required
        />
      </label>
    )
  }

  return (
    <Dialog title="Add a room" onClose={onClose}>
      <form className="line-form" onSubmit={submit}>
        <p className="dialog-note">
          Public records do not show the inside of a building, so a room is a simple sketch drawn
          from its kind and the sizes you give it. Measure wall to wall, in feet.
        </p>
        <label className="field">
          <span>What kind of room?</span>
          <select
            value={draft.kind}
            onChange={(event) => setDraft(chooseKind(draft, roomKindSchema.parse(event.target.value)))}
            autoFocus
          >
            {ROOM_KINDS_IN_ORDER.map((kind) => (
              <option key={kind} value={kind}>
                {ROOM_KIND_CHOICES[kind].label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Room name</span>
          <input
            value={draft.name}
            onChange={(event) => {
              setDraft(typeName(draft, event.target.value))
              setNameProblem(null)
            }}
            placeholder="Garage"
            required
            aria-invalid={nameProblem !== null}
          />
          {nameProblem && <span role="alert">{nameProblem}</span>}
        </label>
        <div className="field-row">
          {lengthField('Width', 'width')}
          {lengthField('Depth', 'depth')}
          {lengthField('Ceiling height', 'height')}
        </div>
        <div className="row-actions">
          <button type="submit" className="button button-primary" disabled={saving}>
            {saving ? 'Adding' : 'Add the room'}
          </button>
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  )
}
