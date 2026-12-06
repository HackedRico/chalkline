import { useEffect, useRef } from 'react'
import { formValuesOf, type LineDraft } from './lineDraft.ts'
import { LineForm } from './LineForm.tsx'
import { AddPhotoButton, LinePhotos } from './LinePhotos.tsx'
import { formatCents } from './money.ts'
import { awaitsAnswer, countOf } from './openQuestions.ts'
import { NO_UPLOAD } from './photoUpload.ts'
import { PLACE_LABELS, isPinned, placeShown } from './places.ts'
import { Questions } from './Questions.tsx'
import { EXTERIOR, type Role, type ScopeLine } from './schemas.ts'
import { StatusBadge } from './StatusBadge.tsx'
import { READING, type RowState } from './useRowStates.ts'

type Props = {
  line: ScopeLine
  number: number
  spaceName: string
  showSpace: boolean
  role: Role
  selected: boolean
  hot: boolean
  row: RowState
  onRowChange: (changes: Partial<RowState>) => void
  onSelect: () => void
  onHover: (hovering: boolean) => void
  onPin: () => void
  onChange: (draft: LineDraft) => Promise<boolean>
  onRemove: () => void
  onAsk: (text: string) => Promise<boolean>
  onAddPhoto: (photo: File) => void
  onOpenPhoto: (photoId: string) => void
}

function questionTag(line: ScopeLine, role: Role): string | null {
  if (line.questions.length === 0) return null
  if (!awaitsAnswer(line)) return 'Answered'
  return role === 'contractor' ? 'Question waiting' : 'Waiting for an answer'
}

function rowClass(selected: boolean, hot: boolean): string {
  return ['line', selected && 'line-selected', hot && 'line-hot'].filter(Boolean).join(' ')
}

export function LineRow(props: Props) {
  const { line, number, role, selected, onSelect, onHover, onPin, onChange, onRemove } = props
  const { row, onRowChange } = props
  const { mode } = row
  const rowRef = useRef<HTMLLIElement>(null)
  const canEdit = role === 'contractor'
  const question = questionTag(line, role)
  const pinned = isPinned(line)
  const place = placeShown(line)

  useEffect(() => {
    if (selected) rowRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [selected])

  return (
    <li ref={rowRef} className={rowClass(selected, props.hot)}>
      <button
        type="button"
        className="line-head line-row"
        aria-expanded={selected}
        onClick={onSelect}
        onMouseEnter={() => onHover(true)}
        onMouseLeave={() => onHover(false)}
        onFocus={() => onHover(true)}
        onBlur={() => onHover(false)}
      >
        <StatusBadge status={line.status} label={String(number)} />
        <span className="line-row-title line-title">
          {line.title}
          <span className="line-tags">
            {props.showSpace && pinned && <span>{props.spaceName}</span>}
            {place !== null && <span>{PLACE_LABELS[place]}</span>}
            {!pinned && <span className="tag-warn">Not pinned</span>}
            {line.photos.length > 0 && <span>{countOf(line.photos.length, 'photo', 'photos')}</span>}
            {question !== null && (
              <span className={awaitsAnswer(line) ? 'tag-warn' : undefined}>{question}</span>
            )}
          </span>
        </span>
        {line.price_cents !== null && (
          <span className="line-row-note">{formatCents(line.price_cents)}</span>
        )}
      </button>
      {selected && mode.kind === 'reading' && (
        <div className="line-body">
          {line.reason !== '' && <p className="line-reason">{line.reason}</p>}
          <LinePhotos
            line={line}
            canEdit={canEdit}
            upload={row.upload}
            onOpen={props.onOpenPhoto}
            onDismissFailure={() => onRowChange({ upload: NO_UPLOAD })}
          />
          {canEdit && (
            <div className="row-actions">
              <button type="button" className="button button-primary" onClick={onPin}>
                {pinned ? 'Move the pin' : 'Pin it on the model'}
              </button>
              <AddPhotoButton
                line={line}
                number={number}
                upload={row.upload}
                onAdd={props.onAddPhoto}
              />
              <button
                type="button"
                className="button"
                onClick={() =>
                  onRowChange({ mode: { kind: 'editing', values: formValuesOf({ ...line, place }) } })
                }
              >
                Edit
              </button>
              <button
                type="button"
                className="button"
                onClick={() => onRowChange({ mode: { kind: 'removing' } })}
              >
                Remove
              </button>
            </div>
          )}
          <Questions
            questions={line.questions}
            role={role}
            draft={row.question}
            onDraftChange={(question) => onRowChange({ question })}
            onAsk={props.onAsk}
          />
        </div>
      )}
      {selected && mode.kind === 'removing' && (
        <div className="line-body">
          <p className="line-reason">
            {`Remove line ${number}? Its questions, its photos and its pin go with it.`}
          </p>
          <div className="row-actions">
            <button type="button" className="button button-primary" onClick={onRemove}>
              Yes, remove it
            </button>
            <button type="button" className="button" onClick={() => onRowChange({ mode: READING })}>
              Keep it
            </button>
          </div>
        </div>
      )}
      {selected && mode.kind === 'editing' && (
        <div className="line-body">
          <LineForm
            values={mode.values}
            outside={line.space === EXTERIOR}
            submitLabel={() => 'Save the line'}
            onChange={(values) => onRowChange({ mode: { kind: 'editing', values } })}
            onCancel={() => onRowChange({ mode: READING })}
            onSubmit={async (draft) => {
              const saved = await onChange(draft)
              if (saved) onRowChange({ mode: READING })
              return saved
            }}
          />
        </div>
      )}
    </li>
  )
}
