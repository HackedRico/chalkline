import { useState } from 'react'
import { agreedOn } from './agreement.ts'
import { EMPTY_LINE, formValuesOf, type LineDraft, type LineFormValues } from './lineDraft.ts'
import { LineForm } from './LineForm.tsx'
import { LineRow } from './LineRow.tsx'
import { STATUS_HINTS, STATUS_LABELS, groupByStatus, type LineNumbers } from './lineStatus.ts'
import { formatCents } from './money.ts'
import { countAwaitingAnswer, countOf } from './openQuestions.ts'
import { isPinned } from './places.ts'
import { customerPath } from './links.ts'
import type { Project, Role } from './schemas.ts'
import { StatusBadge } from './StatusBadge.tsx'
import type { RowState } from './useRowStates.ts'

const COPIED_NOTE_MS = 3000

type Props = {
  project: Project
  role: Role
  numbers: LineNumbers
  outsideOpen: boolean
  selectedLineId: string | null
  hotLineId: string | null
  touring: boolean
  spaceNameOf: (spaceId: string) => string
  rowOf: (lineId: string) => RowState
  onRowChange: (lineId: string, changes: Partial<RowState>) => void
  onSelectLine: (lineId: string | null) => void
  onHoverLine: (lineId: string | null) => void
  onStartAdding: () => void
  onAddLine: (draft: LineDraft) => Promise<boolean>
  onChangeLine: (lineId: string, draft: LineDraft) => Promise<boolean>
  onRemoveLine: (lineId: string) => void
  onPinLine: (lineId: string) => void
  onAsk: (lineId: string, text: string) => Promise<boolean>
  onAddPhoto: (lineId: string, photo: File) => void
  onOpenPhoto: (lineId: string, photoId: string) => void
  onStartAgreeing: () => void
  onToggleTour: () => void
}

type LinkNote = 'none' | 'copied' | 'manual'

function parties(project: Project, role: Role): string | null {
  if (role === 'customer' && project.contractor_name !== '') {
    return `From ${project.contractor_name}`
  }
  if (role === 'contractor' && project.customer_name !== '') {
    return `For ${project.customer_name}`
  }
  return null
}

function AgreementStatus({ project, role }: { project: Project; role: Role }) {
  if (project.agreed_at !== null) {
    return (
      <>
        <p className="agreed-band">{`Agreed on ${agreedOn(project.agreed_at)}`}</p>
        <p className="agreement">
          {role === 'customer'
            ? 'If the contractor changes any line, you are asked again.'
            : 'Changing a line or a room clears this, and the customer is asked again.'}
        </p>
      </>
    )
  }
  if (role === 'customer') {
    return <p className="agreement">Read each line, ask about anything unclear, then agree.</p>
  }
  const waiting = countAwaitingAnswer(project.lines)
  return (
    <p className="agreement">
      The customer has not agreed yet.
      {waiting > 0 && (
        <strong>{` ${countOf(waiting, 'question is', 'questions are')} waiting for your answer.`}</strong>
      )}
    </p>
  )
}

export function ScopePanel(props: Props) {
  const { project, role, numbers, selectedLineId, onSelectLine } = props
  const [newLine, setNewLine] = useState<LineFormValues | null>(null)
  const [linkNote, setLinkNote] = useState<LinkNote>('none')
  const groups = groupByStatus(project.lines)
  const includedCount = groups[0]?.lines.length ?? 0
  const unpinned = project.lines.filter((line) => !isPinned(line)).length
  const pinned = project.lines.length - unpinned
  const customerLink = `${window.location.origin}${customerPath(project.id)}`
  const from = parties(project, role)

  async function copyCustomerLink() {
    try {
      await navigator.clipboard.writeText(customerLink)
      setLinkNote('copied')
      window.setTimeout(() => setLinkNote('none'), COPIED_NOTE_MS)
    } catch {
      setLinkNote('manual')
    }
  }

  return (
    <aside className="panel" aria-label="Scope of work">
      <header className="panel-head">
        <h2>Scope of work</h2>
        {from !== null && <p className="panel-from">{from}</p>}
        <AgreementStatus project={project} role={role} />
        <div className="panel-tools">
          {pinned > 0 && (
            <button type="button" className="link" onClick={props.onToggleTour}>
              {props.touring ? 'Stop the walk through' : 'Walk me through it'}
            </button>
          )}
          {project.lines.length > 0 && (
            <button type="button" className="link" onClick={() => window.print()}>
              Print a copy
            </button>
          )}
        </div>
      </header>

      <div className="total">
        <span>
          {includedCount === 0
            ? 'Price for this scope'
            : `Price for the ${countOf(includedCount, 'line', 'lines')} in the price`}
        </span>
        <strong>{formatCents(project.included_total_cents)}</strong>
      </div>

      <div className="panel-scroll">
        {project.lines.length === 0 && newLine === null && (
          <p className="empty">
            {role === 'contractor'
              ? 'No lines yet. Add the first piece of work, then name the place on the building or click the spot on the model.'
              : 'The contractor has not added any work yet.'}
          </p>
        )}
        {groups.map(
          (group) =>
            group.lines.length > 0 && (
              <section key={group.status} className="group">
                <h3>
                  <StatusBadge status={group.status} label="" />
                  {STATUS_LABELS[group.status]}
                  <span className="group-count">{group.lines.length}</span>
                </h3>
                <p className="group-hint">{STATUS_HINTS[group.status]}</p>
                <ul>
                  {group.lines.map((line) => (
                    <LineRow
                      key={line.id}
                      line={line}
                      number={numbers.get(line.id) ?? line.position}
                      spaceName={props.spaceNameOf(line.space)}
                      showSpace={project.rooms.length > 0}
                      role={role}
                      selected={line.id === selectedLineId}
                      hot={line.id === props.hotLineId}
                      row={props.rowOf(line.id)}
                      onRowChange={(changes) => props.onRowChange(line.id, changes)}
                      onSelect={() => onSelectLine(line.id === selectedLineId ? null : line.id)}
                      onHover={(hovering) => props.onHoverLine(hovering ? line.id : null)}
                      onPin={() => props.onPinLine(line.id)}
                      onChange={(draft) => props.onChangeLine(line.id, draft)}
                      onRemove={() => props.onRemoveLine(line.id)}
                      onAsk={(text) => props.onAsk(line.id, text)}
                      onAddPhoto={(photo) => props.onAddPhoto(line.id, photo)}
                      onOpenPhoto={(photoId) => props.onOpenPhoto(line.id, photoId)}
                    />
                  ))}
                </ul>
              </section>
            ),
        )}
        {newLine !== null && (
          <section className="group">
            <h3>New line</h3>
            <LineForm
              values={newLine}
              outside={props.outsideOpen}
              submitLabel={(place) => (place === null ? 'Add, then pin it' : 'Add the line')}
              onChange={setNewLine}
              onCancel={() => setNewLine(null)}
              onSubmit={async (draft) => {
                const added = await props.onAddLine(draft)
                if (added) setNewLine(null)
                return added
              }}
            />
          </section>
        )}
      </div>

      <footer className="panel-foot">
        {role === 'contractor' && (
          <>
            <button
              type="button"
              className="button button-primary"
              onClick={() => {
                props.onStartAdding()
                setNewLine(formValuesOf(EMPTY_LINE))
              }}
              disabled={newLine !== null}
            >
              Add a line
            </button>
            <button type="button" className="button" onClick={copyCustomerLink}>
              {linkNote === 'copied' ? 'Link copied' : 'Copy the customer link'}
            </button>
            {linkNote === 'manual' && (
              <label className="field foot-wide">
                <span>Copy this link and send it to the customer</span>
                <input value={customerLink} readOnly onFocus={(event) => event.target.select()} />
              </label>
            )}
            <p className="foot-note foot-wide">
              {unpinned > 0 &&
                `${countOf(unpinned, 'line is', 'lines are')} not pinned to the model yet. `}
              <a className="link" href={customerLink} target="_blank" rel="noreferrer">
                Open the customer's view
              </a>
            </p>
          </>
        )}
        {role === 'customer' && project.agreed_at === null && (
          <button
            type="button"
            className="button button-primary"
            onClick={props.onStartAgreeing}
            disabled={project.lines.length === 0}
          >
            Agree to this work and price
          </button>
        )}
      </footer>
    </aside>
  )
}
