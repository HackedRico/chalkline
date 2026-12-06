import { useEffect, useState } from 'react'
import type { Placement } from '../buildings/index.ts'
import { AddRoomDialog } from './AddRoomDialog.tsx'
import { AgreeDialog } from './AgreeDialog.tsx'
import {
  addLine,
  addPhoto,
  addRoom,
  agreeToScope,
  askQuestion,
  clearRoomLayout,
  deleteLine,
  deletePhoto,
  deleteRoom,
  setRoomLayout,
  updateLine,
  type NewRoom,
} from './api.ts'
import { changesToSave, type LineDraft } from './lineDraft.ts'
import type { ProjectAccess } from './links.ts'
import { numberLines } from './lineStatus.ts'
import { PhotoDialog } from './PhotoDialog.tsx'
import { NO_UPLOAD, whyUploadFailed } from './photoUpload.ts'
import { pinsInSpace } from './pins.ts'
import { isPinned } from './places.ts'
import { PrintSheet } from './PrintSheet.tsx'
import { RemoveRoomDialog } from './RemoveRoomDialog.tsx'
import { EXTERIOR, type Project, type Role, type ScopeLine } from './schemas.ts'
import { ScopePanel } from './ScopePanel.tsx'
import { shrinkToJpeg } from './shrinkPhoto.ts'
import { SourcesDialog } from './SourcesDialog.tsx'
import { Stage } from './Stage.tsx'
import type { ApplyChange } from './useProject.ts'
import { isUnfinished, useRowStates, type RowState } from './useRowStates.ts'
import { tourStops } from './tourStops.ts'
import { useTour } from './useTour.ts'
import './workspace.css'
import './places.css'
import './roomDialog.css'
import './print.css'

type Props = { project: Project; editKey: string | null; apply: ApplyChange }

type OpenDialog =
  | { kind: 'none' }
  | { kind: 'room' }
  | { kind: 'remove-room' }
  | { kind: 'sources' }
  | { kind: 'agree'; scope: Project }
  | { kind: 'photo'; lineId: string; photoId: string }

const NO_DIALOG: OpenDialog = { kind: 'none' }

function newestLine(project: Project): ScopeLine | undefined {
  return project.lines.reduce<ScopeLine | undefined>(
    (newest, line) => (newest === undefined || line.position > newest.position ? line : newest),
    undefined,
  )
}

export function Workspace({ project, editKey, apply }: Props) {
  const access: ProjectAccess = { projectId: project.id, editKey }
  const role: Role = project.can_edit ? 'contractor' : 'customer'
  const [openSpaceId, setOpenSpaceId] = useState(EXTERIOR)
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null)
  const [hotLineId, setHotLineId] = useState<string | null>(null)
  const [placingLineId, setPlacingLineId] = useState<string | null>(null)
  const [openDialog, setOpenDialog] = useState<OpenDialog>(NO_DIALOG)
  const { rowOf, changeRow } = useRowStates()

  const openRoom = project.rooms.find((room) => room.id === openSpaceId)
  const spaceId = openRoom === undefined ? EXTERIOR : openRoom.id
  const numbers = numberLines(project.lines)
  const lineById = (lineId: string | null) =>
    project.lines.find((line) => line.id === lineId) ?? null
  const placingLine = lineById(placingLineId)
  const photoLine = openDialog.kind === 'photo' ? lineById(openDialog.lineId) : null

  function showLine(lineId: string | null) {
    setSelectedLineId(lineId)
    const line = lineById(lineId)
    if (line !== null && isPinned(line)) setOpenSpaceId(line.space)
  }

  const tour = useTour(tourStops(project), (lineId) => {
    showLine(lineId)
    if (lineId === null) setOpenSpaceId(EXTERIOR)
  })

  useEffect(() => {
    if (placingLineId === null) return
    function cancelOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setPlacingLineId(null)
    }
    window.addEventListener('keydown', cancelOnEscape)
    return () => window.removeEventListener('keydown', cancelOnEscape)
  }, [placingLineId])

  function spaceNameOf(spaceIdOfLine: string): string {
    return project.rooms.find((room) => room.id === spaceIdOfLine)?.name ?? 'Outside'
  }

  async function changed(change: Promise<Project>): Promise<boolean> {
    return (await apply(change)).status === 'saved'
  }

  function showDialog(dialog: OpenDialog) {
    tour.stop()
    setOpenDialog(dialog)
  }

  function closeDialog() {
    setOpenDialog(NO_DIALOG)
  }

  function selectLine(lineId: string | null) {
    tour.stop()
    showLine(lineId)
  }

  function selectOnModel(lineId: string | null) {
    const wouldCloseUnfinishedRow =
      lineId === null && selectedLineId !== null && isUnfinished(rowOf(selectedLineId))
    if (!wouldCloseUnfinishedRow) selectLine(lineId)
  }

  function changeRowByHand(lineId: string, changes: Partial<RowState>) {
    tour.stop()
    changeRow(lineId, changes)
  }

  function openSpace(nextSpaceId: string) {
    tour.stop()
    setOpenSpaceId(nextSpaceId)
  }

  function startPlacing(lineId: string) {
    tour.stop()
    setSelectedLineId(lineId)
    setPlacingLineId(lineId)
  }

  async function placePin(placement: Placement) {
    if (placingLine === null) return
    setPlacingLineId(null)
    await apply(updateLine(access, placingLine.id, { anchor: placement, space: spaceId }))
  }

  async function addNewLine(draft: LineDraft): Promise<boolean> {
    const applied = await apply(addLine(access, { ...draft, space: spaceId, anchor: null }))
    if (applied.status !== 'saved') return false
    const created = newestLine(applied.project)
    if (created === undefined) return true
    if (isPinned(created)) selectLine(created.id)
    else startPlacing(created.id)
    return true
  }

  async function addNewRoom(room: NewRoom): Promise<boolean> {
    const applied = await apply(addRoom(access, room))
    const created = applied.status === 'saved' ? applied.project.rooms.at(-1) : undefined
    if (created === undefined) return false
    closeDialog()
    setOpenSpaceId(created.id)
    return true
  }

  async function removeOpenRoom(): Promise<boolean> {
    if (openRoom === undefined) return false
    const removed = await changed(deleteRoom(access, openRoom.id))
    if (removed) {
      closeDialog()
      setOpenSpaceId(EXTERIOR)
    }
    return removed
  }

  async function addPhotoTo(lineId: string, photo: File) {
    changeRowByHand(lineId, { upload: { kind: 'shrinking' } })
    try {
      const jpeg = await shrinkToJpeg(photo)
      changeRow(lineId, { upload: { kind: 'sending' } })
      const withPhoto = await addPhoto(access, lineId, jpeg)
      await apply(Promise.resolve(withPhoto))
      changeRow(lineId, { upload: NO_UPLOAD })
    } catch (error) {
      changeRow(lineId, { upload: { kind: 'failed', reason: whyUploadFailed(error) } })
    }
  }

  async function removePhoto(lineId: string, photoId: string): Promise<boolean> {
    const removed = await changed(deletePhoto(access, lineId, photoId))
    if (removed) closeDialog()
    return removed
  }

  async function agreeTo(scope: Project): Promise<boolean> {
    const applied = await apply(agreeToScope(access, scope.revision))
    if (applied.status !== 'not-saved') closeDialog()
    return applied.status === 'saved'
  }

  return (
    <div className="workspace">
      <Stage
        project={project}
        role={role}
        openRoom={openRoom ?? null}
        pins={pinsInSpace(project, spaceId, numbers)}
        selectedLineId={selectedLineId}
        hotLineId={hotLineId}
        placing={
          placingLine === null
            ? null
            : { number: numbers.get(placingLine.id) ?? placingLine.position, title: placingLine.title }
        }
        onSelectLine={selectOnModel}
        onHoverLine={setHotLineId}
        onPlace={placePin}
        onCancelPlacing={() => setPlacingLineId(null)}
        onOpenSpace={openSpace}
        onAddRoom={() => showDialog({ kind: 'room' })}
        onRemoveRoom={() => showDialog({ kind: 'remove-room' })}
        onSaveLayout={(roomId, layout) => changed(setRoomLayout(access, roomId, layout))}
        onUseTypicalLayout={(roomId) => changed(clearRoomLayout(access, roomId))}
        onShowSources={() => showDialog({ kind: 'sources' })}
      />
      <ScopePanel
        project={project}
        role={role}
        numbers={numbers}
        outsideOpen={spaceId === EXTERIOR}
        selectedLineId={selectedLineId}
        hotLineId={hotLineId}
        touring={tour.touring}
        spaceNameOf={spaceNameOf}
        rowOf={rowOf}
        onRowChange={changeRowByHand}
        onSelectLine={selectLine}
        onHoverLine={setHotLineId}
        onStartAdding={tour.stop}
        onAddLine={addNewLine}
        onChangeLine={(lineId, draft) => changed(updateLine(access, lineId, changesToSave(draft)))}
        onRemoveLine={(lineId) => void apply(deleteLine(access, lineId))}
        onPinLine={startPlacing}
        onAsk={(lineId, text) => changed(askQuestion(access, lineId, text))}
        onAddPhoto={(lineId, photo) => void addPhotoTo(lineId, photo)}
        onOpenPhoto={(lineId, photoId) => showDialog({ kind: 'photo', lineId, photoId })}
        onStartAgreeing={() => showDialog({ kind: 'agree', scope: project })}
        onToggleTour={tour.touring ? tour.stop : tour.start}
      />
      <PrintSheet project={project} numbers={numbers} spaceNameOf={spaceNameOf} />
      {openDialog.kind === 'room' && (
        <AddRoomDialog building={project.building} rooms={project.rooms} onAdd={addNewRoom} onClose={closeDialog} />
      )}
      {openDialog.kind === 'remove-room' && openRoom !== undefined && (
        <RemoveRoomDialog
          roomName={openRoom.name}
          lineCount={project.lines.filter((line) => line.space === openRoom.id).length}
          onRemove={removeOpenRoom}
          onClose={closeDialog}
        />
      )}
      {openDialog.kind === 'sources' && (
        <SourcesDialog building={project.building} onClose={closeDialog} />
      )}
      {openDialog.kind === 'photo' && photoLine !== null && (
        <PhotoDialog
          line={photoLine}
          number={numbers.get(photoLine.id) ?? photoLine.position}
          photoId={openDialog.photoId}
          canEdit={project.can_edit}
          onShow={(photoId) => setOpenDialog({ ...openDialog, photoId })}
          onRemove={(photoId) => removePhoto(photoLine.id, photoId)}
          onClose={closeDialog}
        />
      )}
      {openDialog.kind === 'agree' && (
        <AgreeDialog
          project={openDialog.scope}
          onAgree={() => agreeTo(openDialog.scope)}
          onClose={closeDialog}
        />
      )}
    </div>
  )
}
