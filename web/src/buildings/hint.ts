const MOVED_KEY = 'chalkline.viewer.moved'

export type Hint = { text: string; shown: boolean }

export function lookAroundHint(input: { placing: boolean; touch: boolean; keyboard: boolean; hasMoved: boolean; pinSelected: boolean }): Hint {
  const { placing, touch, keyboard, hasMoved, pinSelected } = input
  if (placing) {
    return { text: touch ? 'Tap a surface to drop the pin.' : 'Click a surface to drop the pin.', shown: true }
  }
  const shown = !hasMoved && !pinSelected
  if (keyboard) {
    return { text: 'Arrow keys turn the model. Plus and minus zoom.', shown }
  }
  return { text: touch ? 'Drag with one finger to turn. Pinch to zoom.' : 'Drag to turn the model. Scroll to zoom.', shown }
}

export function movedThisSession(): boolean {
  try {
    return window.sessionStorage.getItem(MOVED_KEY) !== null
  } catch {
    return false
  }
}

export function rememberMoved(): void {
  try {
    window.sessionStorage.setItem(MOVED_KEY, 'yes')
  } catch {
    return
  }
}
