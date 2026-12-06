import { STATUS_HINTS, STATUS_LABELS, STATUS_ORDER } from './lineStatus.ts'
import type { LineStatus } from './schemas.ts'
import { SideWall } from './SideWall.tsx'
import { StatusBadge } from './StatusBadge.tsx'

type SampleLine = { number: number; status: LineStatus; title: string; note: string }

const QUOTE_LINE = { text: 'Patch and paint siding, side wall', price: '$500' }

const PINNED_LINES: readonly SampleLine[] = [
  { number: 2, status: 'included', title: 'Patch the siding under the window', note: '$300' },
  { number: 3, status: 'included', title: 'Paint the new wood to match', note: '$200' },
  {
    number: 5,
    status: 'excluded',
    title: 'Repaint the whole side wall',
    note: STATUS_LABELS.excluded,
  },
]

const STATUS_EXAMPLES: Record<LineStatus, SampleLine> = {
  included: { number: 1, status: 'included', title: 'Replace the rotted corner trim', note: '$450' },
  excluded: { number: 5, status: 'excluded', title: 'Repaint the whole side wall', note: '' },
  done: { number: 7, status: 'done', title: 'Replace the far corner trim', note: '' },
}

const STEPS = [
  {
    title: 'Type the address',
    body: 'Chalkline finds the building in public records and draws it in 3D. This can take up to a minute.',
  },
  {
    title: 'Pin each line of work',
    body: 'Click the model where the work goes. Give the line a price, or mark it as not in the price or already done.',
  },
  {
    title: 'Send the customer the link',
    body: 'They see the same model and the same list. They ask about anything unclear, then agree to the work and the price.',
  },
]

const RULES = [
  {
    title: 'Only your link can change the scope',
    body: "Your link carries a secret key. The customer's link has none, so they can read, ask and agree, and they cannot edit a line.",
  },
  {
    title: 'A change after they agree asks them again',
    body: 'Change any line once the customer has agreed and Chalkline clears the agreement. They read the new scope and agree to it or not.',
  },
  {
    title: 'The customer needs the link and nothing else',
    body: 'No account and no app. On a phone the model stays at the top with the list under it. They can ask a question on any line and print a copy.',
  },
  {
    title: 'The building comes from public records',
    body: 'The US Census matches the address, OpenStreetMap gives the outline, and the Maryland property record gives the floors and the year built. When a record is missing, Chalkline estimates the value and says so. The model shows where each line is. It is not a survey.',
  },
]

function SampleLineRow({ line }: { line: SampleLine }) {
  return (
    <li className="start-line">
      <StatusBadge status={line.status} label={String(line.number)} />
      <span className="start-line-title">{line.title}</span>
      <span className="start-line-note">{line.note}</span>
    </li>
  )
}

function Readings() {
  return (
    <section className="start-band start-readings">
      <div className="start-inner">
        <h2>One line on a quote, read two ways</h2>
        <p className="start-quote">
          <span>{QUOTE_LINE.text}</span>
          <span className="start-quote-leader" aria-hidden="true" />
          <span>{QUOTE_LINE.price}</span>
        </p>
        <div className="start-walls">
          <figure className="start-wall">
            <SideWall reading="customer" />
            <figcaption>
              <h3>The customer reads the whole wall</h3>
              <p>New siding and fresh paint from corner to corner.</p>
            </figcaption>
          </figure>
          <figure className="start-wall">
            <SideWall reading="contractor" />
            <figcaption>
              <h3>The contractor priced one patch</h3>
              <p>The boards under the window, painted to match.</p>
            </figcaption>
          </figure>
          <figure className="start-wall start-wall-pinned">
            <SideWall reading="pinned" />
            <figcaption>
              <h3>Chalkline pins each line to its spot</h3>
              <ul>
                {PINNED_LINES.map((line) => (
                  <SampleLineRow key={line.number} line={line} />
                ))}
              </ul>
            </figcaption>
          </figure>
          <p className="start-readings-close">
            On paper, nobody finds out which reading was right until the work is under way. On the
            model, both of you point at the same boards before anyone signs.
          </p>
        </div>
      </div>
    </section>
  )
}

function Steps() {
  return (
    <section id="how" className="start-band">
      <div className="start-inner">
        <h2>How a job goes</h2>
        <ol className="start-steps">
          {STEPS.map((step, index) => (
            <li key={step.title}>
              <span className="start-step-number" aria-hidden="true">
                {index + 1}
              </span>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </li>
          ))}
        </ol>
        <div className="start-marks">
          <div className="start-marks-intro">
            <h2>Every line says whether the price covers it</h2>
            <p>
              The same three marks are on the pins and on the list. None of them depends on color
              alone.
            </p>
          </div>
          <ul className="start-marks-list">
            {STATUS_ORDER.map((status) => (
              <li key={status}>
                <h3>{STATUS_LABELS[status]}</h3>
                <p>{STATUS_HINTS[status]}</p>
                <ul>
                  <SampleLineRow line={STATUS_EXAMPLES[status]} />
                </ul>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

function Rules() {
  return (
    <section className="start-band start-rules">
      <div className="start-inner">
        <h2>What keeps it honest</h2>
        <ul>
          {RULES.map((rule) => (
            <li key={rule.title}>
              <h3>{rule.title}</h3>
              <p>{rule.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export function StartStory({ onStart }: { onStart: () => void }) {
  return (
    <>
      <Readings />
      <Steps />
      <Rules />
      <section className="start-band start-close">
        <div className="start-inner">
          <h2>Start with the address of your next job</h2>
          <button type="button" className="button button-primary button-big" onClick={onStart}>
            Type an address
          </button>
        </div>
      </section>
      <footer className="start-foot">
        <p>
          Building data comes from the US Census Geocoder, OpenStreetMap contributors and Maryland
          Real Property Assessments.
        </p>
      </footer>
    </>
  )
}
