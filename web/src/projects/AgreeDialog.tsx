import { useState } from 'react'
import { Dialog } from './Dialog.tsx'
import { STATUS_LABELS, groupByStatus, numberLines } from './lineStatus.ts'
import { formatCents } from './money.ts'
import { countAwaitingAnswer, countOf } from './openQuestions.ts'
import type { Project } from './schemas.ts'
import { StatusBadge } from './StatusBadge.tsx'

type Props = {
  project: Project
  onAgree: () => Promise<boolean>
  onClose: () => void
}

export function AgreeDialog({ project, onAgree, onClose }: Props) {
  const [saving, setSaving] = useState(false)
  const numbers = numberLines(project.lines)
  const total = formatCents(project.included_total_cents)
  const unanswered = countAwaitingAnswer(project.lines)

  async function agree() {
    setSaving(true)
    await onAgree()
    setSaving(false)
  }

  return (
    <Dialog title="Agree to this work and price" onClose={onClose}>
      <p className="dialog-lede">
        You are agreeing that <strong>{total}</strong> pays for the lines marked in the price, and
        nothing else.
      </p>
      {groupByStatus(project.lines).map(
        (group) =>
          group.lines.length > 0 && (
            <section key={group.status} className="recap">
              <h3>{STATUS_LABELS[group.status]}</h3>
              <ul>
                {group.lines.map((line) => (
                  <li key={line.id} className="line-row">
                    <StatusBadge status={line.status} label={String(numbers.get(line.id))} />
                    <span>{line.title}</span>
                    {line.price_cents !== null && <strong>{formatCents(line.price_cents)}</strong>}
                  </li>
                ))}
              </ul>
            </section>
          ),
      )}
      {unanswered > 0 && (
        <p className="dialog-warning" role="status">
          {`${countOf(unanswered, 'question of yours has', 'questions of yours have')} no answer yet. You can wait for the answer before you agree.`}
        </p>
      )}
      <p className="dialog-note">
        This is not a payment. If the contractor changes any line afterward, the agreement is
        cleared and you are asked again.
      </p>
      <div className="row-actions">
        <button type="button" className="button button-primary" onClick={agree} disabled={saving}>
          {saving ? 'Saving' : `I agree to ${total}`}
        </button>
        <button type="button" className="button" onClick={onClose}>
          Not yet
        </button>
      </div>
    </Dialog>
  )
}
