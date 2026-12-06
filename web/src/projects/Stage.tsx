import { useMemo, useState } from 'react'
import { roomInHouse, RoomPlanEditor, SpaceViewer, type Pin, type Placement, type RoomLayout, type Space } from '../buildings/index.ts'
import { displayAddress } from './address.ts'
import { SpaceBar } from './SpaceBar.tsx'
import { STATUS_LABELS, STATUS_ORDER } from './lineStatus.ts'
import type { Project, ProjectRoom, Role } from './schemas.ts'
import { StatusBadge } from './StatusBadge.tsx'

type Props = {
  project: Project
  role: Role
  openRoom: ProjectRoom | null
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
  onSaveLayout: (roomId: string, layout: RoomLayout) => Promise<boolean>
  onUseTypicalLayout: (roomId: string) => Promise<boolean>
  onShowSources: () => void
}

function Wordmark({ role }: { role: Role }) {
  const mark = (
    <>
      <span className="wordmark-tape" aria-hidden="true" />
      Chalkline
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
  const { project, role, openRoom, pins, placing } = props
  const { building } = project
  const space = useMemo<Space>(
    () => (openRoom === null ? { kind: 'exterior', building } : { kind: 'room', room: roomInHouse(building, openRoom) }),
    [building, openRoom],
  )
  const [arrangingRoomId, setArrangingRoomId] = useState<string | null>(null)
  const arranging = role === 'contractor' && openRoom !== null && space.kind === 'room' && arrangingRoomId === openRoom.id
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

      <SpaceBar
        building={building}
        rooms={project.rooms}
        openRoom={openRoom}
        role={role}
        showPlan={placing === null}
        onOpenSpace={props.onOpenSpace}
        onAddRoom={props.onAddRoom}
        onRemoveRoom={props.onRemoveRoom}
        onArrange={() => setArrangingRoomId(openRoom?.id ?? null)}
        arrangement={
          arranging && (
            <RoomPlanEditor
              room={space.room}
              onSave={(layout) => props.onSaveLayout(openRoom.id, layout)}
              onUseTypical={() => props.onUseTypicalLayout(openRoom.id)}
              onDone={() => setArrangingRoomId(null)}
            />
          )
        }
      />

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
