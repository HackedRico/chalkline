import { useState } from 'react'
import { SpotPicker, type LonLat, type Near } from '../buildings/index.ts'
import { Dialog } from './Dialog.tsx'

export type Miss = { near: Near; message: string }

type Props = {
  miss: Miss
  finding: boolean
  failure: string | null
  onBuild: (picked: LonLat) => void
  onClose: () => void
}

export function PickBuildingDialog({ miss, finding, failure, onBuild, onClose }: Props) {
  const [picked, setPicked] = useState<LonLat | null>(null)
  return (
    <Dialog title="Show Chalkline the building" onClose={onClose}>
      <p className="dialog-note">{miss.message}</p>
      <p className="dialog-lede">
        The photo is centered on the {miss.near.pinpoints === 'street' ? 'street' : 'area'} the address services
        found. Drag it to the building, then click its roof. The job keeps the address you typed.
      </p>
      <SpotPicker near={miss.near} picked={picked} onPick={setPicked} />
      {failure !== null && <p className="problem" role="alert">{failure}</p>}
      <button
        type="button"
        className="button button-primary"
        disabled={picked === null || finding}
        onClick={() => picked !== null && onBuild(picked)}
      >
        {finding ? 'Building the model' : 'Build the model here'}
      </button>
    </Dialog>
  )
}
