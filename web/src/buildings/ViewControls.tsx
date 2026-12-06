import { useEffect, useRef, type ReactNode, type Ref } from 'react'
import type { Outlook, TurnDirection, Zoom } from './camera.ts'
import { FromAboveIcon, StartViewIcon, TurnLeftIcon, TurnRightIcon, ZoomInIcon, ZoomOutIcon } from './ViewIcons.tsx'

export type ViewState = { outlook: Outlook; fromAbove: boolean; atStart: boolean }

type Setting = { kind: 'exterior'; frontFacesStreet: boolean; aerialPhoto: boolean } | { kind: 'room' }

type Props = {
  ref?: Ref<HTMLDivElement>
  setting: Setting
  view: ViewState
  onTurn: (turn: TurnDirection) => void
  onZoom: (zoom: Zoom) => void
  onShowAbove: () => void
  onShowStart: () => void
}

const HOLD_DELAY_MS = 420
const HOLD_EVERY_MS = 170

const SIDES_OF_A_HOUSE: Record<Outlook, string> = {
  front: 'the front',
  front_right_corner: 'the front right corner',
  right: 'the right side',
  back_right_corner: 'the back right corner',
  back: 'the back',
  back_left_corner: 'the back left corner',
  left: 'the left side',
  front_left_corner: 'the front left corner',
}

export function ViewControls({ ref, setting, view, onTurn, onZoom, onShowAbove, onShowStart }: Props) {
  const showsAerialPhoto = setting.kind === 'exterior' && setting.aerialPhoto
  return (
    <div ref={ref} className="sv-look" role="group" aria-label="Look around">
      <p className="sv-look-head">
        <span aria-hidden="true">Look around</span>
        <span className="sv-look-now" aria-live="polite">
          {whatIsInView(setting, view)}
        </span>
      </p>
      <div className="sv-look-keys">
        <LookButton label="Turn left" explains="Turn the model a step to the left" icon={<TurnLeftIcon />} repeatsWhileHeld onPress={() => onTurn('left')} />
        <LookButton label="Turn right" explains="Turn the model a step to the right" icon={<TurnRightIcon />} repeatsWhileHeld onPress={() => onTurn('right')} />
        <LookButton label="Zoom out" explains="Move further away" icon={<ZoomOutIcon />} repeatsWhileHeld pinchDoesIt onPress={() => onZoom('out')} />
        <LookButton label="Zoom in" explains="Move closer" icon={<ZoomInIcon />} repeatsWhileHeld pinchDoesIt onPress={() => onZoom('in')} />
        <LookButton
          label={showsAerialPhoto ? 'Aerial photo' : 'From above'}
          explains={showsAerialPhoto ? 'Look straight down at the house on an aerial photo of the lot' : 'Look straight down from above'}
          icon={<FromAboveIcon />}
          isCurrentView={view.fromAbove}
          onPress={onShowAbove}
        />
        <LookButton label="Start view" explains="Go back to the view the model opened on" icon={<StartViewIcon />} isCurrentView={view.atStart} onPress={onShowStart} />
      </div>
    </div>
  )
}

function whatIsInView(setting: Setting, view: ViewState): string {
  if (view.fromAbove) {
    return 'Looking down from above'
  }
  if (setting.kind === 'room') {
    return ''
  }
  if (view.outlook === 'front' && setting.frontFacesStreet) {
    return 'Looking at the front, from the street'
  }
  return `Looking at ${SIDES_OF_A_HOUSE[view.outlook]}`
}

function LookButton(props: { label: string; explains: string; icon: ReactNode; isCurrentView?: boolean; repeatsWhileHeld?: boolean; pinchDoesIt?: boolean; onPress: () => void }) {
  const { label, explains, icon, isCurrentView = false, repeatsWhileHeld = false, pinchDoesIt = false, onPress } = props
  const holdTimerRef = useRef<number | null>(null)
  const release = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
    }
  }
  const pressAgainAfter = (wait: number) => {
    holdTimerRef.current = window.setTimeout(() => {
      onPress()
      pressAgainAfter(HOLD_EVERY_MS)
    }, wait)
  }
  useEffect(() => release, [])
  return (
    <button
      type="button"
      className={pinchDoesIt ? 'sv-look-button sv-look-button--pinch' : 'sv-look-button'}
      title={explains}
      aria-current={isCurrentView ? 'true' : undefined}
      onPointerDown={(event) => {
        if (event.button !== 0) {
          return
        }
        release()
        onPress()
        if (repeatsWhileHeld) {
          pressAgainAfter(HOLD_DELAY_MS)
        }
      }}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      onBlur={release}
      onContextMenu={(event) => event.preventDefault()}
      onClick={(event) => {
        const cameFromKeyboard = event.detail === 0
        if (cameFromKeyboard) {
          onPress()
        }
      }}
    >
      {icon}
      <span>{label}</span>
    </button>
  )
}
