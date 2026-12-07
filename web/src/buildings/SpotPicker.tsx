import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import {
  fractionOf,
  isOnPhoto,
  panned,
  photoOf,
  spotAt,
  startingView,
  zoomed,
  type Fraction,
  type PickerView,
} from './picker.ts'
import { arrowOf, isClick, shareUnder, type Pointer } from './input.ts'
import type { LonLat, Near } from './schemas.ts'
import './SpotPicker.css'

type Props = { near: Near; picked: LonLat | null; onPick: (spot: LonLat) => void }
type Drag = { start: Pointer; moved: Fraction }

const USGS_IMAGERY_URL = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export'
const KEY_STEP = 1 / 8
const NO_MOVE: Fraction = { x: 0, y: 0 }

function aerialUrl(view: PickerView): string {
  const { box, widthPx, heightPx } = photoOf(view)
  const query = new URLSearchParams({
    bbox: [box.west, box.south, box.east, box.north].join(','),
    bboxSR: '4326',
    imageSR: '4326',
    size: `${widthPx},${heightPx}`,
    format: 'jpg',
    f: 'image',
  })
  return `${USGS_IMAGERY_URL}?${query}`
}

function percent(fraction: number): string {
  return `${fraction * 100}%`
}

function photoSize(sideM: number): string {
  return sideM >= 1000 ? `${sideM / 1000} km` : `${sideM} m`
}

export function SpotPicker({ near, picked, onPick }: Props) {
  const [view, setView] = useState(() => startingView(near))
  const [drag, setDrag] = useState<Drag | null>(null)
  const [lastMove, setLastMove] = useState(NO_MOVE)
  const [settledUrl, setSettledUrl] = useState<{ url: string; loaded: boolean } | null>(null)
  const url = aerialUrl(view)
  const settled = settledUrl?.url === url ? settledUrl : null
  const offset = drag?.moved ?? (settled === null ? lastMove : NO_MOVE)
  const pin = picked === null || drag !== null ? null : fractionOf(view, picked)
  const zoomedIn = zoomed(view, 1)
  const zoomedOut = zoomed(view, -1)

  function pick(spot: LonLat) {
    if (settled !== null) onPick(spot)
  }

  function moveTo(next: PickerView, moved: Fraction = NO_MOVE) {
    setLastMove(moved)
    setView(next)
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrag({ start: { clientX: event.clientX, clientY: event.clientY }, moved: NO_MOVE })
  }

  function continueDrag(event: PointerEvent<HTMLDivElement>) {
    const from = drag === null ? null : shareUnder(event.currentTarget, drag.start)
    const to = shareUnder(event.currentTarget, event)
    if (drag === null || from === null || to === null) return
    setDrag({ ...drag, moved: { x: to[0] - from[0], y: to[1] - from[1] } })
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag === null) return
    const at = shareUnder(event.currentTarget, event)
    setDrag(null)
    if (isClick(drag.start, event)) {
      if (at !== null) pick(spotAt(view, { x: at[0], y: at[1] }))
      return
    }
    moveTo(panned(view, drag.moved), drag.moved)
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    const arrow = arrowOf(event.key)
    if (arrow !== null) {
      const move = { x: -arrow[0] * KEY_STEP, y: -arrow[1] * KEY_STEP }
      event.preventDefault()
      moveTo(panned(view, move), move)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      pick(view.center)
    } else if ((event.key === '+' || event.key === '=') && zoomedIn !== null) {
      moveTo(zoomedIn)
    } else if (event.key === '-' && zoomedOut !== null) {
      moveTo(zoomedOut)
    }
  }

  return (
    <div className="spot-picker">
      <div
        className="spot-picker-frame"
        role="application"
        aria-label="Aerial photo. Drag it or use the arrow keys to move. Click the building, or press Enter to pick the spot under the cross."
        tabIndex={0}
        onPointerDown={startDrag}
        onPointerMove={continueDrag}
        onPointerUp={endDrag}
        onPointerCancel={() => setDrag(null)}
        onKeyDown={handleKey}
      >
        <img
          src={url}
          alt=""
          draggable={false}
          hidden={settled?.loaded === false}
          style={{ translate: `${percent(offset.x)} ${percent(offset.y)}` }}
          onLoad={() => setSettledUrl({ url, loaded: true })}
          onError={() => setSettledUrl({ url, loaded: false })}
        />
        <span className="spot-picker-cross" aria-hidden="true" />
        {pin !== null && isOnPhoto(pin) && (
          <span className="spot-picker-pin" style={{ left: percent(pin.x), top: percent(pin.y) }} aria-hidden="true" />
        )}
        {settled === null && <p className="spot-picker-note">Loading the photo.</p>}
        {settled?.loaded === false && (
          <p className="spot-picker-note">The aerial photo did not load. Move the photo or try again in a minute.</p>
        )}
      </div>
      <div className="spot-picker-bar">
        <span>{photoSize(view.sideM)} across. Photo: USGS The National Map</span>
        <div className="spot-picker-zoom">
          <button type="button" className="button" disabled={zoomedIn === null} onClick={() => zoomedIn && moveTo(zoomedIn)}>
            Zoom in
          </button>
          <button type="button" className="button" disabled={zoomedOut === null} onClick={() => zoomedOut && moveTo(zoomedOut)}>
            Zoom out
          </button>
        </div>
      </div>
      <p className="spot-picker-status" role="status">
        {picked === null ? 'No building picked yet.' : 'Building picked. The model is built from the marked spot.'}
      </p>
    </div>
  )
}
