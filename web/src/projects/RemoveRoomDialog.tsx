import { useState } from 'react'
import { Dialog } from './Dialog.tsx'
import { countOf } from './openQuestions.ts'

type Props = {
  roomName: string
  lineCount: number
  onRemove: () => Promise<boolean>
  onClose: () => void
}

export function RemoveRoomDialog({ roomName, lineCount, onRemove, onClose }: Props) {
  const [saving, setSaving] = useState(false)

  async function remove() {
    setSaving(true)
    await onRemove()
    setSaving(false)
  }

  return (
    <Dialog title={`Remove ${roomName}?`} onClose={onClose}>
      <p className="dialog-note">
        {lineCount === 0
          ? 'No lines are pinned in this room.'
          : `${countOf(lineCount, 'line in this room stays', 'lines in this room stay')} in the scope, without a pin. You can pin them again outside or in another room.`}
      </p>
      <div className="row-actions">
        <button type="button" className="button button-primary" onClick={remove} disabled={saving}>
          {saving ? 'Removing' : 'Remove the room'}
        </button>
        <button type="button" className="button" onClick={onClose}>
          Keep it
        </button>
      </div>
    </Dialog>
  )
}
