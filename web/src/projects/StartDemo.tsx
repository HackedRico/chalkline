import { Component, useEffect, useRef, useState, type ReactNode } from 'react'
import { SpaceViewer, type Space } from '../buildings/index.ts'
import { displayAddress } from './address.ts'
import { STATUS_LABELS, numberLines } from './lineStatus.ts'
import { formatCents } from './money.ts'
import { countOf } from './openQuestions.ts'
import { pinsInSpace } from './pins.ts'
import { SAMPLE_BUILDING, SAMPLE_JOB_LINES, SAMPLE_JOB_TITLE } from './sampleJob.ts'
import { EXTERIOR, type ScopeLine } from './schemas.ts'
import { StatusBadge } from './StatusBadge.tsx'
import './StartDemo.css'

const SPACE: Space = { kind: 'exterior', building: SAMPLE_BUILDING }
const NUMBERS = numberLines(SAMPLE_JOB_LINES)
const PINS = pinsInSpace({ lines: SAMPLE_JOB_LINES, building: SAMPLE_BUILDING }, EXTERIOR, NUMBERS)
const INCLUDED = SAMPLE_JOB_LINES.filter((line) => line.status === 'included')
const INCLUDED_TOTAL = formatCents(INCLUDED.reduce((sum, line) => sum + (line.price_cents ?? 0), 0))

function noteOf(line: ScopeLine): string {
  return line.price_cents === null ? STATUS_LABELS[line.status] : formatCents(line.price_cents)
}

class PhotoIfNoModel extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <img
        className="demo-photo"
        src="/sample-house.jpg"
        alt="The sample house as a 3D model with six numbered pins on its walls and roof"
      />
    )
  }
}

export function StartDemo() {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [hotId, setHotId] = useState<string | null>(null)
  const modelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const model = modelRef.current
    if (model === null) return
    const scrollThePage = (event: WheelEvent) => event.stopPropagation()
    model.addEventListener('wheel', scrollThePage, { capture: true, passive: true })
    return () => model.removeEventListener('wheel', scrollThePage, { capture: true })
  }, [])

  return (
    <figure className="demo">
      <div className="demo-frame">
        <div className="demo-model" ref={modelRef}>
          <PhotoIfNoModel>
            <SpaceViewer
              space={SPACE}
              pins={PINS}
              selectedPinId={selectedId}
              onSelectPin={setSelectedId}
              hotPinId={hotId}
              onHoverPin={setHotId}
              placing={false}
              onPlace={() => {}}
            />
          </PhotoIfNoModel>
        </div>
        <div className="demo-scope">
          <div className="demo-job">
            <h2>{SAMPLE_JOB_TITLE}</h2>
            <p>{displayAddress(SAMPLE_BUILDING.address)}</p>
          </div>
          <ol className="demo-lines" aria-label="Lines of the sample job">
            {SAMPLE_JOB_LINES.map((line) => {
              const selected = line.id === selectedId
              return (
                <li key={line.id}>
                  <button
                    type="button"
                    className="demo-line line-row"
                    aria-pressed={selected}
                    data-hot={line.id === hotId || undefined}
                    onClick={() => setSelectedId(selected ? null : line.id)}
                    onMouseEnter={() => setHotId(line.id)}
                    onMouseLeave={() => setHotId(null)}
                  >
                    <StatusBadge status={line.status} label={String(NUMBERS.get(line.id))} />
                    <span className="line-row-title">{line.title}</span>
                    <span className="line-row-note">{noteOf(line)}</span>
                  </button>
                  {selected && <p className="demo-reason">{line.reason}</p>}
                </li>
              )
            })}
          </ol>
          <p className="demo-total">
            <span>{`Price for the ${countOf(INCLUDED.length, 'line', 'lines')} in the price`}</span>
            <strong>{INCLUDED_TOTAL}</strong>
          </p>
        </div>
      </div>
      <figcaption>
        A sample job on a real house in College Park. Drag the house to turn it, and click a line or a pin to see where the work goes.
      </figcaption>
    </figure>
  )
}
