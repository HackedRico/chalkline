import type { Building } from '../buildings/index.ts'
import { formatFeet } from '../shared/units.ts'
import { displayAddress } from './address.ts'
import { Dialog } from './Dialog.tsx'

type Props = { building: Building; onClose: () => void }

export function SourcesDialog({ building, onClose }: Props) {
  return (
    <Dialog title="About this model" onClose={onClose}>
      <p className="dialog-note">
        The model is built from public records for {displayAddress(building.address)}. It shows where things are so
        that both sides mean the same spot. It is not a survey, and sizes are approximate.
      </p>
      <dl className="facts">
        <div>
          <dt>Floors</dt>
          <dd>{building.levels}</dd>
        </div>
        <div>
          <dt>Height</dt>
          <dd>{formatFeet(building.height_m)}</dd>
        </div>
        <div>
          <dt>Year built</dt>
          <dd>{building.year_built ?? 'Not on record'}</dd>
        </div>
        <div>
          <dt>Living area</dt>
          <dd>
            {building.living_area_sqft === null
              ? 'Not on record'
              : `${building.living_area_sqft.toLocaleString('en-US')} sq ft`}
          </dd>
        </div>
      </dl>
      <details className="sources-fold">
        <summary className="tap-target">The public records behind it</summary>
        <ul className="sources">
          {building.sources.map((source) => (
            <li key={`${source.name}:${source.used_for}`}>
              <strong>
                {source.url === null ? (
                  source.name
                ) : (
                  <a href={source.url} target="_blank" rel="noreferrer">
                    {source.name}
                  </a>
                )}
              </strong>
              <span>Used for: {source.used_for}</span>
              {source.license !== null && <span>License: {source.license}</span>}
            </li>
          ))}
        </ul>
      </details>
    </Dialog>
  )
}
