import { requestJson } from '../shared/http.ts'
import { noteSchema, type Note } from './schemas.ts'

export async function listNotes(): Promise<Note[]> {
  return noteSchema.array().parse(await requestJson('/api/notes'))
}

export async function createNote(text: string): Promise<Note> {
  const created = await requestJson('/api/notes', {
    method: 'POST',
    body: JSON.stringify({ text }),
  })
  return noteSchema.parse(created)
}
