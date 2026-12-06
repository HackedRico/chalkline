import { displayAddress } from './address.ts'
import { agreedOn } from './agreement.ts'
import { STATUS_LABELS, groupByStatus, type LineNumbers } from './lineStatus.ts'
import { formatCents } from './money.ts'
import { photoAlt } from './photos.ts'
import { whereInWords } from './places.ts'
import type { Project } from './schemas.ts'

type Props = { project: Project; numbers: LineNumbers; spaceNameOf: (spaceId: string) => string }

function parties(project: Project): string {
  const from = project.contractor_name === '' ? '' : `From ${project.contractor_name}`
  const to = project.customer_name === '' ? '' : `for ${project.customer_name}`
  return [from, to].filter((part) => part !== '').join(' ')
}

export function PrintSheet({ project, numbers, spaceNameOf }: Props) {
  return (
    <section className="sheet" aria-hidden="true">
      <h1>{project.title}</h1>
      <p>{displayAddress(project.building.address)}</p>
      {parties(project) !== '' && <p>{parties(project)}</p>}
      <p className="sheet-total">
        Price for this scope: <strong>{formatCents(project.included_total_cents)}</strong>
      </p>
      <p>
        {project.agreed_at === null
          ? 'The customer has not agreed yet.'
          : `The customer agreed on ${agreedOn(project.agreed_at)}.`}
      </p>
      {groupByStatus(project.lines).map(
        (group) =>
          group.lines.length > 0 && (
            <section key={group.status}>
              <h2>{STATUS_LABELS[group.status]}</h2>
              <ol>
                {group.lines.map((line) => (
                  <li key={line.id} value={numbers.get(line.id)}>
                    <strong>{line.title}</strong>
                    {line.price_cents !== null && ` ${formatCents(line.price_cents)}`}
                    <br />
                    {line.reason}
                    {line.reason !== '' && ' '}
                    {`Where: ${whereInWords(line, spaceNameOf(line.space))}.`}
                    {line.questions.map((question) => (
                      <span key={question.id} className="sheet-said">
                        {`${question.author === 'customer' ? 'Customer' : 'Contractor'}: ${question.text}`}
                      </span>
                    ))}
                    {line.photos.length > 0 && (
                      <div className="sheet-photos">
                        {line.photos.map((photo, index) => (
                          <img
                            key={photo.id}
                            src={photo.thumbnail_url}
                            alt={photoAlt(line.title, index, line.photos.length)}
                            fetchPriority="low"
                          />
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          ),
      )}
      <p className="sheet-foot">
        Made with Chalkline. The 3D model shows where each line is. It is not a survey.
      </p>
    </section>
  )
}
