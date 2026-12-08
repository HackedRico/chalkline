import { STATUS_HINTS, STATUS_LABELS, STATUS_ORDER } from './lineStatus.ts'
import { formatCents } from './money.ts'
import type { LineStatus, ScopeLine } from './schemas.ts'
import { SideWall } from './SideWall.tsx'
import { StartQuestions } from './StartQuestions.tsx'
import { StatusBadge } from './StatusBadge.tsx'
import './StartStory.css'

type SampleLine = Pick<ScopeLine, 'status' | 'title' | 'price_cents'> & { number: number }

const QUOTE_LINE = { text: 'Patch and paint siding, side wall', price_cents: 50000 }

const PINNED_LINES: readonly SampleLine[] = [
  { number: 2, status: 'included', title: 'Patch the siding under the window', price_cents: 30000 },
  { number: 3, status: 'included', title: 'Paint the new wood to match', price_cents: 20000 },
  { number: 5, status: 'excluded', title: 'Repaint the whole side wall', price_cents: null },
]

const STATUS_EXAMPLES: Record<LineStatus, SampleLine> = {
  included: { number: 1, status: 'included', title: 'Replace the rotted corner trim', price_cents: 45000 },
  excluded: { number: 5, status: 'excluded', title: 'Repaint the whole side wall', price_cents: null },
  done: { number: 7, status: 'done', title: 'Replace the far corner trim', price_cents: null },
}

const STEPS = [
  {
    who: 'You',
    title: 'Type the address',
    body: 'Chalkline finds the building in public records and draws it in 3D. Any US address works, and it usually takes a few seconds.',
  },
  {
    who: 'You',
    title: 'Pin each line of work',
    body: 'Click the model where the work goes, or name the spot: the front wall, the back left corner, the roof. Give the line a price, or mark it as not in the price or already done.',
  },
  {
    who: 'Your customer',
    title: 'Open the link and agree',
    body: 'They see the same model and the same list, on a phone or a computer, with no account. They tap a pin to read the line, ask about anything unclear, then agree to the work and the price.',
  },
  {
    who: 'You and your customer',
    title: 'Agree again after a change',
    body: 'Change any line after they agree and Chalkline clears the agreement. They read the new scope and agree to it or not.',
  },
]

function SampleLineRow({ line, namesStatus }: { line: SampleLine; namesStatus: boolean }) {
  const statusNote = namesStatus ? STATUS_LABELS[line.status] : ''
  return (
    <li className="start-line line-row">
      <StatusBadge status={line.status} label={String(line.number)} />
      <span className="line-row-title">{line.title}</span>
      <span className="line-row-note">{line.price_cents === null ? statusNote : formatCents(line.price_cents)}</span>
    </li>
  )
}

function Why() {
  return (
    <section id="why" className="start-band start-why">
      <div className="start-inner">
        <h2>Why Chalkline exists</h2>
        <p className="start-quote">
          <span>{QUOTE_LINE.text}</span>
          <span className="start-quote-leader" aria-hidden="true" />
          <span>{formatCents(QUOTE_LINE.price_cents)}</span>
        </p>
        <p className="start-why-lede">
          One line on a quote, and two people who read it two ways.
        </p>
        <div className="start-walls">
          <figure className="start-wall">
            <SideWall reading="customer" />
            <figcaption>
              <h3>Your customer pictures the whole wall</h3>
              <p>New siding and fresh paint from corner to corner.</p>
            </figcaption>
          </figure>
          <figure className="start-wall">
            <SideWall reading="contractor" />
            <figcaption>
              <h3>You priced one patch</h3>
              <p>The boards under the window, painted to match.</p>
            </figcaption>
          </figure>
          <figure className="start-wall start-wall-pinned">
            <SideWall reading="pinned" />
            <figcaption>
              <h3>Chalkline pins each line to its spot</h3>
              <ul>
                {PINNED_LINES.map((line) => (
                  <SampleLineRow key={line.number} line={line} namesStatus />
                ))}
              </ul>
            </figcaption>
          </figure>
        </div>
        <div className="start-motive">
          <p className="start-motive-main">
            On paper, nobody finds out which reading was right until the work is under way, and by
            then the disagreement costs one of you money. On the model, you both point at the same
            boards before anyone signs.
          </p>
          <div className="start-motive-facts">
            <p>
              California's contractor board opened 20,092 complaints in 2025 and says most of them
              allege incomplete or defective work.{' '}
              <a href="https://cslb.ca.gov/Resources/Reports/AccomplishmentsActivities/Accomplishments2025.pdf">
                CSLB 2025 report
              </a>
            </p>
            <p>
              Maryland requires a home improvement contract to be in writing, signed by both sides,
              and to describe the work and the materials.{' '}
              <a href="https://mgaleg.maryland.gov/2026RS/Statute_Web/gbr/8-501.pdf">
                Business Regulation 8-501
              </a>
            </p>
            <p>
              Chalkline turns that written description into something both of you can point at.
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}

function Steps() {
  return (
    <section id="how" className="start-band start-how">
      <div className="start-inner">
        <h2>How a job goes</h2>
        <ol className="start-steps">
          {STEPS.map((step, index) => (
            <li key={step.title}>
              <span className="start-step-pin" aria-hidden="true">
                {index + 1}
              </span>
              <p className="start-step-who">{step.who}</p>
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
              alone, so they read the same on a printed copy.
            </p>
          </div>
          <ul className="start-marks-list">
            {STATUS_ORDER.map((status) => (
              <li key={status}>
                <h3>{STATUS_LABELS[status]}</h3>
                <p>{STATUS_HINTS[status]}</p>
                <ul>
                  <SampleLineRow line={STATUS_EXAMPLES[status]} namesStatus={false} />
                </ul>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

export function StartStory({ onStart }: { onStart: () => void }) {
  return (
    <>
      <Why />
      <Steps />
      <StartQuestions />
      <footer className="start-foot">
        <div className="start-inner">
          <div className="start-close">
            <h2>Start with the address of your next job</h2>
            <button type="button" className="button button-big" onClick={onStart}>
              Type an address
            </button>
          </div>
          <p className="start-credits">
            Building data comes from the US Census Geocoder and TIGERweb, OpenStreetMap
            contributors, FEMA and ORNL USA Structures, USGS and USDA NAIP aerial photos, and
            Maryland Real Property Assessments.
          </p>
        </div>
      </footer>
    </>
  )
}
