import { useState } from 'react'
import { SAMPLE_BUILDINGS, SAMPLE_ROOM, SAMPLE_ROOM_PINS, scopePin } from './fixtures.ts'
import { PIN_COLORS } from './pins.ts'
import type { Pin, Placement, Space } from './schemas.ts'
import { SpaceViewer } from './SpaceViewer.tsx'
import './BuildingsPage.css'

type SpaceKind = Space['kind']

export function BuildingsPage() {
  const [sampleIndex, setSampleIndex] = useState(0)
  const [spaceKind, setSpaceKind] = useState<SpaceKind>('exterior')
  const [placing, setPlacing] = useState(false)
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null)
  const [hotPinId, setHotPinId] = useState<string | null>(null)
  const [addedPins, setAddedPins] = useState<Pin[]>([])
  const [lastPlacement, setLastPlacement] = useState<Placement | null>(null)
  const sample = SAMPLE_BUILDINGS[sampleIndex]
  const space: Space = spaceKind === 'exterior' ? { kind: 'exterior', building: sample.building } : { kind: 'room', room: SAMPLE_ROOM }
  const basePins = spaceKind === 'exterior' ? sample.pins : SAMPLE_ROOM_PINS
  const pins = [...basePins, ...addedPins]
  const selected = pins.find((pin) => pin.id === selectedPinId) ?? null

  function resetPins() {
    setAddedPins([])
    setSelectedPinId(null)
    setLastPlacement(null)
    setPlacing(false)
  }

  function place(placement: Placement) {
    const label = String(Math.max(0, ...pins.map((pin) => Number(pin.label))) + 1)
    const pin = scopePin({ id: `new_${label}`, label, status: 'included', ...placement, title: 'New scope line', price: null })
    setAddedPins((current) => [...current, pin])
    setLastPlacement(placement)
    setSelectedPinId(pin.id)
    setPlacing(false)
  }

  return (
    <div className="bp">
      <header className="bp-bar">
        <h1 className="bp-title">Viewer check</h1>
        <label className="bp-field">
          <span>Building</span>
          <select
            value={sampleIndex}
            onChange={(event) => {
              setSampleIndex(Number(event.target.value))
              resetPins()
            }}
          >
            {SAMPLE_BUILDINGS.map((entry, index) => (
              <option key={entry.building.id} value={index}>
                {entry.label}
              </option>
            ))}
          </select>
        </label>
        <div className="bp-toggle" role="group" aria-label="Space">
          {(['exterior', 'room'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              aria-pressed={spaceKind === kind}
              onClick={() => {
                setSpaceKind(kind)
                resetPins()
              }}
            >
              {kind === 'exterior' ? 'Outside' : SAMPLE_ROOM.name}
            </button>
          ))}
        </div>
        <button type="button" className="bp-place" aria-pressed={placing} onClick={() => setPlacing((current) => !current)}>
          {placing ? 'Cancel pin' : 'Place a pin'}
        </button>
      </header>
      <main className="bp-stage">
        <SpaceViewer
          space={space}
          pins={pins}
          selectedPinId={selectedPinId}
          onSelectPin={setSelectedPinId}
          hotPinId={hotPinId}
          onHoverPin={setHotPinId}
          placing={placing}
          onPlace={place}
        />
      </main>
      <aside className="bp-readout" aria-label="Viewer state">
        <p>
          <span>Selected</span>
          {selected ? (
            <strong style={{ color: PIN_COLORS[selected.status] }}>
              Line {selected.label}, {selected.status}
            </strong>
          ) : (
            <strong>None</strong>
          )}
        </p>
        <p>
          <span>Last placement</span>
          <code>{lastPlacement ? `${formatVector(lastPlacement.position)} n ${formatVector(lastPlacement.normal)}` : 'None yet'}</code>
        </p>
      </aside>
    </div>
  )
}

function formatVector(vector: readonly number[]): string {
  return `[${vector.map((value) => value.toFixed(2)).join(', ')}]`
}
