import { useState, type FormEvent } from 'react'
import type { Question, Role } from './schemas.ts'

const AUTHOR_LABELS: Record<Role, string> = { customer: 'Customer', contractor: 'Contractor' }

const NOTHING_TO_SEND: Record<Role, string> = {
  customer: 'Type your question, then send it.',
  contractor: 'Type your reply or note, then send it.',
}

type Props = {
  questions: Question[]
  role: Role
  draft: string
  onDraftChange: (text: string) => void
  onAsk: (text: string) => Promise<boolean>
}

export function Questions({ questions, role, draft, onDraftChange, onAsk }: Props) {
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const prompt = role === 'customer' ? 'Ask about this line' : 'Reply or add a note'
  const waiting = role === 'customer' && questions.at(-1)?.author === 'customer'

  async function submit(event: FormEvent) {
    event.preventDefault()
    const text = draft.trim()
    if (text === '') {
      setProblem(NOTHING_TO_SEND[role])
      return
    }
    setSending(true)
    const sent = await onAsk(text)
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
          <input
            value={draft}
            onChange={(event) => {
              onDraftChange(event.target.value)
              setProblem(null)
            }}
            required
            aria-invalid={problem !== null}
          />
          {problem && <span role="alert">{problem}</span>}
        </label>
        <button type="submit" className="button" disabled={sending}>
          {sending ? 'Sending' : 'Send'}
        </button>
      </form>
    </div>
  )
}
