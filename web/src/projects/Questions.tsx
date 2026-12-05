import { useState, type FormEvent } from 'react'
import type { Question, Role } from './schemas.ts'

const AUTHOR_LABELS: Record<Role, string> = { customer: 'Customer', contractor: 'Contractor' }

type Props = {
  questions: Question[]
  role: Role
  draft: string
  onDraftChange: (text: string) => void
  onAsk: (text: string) => Promise<boolean>
}

export function Questions({ questions, role, draft, onDraftChange, onAsk }: Props) {
  const [sending, setSending] = useState(false)
  const prompt = role === 'customer' ? 'Ask about this line' : 'Reply or add a note'
  const waiting = role === 'customer' && questions.at(-1)?.author === 'customer'

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSending(true)
    const sent = await onAsk(draft.trim())
    setSending(false)
    if (sent) onDraftChange('')
  }

  return (
    <div className="questions">
      {questions.length > 0 && (
        <ul>
          {questions.map((question) => (
            <li key={question.id} className={`said said-${question.author}`}>
              <span className="said-by">
                {question.author === role ? 'You' : AUTHOR_LABELS[question.author]}
              </span>
              {question.text}
            </li>
          ))}
        </ul>
      )}
      {waiting && (
        <p className="questions-note">Sent. The contractor's answer will show up here.</p>
      )}
      <form onSubmit={submit} className="ask">
        <label className="field">
          <span>{prompt}</span>
          <input value={draft} onChange={(event) => onDraftChange(event.target.value)} required />
        </label>
        <button type="submit" className="button" disabled={sending}>
          {sending ? 'Sending' : 'Send'}
        </button>
      </form>
    </div>
  )
}
