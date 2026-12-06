import { useEffect, useEffectEvent, useState } from 'react'
import { Dialog } from './Dialog.tsx'
import { photoAlt, photoBeside, photoPlace } from './photos.ts'
import type { ScopeLine } from './schemas.ts'
import { StatusBadge } from './StatusBadge.tsx'

type Props = {
  line: ScopeLine
  number: number
  photoId: string
  canEdit: boolean
  onShow: (photoId: string) => void
  onRemove: (photoId: string) => Promise<boolean>
  onClose: () => void
}

type Removal = 'unasked' | 'asking' | 'removing' | 'kept'

const STEP_BY_KEY: Partial<Record<string, 1 | -1>> = { ArrowRight: 1, ArrowLeft: -1 }

export function PhotoDialog({ line, number, photoId, canEdit, onShow, onRemove, onClose }: Props) {
  const [removal, setRemoval] = useState<Removal>('unasked')
  const { photos } = line
  const index = photos.findIndex((photo) => photo.id === photoId)
  const photo = photos[index]
  const several = photos.length > 1

  function step(by: 1 | -1) {
    const beside = photoBeside(photos, photoId, by)
    if (beside !== null) onShow(beside.id)
  }

  const stepOnArrowKey = useEffectEvent((event: KeyboardEvent) => {
    const by = STEP_BY_KEY[event.key]
    if (by !== undefined && several) step(by)
  })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => stepOnArrowKey(event)
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  if (photo === undefined) return null
  const place = photoPlace(index, photos.length)
  const toRemove = several ? place.toLowerCase() : 'the photo'
  const asking = removal === 'asking' || removal === 'removing'

  async function remove() {
    setRemoval('removing')
    await onRemove(photoId)
    setRemoval('asking')
  }

  return (
    <Dialog title={several ? `Photos for line ${number}` : `Photo for line ${number}`} onClose={onClose}>
      {several && (
        <div className="row-actions">
          <button type="button" className="button" onClick={() => step(-1)}>
            Previous photo
          </button>
          <button type="button" className="button" onClick={() => step(1)}>
            Next photo
          </button>
        </div>
      )}
      <figure className="photo-view">
        <img src={photo.url} alt={photoAlt(line.title, index, photos.length)} />
        <figcaption className="line-row">
          <StatusBadge status={line.status} label={String(number)} />
          <span>{line.title}</span>
          <span className="photo-view-place" aria-live="polite">
            {several && place}
          </span>
        </figcaption>
      </figure>
      {canEdit && !asking && (
        <div className="row-actions">
          <button
            type="button"
            className="button"
            autoFocus={removal === 'kept'}
            onClick={() => setRemoval('asking')}
          >
            Remove this photo
          </button>
        </div>
      )}
      {asking && (
        <>
          <p className="dialog-note">
            {`Remove ${toRemove} from line ${number}, ${line.title}? The customer will no longer see it.`}
          </p>
          <div className="row-actions">
            <button
              type="button"
              className="button button-primary"
              onClick={remove}
              disabled={removal === 'removing'}
            >
              {removal === 'removing' ? 'Removing' : 'Yes, remove the photo'}
            </button>
            <button type="button" className="button" autoFocus onClick={() => setRemoval('kept')}>
              Keep it
            </button>
          </div>
        </>
      )}
    </Dialog>
  )
}
