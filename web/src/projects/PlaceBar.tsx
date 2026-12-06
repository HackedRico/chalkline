import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { FloorPlan, type Building } from '../buildings/index.ts'
import { roomsByFloor, roomsOnFloor, whatIsInside, whereRoomIs } from './roomList.ts'
import { EXTERIOR, type ProjectRoom, type Role } from './schemas.ts'

type Props = {
  building: Building
  rooms: readonly ProjectRoom[]
  openRoom: ProjectRoom | null
  role: Role
  showPlan: boolean
  onOpenSpace: (spaceId: string) => void
  onAddRoom: () => void
  onRemoveRoom: () => void
  onArrange: () => void
  arrangement: ReactNode
}

export function PlaceBar({ building, rooms, openRoom, role, showPlan, onOpenSpace, onAddRoom, onRemoveRoom, onArrange, arrangement }: Props) {
  const [listOpen, setListOpen] = useState(false)
  const barRef = useRef<HTMLElement>(null)
  const currentRef = useRef<HTMLButtonElement>(null)
  const listId = useId()

  useEffect(() => {
    if (!listOpen) return
    function closeWhenPressedElsewhere(event: PointerEvent) {
      if (event.target instanceof Node && barRef.current?.contains(event.target) !== true) setListOpen(false)
    }
    document.addEventListener('pointerdown', closeWhenPressedElsewhere)
    return () => document.removeEventListener('pointerdown', closeWhenPressedElsewhere)
  }, [listOpen])

  function closeOnEscape(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== 'Escape' || !listOpen) return
    event.stopPropagation()
    setListOpen(false)
    currentRef.current?.focus()
  }

  function goTo(spaceId: string) {
    setListOpen(false)
    onOpenSpace(spaceId)
    currentRef.current?.focus()
  }

  function removeOpenRoom() {
    setListOpen(false)
    onRemoveRoom()
  }

  const where = openRoom === null ? whatIsInside(rooms.length, role) : whereRoomIs(building, openRoom)
  const current = (
    <>
      <span className="places-eyebrow">Looking at</span>
      <strong>{openRoom === null ? 'Outside' : openRoom.name}</strong>
      {where !== null && <span className="places-where">{where}</span>}
    </>
  )

  return (
    <nav ref={barRef} className="places" aria-label="Where you are in the building" onKeyDown={closeOnEscape}>
      <div className="places-bar">
        {rooms.length === 0 ? (
          <p className="places-current">{current}</p>
        ) : (
          <button ref={currentRef} type="button" className="places-current" aria-expanded={listOpen} aria-controls={listId} onClick={() => setListOpen(!listOpen)}>
            {current}
            <span className="places-change">{listOpen ? 'Close' : 'Change'}</span>
          </button>
        )}
        {role === 'contractor' && (
          <button type="button" className="button places-add" onClick={onAddRoom}>
            Add a room
          </button>
        )}
      </div>

      {listOpen && (
        <div id={listId} className="places-list" role="group" aria-label="Places in the building">
          <ul>
            <li>
              <PlaceChoice name="Outside" isOpen={openRoom === null} onGo={() => goTo(EXTERIOR)} />
            </li>
            {roomsByFloor(rooms).map((group) => (
              <li key={group.floor}>
                <p className="places-floor">{group.floor}</p>
                <ul>
                  {group.rooms.map((room) => (
                    <li key={room.id}>
                      <PlaceChoice name={room.name} isOpen={room.id === openRoom?.id} onGo={() => goTo(room.id)} />
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          {role === 'contractor' && openRoom !== null && (
            <button type="button" className="link places-remove" onClick={removeOpenRoom}>
              Remove this room
            </button>
          )}
        </div>
      )}

      {openRoom !== null && showPlan && !listOpen && arrangement}

      {openRoom !== null && showPlan && !listOpen && !arrangement && (
        <div className="places-card">
          {openRoom.level !== null && openRoom.center !== null && (
            <FloorPlan
              building={building}
              level={openRoom.level}
              rooms={roomsOnFloor(rooms, openRoom.level).filter((room) => room.id !== openRoom.id)}
              marked={{ ...openRoom, center: openRoom.center }}
            />
          )}
          <div className="places-note">
            <p>{roomNote(openRoom)}</p>
            {role === 'contractor' && (
              <button type="button" className="link" onClick={onArrange}>
                Arrange the room
              </button>
            )}
          </div>
        </div>
      )}
    </nav>
  )
}

function roomNote(room: ProjectRoom): string {
  if (room.layout !== null) {
    return 'The doors, windows and fixtures are where the contractor placed them.'
  }
  return room.level === null
    ? "A sketch from the room's size and kind. The real fixtures may sit elsewhere."
    : "A sketch from this house's outline and the room's size. Windows are on its outside walls. The real fixtures may sit elsewhere."
}

function PlaceChoice({ name, isOpen, onGo }: { name: string; isOpen: boolean; onGo: () => void }) {
  return (
    <button type="button" className={isOpen ? 'places-choice places-choice-on' : 'places-choice'} aria-current={isOpen ? 'true' : undefined} onClick={onGo}>
      {name}
      {isOpen && <span className="places-here">You are here</span>}
    </button>
  )
}
