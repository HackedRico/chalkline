import { HttpError } from '../shared/http.ts'
import { UnreadablePhoto } from './shrinkPhoto.ts'

export type PhotoUpload =
  | { kind: 'none' }
  | { kind: 'shrinking' }
  | { kind: 'sending' }
  | { kind: 'failed'; reason: string }

export const NO_UPLOAD: PhotoUpload = { kind: 'none' }

const NOT_SENT = 'It did not reach Chalkline. Check your connection, then add it again.'

export function uploadProgress(upload: PhotoUpload): string | null {
  switch (upload.kind) {
    case 'shrinking':
      return 'Making the photo smaller before it is sent.'
    case 'sending':
      return 'Sending the photo.'
    case 'none':
    case 'failed':
      return null
    default: {
      const _exhaustive: never = upload
      return _exhaustive
    }
  }
}

export function whyUploadFailed(error: unknown): string {
  return error instanceof UnreadablePhoto || error instanceof HttpError ? error.message : NOT_SENT
}
