import { useEffect, useState, type FormEvent } from 'react'
import { createNote, listNotes } from './api.ts'
import type { Note } from './schemas.ts'

export function NotesPage() {
  const [notes, setNotes] = useState<Note[]>([])
  const [text, setText] = useState('')
  const [failure, setFailure] = useState<string | null>(null)

  useEffect(() => {
    listNotes().then(setNotes, (error: Error) => setFailure(error.message))
  }, [])

  async function addNote(event: FormEvent) {
    event.preventDefault()
    try {
      const note = await createNote(text)
      setNotes((current) => [...current, note])
      setText('')
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <main>
      <h1>Notes</h1>
      <form onSubmit={addNote}>
        <label>
          New note
          <input value={text} onChange={(event) => setText(event.target.value)} required />
        </label>
        <button type="submit">Add</button>
      </form>
      {failure && <p role="alert">{failure}</p>}
      <ul>
        {notes.map((note) => (
          <li key={note.id}>{note.text}</li>
        ))}
      </ul>
    </main>
  )
}
