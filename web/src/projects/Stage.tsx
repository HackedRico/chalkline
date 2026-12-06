import { SpaceViewer, type Pin, type Placement, type Space } from '../buildings/index.ts'
import { displayAddress } from './address.ts'
import { STATUS_LABELS, STATUS_ORDER } from './lineStatus.ts'
import { EXTERIOR, type Project, type Role } from './schemas.ts'
import { StatusBadge } from './StatusBadge.tsx'

type Props = {
  project: Project
  role: Role
  space: Space
  spaceId: string
  pins: Pin[]
  selectedLineId: string | null
  hotLineId: string | null
  placing: { number: number; title: string } | null
  onSelectLine: (lineId: string | null) => void
  onHoverLine: (lineId: string | null) => void
  onPlace: (placement: Placement) => void
  onCancelPlacing: () => void
  onOpenSpace: (spaceId: string) => void
  onAddRoom: () => void
  onRemoveRoom: () => void
  onShowSources: () => void
}

function Wordmark({ role }: { role: Role }) {
  const mark = (
    <>
      <span className="wordmark-tape" aria-hidden="true" />
      Dry Fit
    </>
  )
  return role === 'contractor' ? (
    <a className="wordmark" href="/">
      {mark}
    </a>
  ) : (
    <span className="wordmark">{mark}</span>
  )
}

export function Stage(props: Props) {
  const { project, role, space, spaceId, pins, placing } = props
  const shownPinId = (lineId: string | null) =>
    lineId !== null && pins.some((pin) => pin.id === lineId) ? lineId : null

  return (
    <div className="stage">
      <div className="stage-model">
        <SpaceViewer
          space={space}
          pins={pins}
          selectedPinId={shownPinId(props.selectedLineId)}
          hotPinId={shownPinId(props.hotLineId)}
          onSelectPin={props.onSelectLine}
          onHoverPin={props.onHoverLine}
          placing={placing !== null}
          onPlace={props.onPlace}
        />
      </div>

      <header className="jobcard">
        <Wordmark role={role} />
        <div className="jobcard-text">
          <h1>{project.title}</h1>
          <p>{displayAddress(project.building.address)}</p>
        </div>
        <button type="button" className="link" onClick={props.onShowSources}>
          About this model
        </button>
      </header>

      <nav className="spaces" aria-label="Parts of the building">
        <button
          type="button"
          className={spaceId === EXTERIOR ? 'tab tab-on' : 'tab'}
          aria-pressed={spaceId === EXTERIOR}
          onClick={() => props.onOpenSpace(EXTERIOR)}
        >
          Outside
        </button>
        {project.rooms.map((room) => (
          <button
            key={room.id}
            type="button"
            className={spaceId === room.id ? 'tab tab-on' : 'tab'}
            aria-pressed={spaceId === room.id}
            onClick={() => props.onOpenSpace(room.id)}
          >
            {room.name}
          </button>
        ))}
        {role === 'contractor' && (
          <button type="button" className="tab tab-add" onClick={props.onAddRoom}>
            Add a room
          </button>
        )}
        {role === 'contractor' && space.kind === 'room' && (
          <button type="button" className="tab tab-add" onClick={props.onRemoveRoom}>
            Remove this room
          </button>
        )}
      </nav>

      {space.kind === 'room' && placing === null && (
        <p className="stage-note">A sketch from the room's size and kind. The real fixtures may sit elsewhere.</p>
      )}

      {placing !== null && (
        <div className="placing" role="status">
          <span>{`Pick the spot on the model for line ${placing.number}: ${placing.title}`}</span>
          <button type="button" className="button" onClick={props.onCancelPlacing}>
            Cancel
          </button>
        </div>
      )}

      <ul className="legend" aria-label="What the pin colors mean">
        {STATUS_ORDER.map((status) => (
          <li key={status}>
            <StatusBadge status={status} label="" />
            {STATUS_LABELS[status]}
          </li>
        ))}
      </ul>
    </div>
  )
}
