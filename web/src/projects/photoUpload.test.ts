import { expect, test } from 'vitest'
import { HttpError } from '../shared/http.ts'
import { uploadProgress, whyUploadFailed } from './photoUpload.ts'
import { UnreadablePhoto } from './shrinkPhoto.ts'

test('an upload says which step it is on while it runs, and nothing otherwise', () => {
  expect(uploadProgress({ kind: 'shrinking' })).toBe('Making the photo smaller before it is sent.')
  expect(uploadProgress({ kind: 'sending' })).toBe('Sending the photo.')
  expect(uploadProgress({ kind: 'none' })).toBeNull()
  expect(uploadProgress({ kind: 'failed', reason: 'The server is busy.' })).toBeNull()
})

test('a refusal from the API is told in the words the API used', () => {
  const refusal = new HttpError('A line holds at most 6 photos. Remove one, then add this one again.', 422)

  expect(whyUploadFailed(refusal)).toBe(refusal.message)
})

test('a file the browser cannot read as a photo is told as that', () => {
  const unreadable = new UnreadablePhoto('Chalkline could not read that file as a photo.')

  expect(whyUploadFailed(unreadable)).toBe('Chalkline could not read that file as a photo.')
})

test('a dropped connection is told plainly, without the browser error text', () => {
  expect(whyUploadFailed(new TypeError('Failed to fetch'))).toBe(
    'It did not reach Chalkline. Check your connection, then add it again.',
  )
})
