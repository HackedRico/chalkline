import { useState, type FormEvent } from 'react'
import type { LineDraft } from './lineDraft.ts'
import { STATUS_LABELS, STATUS_ORDER } from './lineStatus.ts'
import { formatCents, parseDollars } from './money.ts'
import type { LineStatus } from './schemas.ts'

type Props = {
  initial: LineDraft
  submitLabel: string
  onSubmit: (draft: LineDraft) => Promise<boolean>
  onCancel: () => void
}

export function LineForm({ initial, submitLabel, onSubmit, onCancel }: Props) {
  const [title, setTitle] = useState(initial.title)
  const [reason, setReason] = useState(initial.reason)
  const [status, setStatus] = useState<LineStatus>(initial.status)
  const [price, setPrice] = useState(
    initial.price_cents === null ? '' : formatCents(initial.price_cents),
  )
  const [priceProblem, setPriceProblem] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  function pricedCents(): number | null | 'invalid' {
    if (status !== 'included' || price.trim() === '') return null
    return parseDollars(price) ?? 'invalid'
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const cents = pricedCents()
    if (cents === 'invalid') {
      setPriceProblem('Type the price as a number, such as 450 or 1,400.')
      return
    }
    setSaving(true)
    await onSubmit({ title: title.trim(), reason: reason.trim(), status, price_cents: cents })
    setSaving(false)
  }

  return (
    <form className="line-form" onSubmit={submit}>
      <label className="field">
        <span>What is the work?</span>
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Replace the corner trim, front left"
          required
          autoFocus
        />
      </label>
      <fieldset className="choice">
        <legend>Is it in the price?</legend>
        {STATUS_ORDER.map((option) => (
          <label key={option} className={option === status ? 'choice-on' : undefined}>
            <input
              type="radio"
              name="status"
              value={option}
              checked={option === status}
              onChange={() => setStatus(option)}
            />
            {STATUS_LABELS[option]}
          </label>
        ))}
      </fieldset>
      {status === 'included' && (
        <label className="field">
          <span>Price for this line</span>
          <input
            value={price}
            onChange={(event) => {
              setPrice(event.target.value)
              setPriceProblem(null)
            }}
            placeholder="$450"
            inputMode="decimal"
            aria-invalid={priceProblem !== null}
          />
          {priceProblem && <span role="alert">{priceProblem}</span>}
        </label>
      )}
      <label className="field">
        <span>Why? One plain sentence.</span>
        <textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="The photo shows rot along the bottom edge."
          rows={2}
        />
      </label>
      <div className="row-actions">
        <button type="submit" className="button button-primary" disabled={saving}>
          {saving ? 'Saving' : submitLabel}
        </button>
        <button type="button" className="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}
