import { useRef, type ChangeEvent } from 'react'
import { MAX_PHOTOS_PER_LINE, isFull, photoAlt } from './photos.ts'
import { uploadProgress, type PhotoUpload } from './photoUpload.ts'
import type { ScopeLine } from './schemas.ts'

type StripProps = {
  line: ScopeLine
  canEdit: boolean
  upload: PhotoUpload
  onOpen: (photoId: string) => void
  onDismissFailure: () => void
}

export function LinePhotos({ line, canEdit, upload, onOpen, onDismissFailure }: StripProps) {
  const { photos } = line
  const progress = uploadProgress(upload)
  const full = canEdit && isFull(photos)
  if (photos.length === 0 && upload.kind === 'none') return null

  return (
    <div className="photos">
      {(photos.length > 0 || progress !== null) && (
        <ul className="photo-strip">
          {photos.map((photo, index) => (
            <li key={photo.id}>
              <button type="button" className="photo-thumb" onClick={() => onOpen(photo.id)}>
                <img src={photo.thumbnail_url} alt={photoAlt(line.title, index, photos.length)} />
              </button>
            </li>
          ))}
          {progress !== null && <li className="photo-pending" aria-hidden="true" />}
        </ul>
      )}
      {progress !== null && (
        <p className="photos-note" role="status">
          {progress}
        </p>
      )}
      {upload.kind === 'failed' && (
        <p className="problem photos-problem" role="alert">
          {`That photo was not added. ${upload.reason}`}
          <button type="button" className="link" onClick={onDismissFailure}>
            Dismiss
          </button>
        </p>
      )}
      {full && (
        <p className="photos-note">
          {`This line has ${MAX_PHOTOS_PER_LINE} photos, the most a line holds. Remove one to add another.`}
        </p>
      )}
    </div>
  )
}

type AddProps = {
  line: ScopeLine
  number: number
  upload: PhotoUpload
  onAdd: (photo: File) => void
}

export function AddPhotoButton({ line, number, upload, onAdd }: AddProps) {
  const pickerRef = useRef<HTMLInputElement>(null)
  const busy = uploadProgress(upload) !== null

  function picked(event: ChangeEvent<HTMLInputElement>) {
    const photo = event.target.files?.[0]
    event.target.value = ''
    if (photo !== undefined) onAdd(photo)
  }

  return (
    <>
      <input
        ref={pickerRef}
        type="file"
        accept="image/*"
        hidden
        aria-label={`Photo for line ${number}`}
        onChange={picked}
      />
      <button
        type="button"
        className="button"
        disabled={busy || isFull(line.photos)}
        onClick={() => pickerRef.current?.click()}
      >
        Add a photo
      </button>
    </>
  )
}
