import { useState, type FormEvent } from 'react'
import { PLACES, type Place } from '../buildings/index.ts'
import type { LineDraft, LineFormValues } from './lineDraft.ts'
import { STATUS_LABELS, STATUS_ORDER } from './lineStatus.ts'
import { formatCents, MAX_PRICE_CENTS, parseDollars } from './money.ts'
import { PLACE_LABELS } from './places.ts'

const CLICK_THE_SPOT = ''

type Props = {
  values: LineFormValues
  outside: boolean
  submitLabel: (place: Place | null) => string
  onChange: (values: LineFormValues) => void
  onSubmit: (draft: LineDraft) => Promise<boolean>
  onCancel: () => void
}

export function LineForm({ values, outside, submitLabel, onChange, onSubmit, onCancel }: Props) {
  const { title, reason, status, price } = values
  const place = outside ? values.place : null
  const [titleProblem, setTitleProblem] = useState<string | null>(null)
  const [priceProblem, setPriceProblem] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  function pricedCents(): number | null | 'invalid' {
    if (status !== 'included' || price.trim() === '') return null
    return parseDollars(price) ?? 'invalid'
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (title.trim() === '') {
      setTitleProblem('Say what the work is, such as "Replace the corner trim".')
      return
    }
    const cents = pricedCents()
    if (cents === 'invalid') {
      setPriceProblem(
        `Type the price as a number up to ${formatCents(MAX_PRICE_CENTS)}, such as 450 or 1,400.`,
      )
      return
    }
    setSaving(true)
    await onSubmit({ title: title.trim(), reason: reason.trim(), status, price_cents: cents, place })
    setSaving(false)
  }

  return (
    <form className="line-form" onSubmit={submit}>
      <label className="field">
        <span>What is the work?</span>
        <input
          value={title}
          onChange={(event) => {
            onChange({ ...values, title: event.target.value })
            setTitleProblem(null)
          }}
          placeholder="Replace the corner trim, front left"
          required
          autoFocus
          aria-invalid={titleProblem !== null}
        />
        {titleProblem && <span className="problem" role="alert">{titleProblem}</span>}
      </label>
      {outside && (
        <label className="field">
          <span>Where on the building?</span>
          <select
            value={place ?? CLICK_THE_SPOT}
            onChange={(event) =>
              onChange({
                ...values,
                place: PLACES.find((known) => known === event.target.value) ?? null,
              })
            }
          >
            <option value={CLICK_THE_SPOT}>I will click the spot</option>
            {PLACES.map((known) => (
              <option key={known} value={known}>
                {PLACE_LABELS[known]}
              </option>
            ))}
          </select>
        </label>
      )}
      <fieldset className="choice">
        <legend>Is it in the price?</legend>
        {STATUS_ORDER.map((option) => (
          <label key={option} className="option">
            <input
              type="radio"
              name="status"
              value={option}
              checked={option === status}
              onChange={() => onChange({ ...values, status: option })}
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
              onChange({ ...values, price: event.target.value })
              setPriceProblem(null)
            }}
            placeholder="$450"
            inputMode="decimal"
            aria-invalid={priceProblem !== null}
          />
          {priceProblem && <span className="problem" role="alert">{priceProblem}</span>}
        </label>
      )}
      <label className="field">
        <span>Why? One plain sentence.</span>
        <textarea
          value={reason}
          onChange={(event) => onChange({ ...values, reason: event.target.value })}
          placeholder="The photo shows rot along the bottom edge."
          rows={2}
        />
      </label>
      <div className="row-actions">
        <button type="submit" className="button button-primary" disabled={saving}>
          {saving ? 'Saving' : submitLabel(place)}
        </button>
        <button type="button" className="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}
