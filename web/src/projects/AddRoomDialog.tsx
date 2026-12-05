import { useState, type FormEvent } from 'react'
import type { NewRoom } from './api.ts'
import { Dialog } from './Dialog.tsx'
import { feetToMeters } from './units.ts'

type Props = { onAdd: (room: NewRoom) => Promise<boolean>; onClose: () => void }

const DEFAULT_FEET = { width: '14', depth: '12', height: '8' }

export function AddRoomDialog({ onAdd, onClose }: Props) {
  const [name, setName] = useState('')
  const [feet, setFeet] = useState(DEFAULT_FEET)
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    await onAdd({
      name: name.trim(),
      width_m: feetToMeters(Number(feet.width)),
      depth_m: feetToMeters(Number(feet.depth)),
      height_m: feetToMeters(Number(feet.height)),
    })
    setSaving(false)
  }

  function lengthField(label: string, side: keyof typeof DEFAULT_FEET) {
    return (
      <label className="field">
        <span>{label}</span>
        <input
          type="number"
          min="3"
          max="200"
          step="0.5"
          value={feet[side]}
          onChange={(event) => setFeet({ ...feet, [side]: event.target.value })}
          required
        />
      </label>
    )
  }

  return (
    <Dialog title="Add a room" onClose={onClose}>
      <form className="line-form" onSubmit={submit}>
        <p className="dialog-note">
          Public records do not show the inside of a building, so a room starts as a simple box
          with the sizes you give it. Measure wall to wall, in feet.
        </p>
        <label className="field">
          <span>Room name</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Kitchen"
            required
            autoFocus
          />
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
