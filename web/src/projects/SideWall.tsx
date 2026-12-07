import type { LineStatus } from './schemas.ts'
import './SideWall.css'

export type WallReading = 'customer' | 'contractor' | 'pinned'

type WallPin = { number: number; status: LineStatus; x: number; y: number }

const PEAK = { x: 160, y: 16 }
const EAVE_Y = 68
const GROUND_Y = 188
const WALL_LEFT = 24
const WALL_RIGHT = 296
const BOARD_HEIGHT = 12
const FIRST_BOARD_Y = 32
const WALL_OUTLINE = `M${WALL_LEFT} ${GROUND_Y}V${EAVE_Y}L${PEAK.x} ${PEAK.y}L${WALL_RIGHT} ${EAVE_Y}V${GROUND_Y}Z`
const WINDOW = { x: 112, y: 84, width: 48, height: 50 }
const PATCH = { x: 100, y: 143, width: 72, height: 33 }
const PIN_RADIUS = 11
const PINS: readonly WallPin[] = [
  { number: 2, status: 'included', x: 122, y: 160 },
  { number: 3, status: 'included', x: 150, y: 160 },
  { number: 5, status: 'excluded', x: 236, y: 118 },
]

function boardEnds(y: number): [number, number] {
  if (y >= EAVE_Y) return [WALL_LEFT, WALL_RIGHT]
  const halfWidth = ((y - PEAK.y) / (EAVE_Y - PEAK.y)) * (PEAK.x - WALL_LEFT)
  return [PEAK.x - halfWidth, PEAK.x + halfWidth]
}

function boardLines(): number[] {
  const count = Math.floor((GROUND_Y - 1 - FIRST_BOARD_Y) / BOARD_HEIGHT) + 1
  return Array.from({ length: count }, (_, index) => FIRST_BOARD_Y + index * BOARD_HEIGHT)
}

export function SideWall({ reading }: { reading: WallReading }) {
  const windowMidX = WINDOW.x + WINDOW.width / 2
  const windowMidY = WINDOW.y + WINDOW.height / 2
  return (
    <svg className={`wall wall-${reading}`} viewBox="0 0 320 204" aria-hidden="true">
      <path className="wall-face" d={WALL_OUTLINE} />
      <rect className="wall-patch" {...PATCH} />
      {boardLines().map((y) => {
        const [left, right] = boardEnds(y)
        return <line key={y} className="wall-board" x1={left} y1={y} x2={right} y2={y} />
      })}
      <rect className="wall-patch-edge" {...PATCH} />
      <rect className="wall-window" {...WINDOW} />
      <path
        className="wall-muntin"
        d={`M${windowMidX} ${WINDOW.y}v${WINDOW.height}M${WINDOW.x} ${windowMidY}h${WINDOW.width}`}
      />
      <polyline className="wall-roof" points="12,72.6 160,16 308,72.6" />
      <line className="wall-ground" x1="4" y1={GROUND_Y} x2="316" y2={GROUND_Y} />
      {reading === 'pinned' &&
        PINS.map((pin) => (
          <g key={pin.number} className={`wall-pin wall-pin-${pin.status}`}>
            <circle cx={pin.x} cy={pin.y} r={PIN_RADIUS} />
            <text x={pin.x} y={pin.y}>
              {pin.number}
            </text>
          </g>
        ))}
    </svg>
  )
}
