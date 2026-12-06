import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import {
  boxOf,
  fractionOf,
  isOnPhoto,
  panned,
  spotAt,
  startingView,
  zoomed,
  type Fraction,
  type PickerView,
} from './picker.ts'
import type { LonLat, Near } from './schemas.ts'
import './SpotPicker.css'

type Props = { near: Near; picked: LonLat | null; onPick: (spot: LonLat) => void }
type Drag = { startX: number; startY: number; moved: Fraction }

const USGS_IMAGERY_URL = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export'
const PHOTO_SIZE_PX = '1024,1024'
const CLICK_SLOP_PX = 5
const KEY_STEP = 1 / 8
const NO_MOVE: Fraction = { x: 0, y: 0 }
const KEY_MOVES: Record<string, Fraction> = {
  ArrowLeft: { x: KEY_STEP, y: 0 },
  ArrowRight: { x: -KEY_STEP, y: 0 },
  ArrowUp: { x: 0, y: KEY_STEP },
  ArrowDown: { x: 0, y: -KEY_STEP },
}

function aerialUrl(view: PickerView): string {
  const { west, south, east, north } = boxOf(view)
  const query = new URLSearchParams({
    bbox: [west, south, east, north].join(','),
    bboxSR: '4326',
    imageSR: '4326',
    size: PHOTO_SIZE_PX,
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
  const closer = zoomed(view, 1)
  const wider = zoomed(view, -1)

  function moveTo(next: PickerView, moved: Fraction = NO_MOVE) {
    setLastMove(moved)
    setView(next)
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrag({ startX: event.clientX, startY: event.clientY, moved: NO_MOVE })
  }

  function continueDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag === null) return
    const { width, height } = event.currentTarget.getBoundingClientRect()
    const moved = { x: (event.clientX - drag.startX) / width, y: (event.clientY - drag.startY) / height }
    setDrag({ ...drag, moved })
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag === null) return
    const frame = event.currentTarget.getBoundingClientRect()
    const travelPx = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY)
    setDrag(null)
    if (travelPx < CLICK_SLOP_PX) {
      onPick(spotAt(view, { x: (event.clientX - frame.left) / frame.width, y: (event.clientY - frame.top) / frame.height }))
      return
    }
    moveTo(panned(view, drag.moved), drag.moved)
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    const move = KEY_MOVES[event.key]
    if (move !== undefined) {
      event.preventDefault()
      moveTo(panned(view, move), move)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onPick(view.center)
    } else if ((event.key === '+' || event.key === '=') && closer !== null) {
      moveTo(closer)
    } else if (event.key === '-' && wider !== null) {
      moveTo(wider)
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
        {settled === null && <p className="spot-picker-note">Loading the photo</p>}
        {settled?.loaded === false && (
          <p className="spot-picker-note">The aerial photo did not load. Move the photo or try again in a minute.</p>
        )}
      </div>
      <div className="spot-picker-bar">
        <span>{photoSize(view.sideM)} across. Photo: USGS The National Map</span>
        <div className="spot-picker-zoom">
          <button type="button" className="button" disabled={closer === null} onClick={() => closer && moveTo(closer)}>
            Closer
          </button>
          <button type="button" className="button" disabled={wider === null} onClick={() => wider && moveTo(wider)}>
            Wider
          </button>
        </div>
      </div>
      <p className="spot-picker-status" role="status">
        {picked === null ? 'No building picked yet.' : 'Building picked. The model is built from the marked spot.'}
      </p>
    </div>
  )
}
