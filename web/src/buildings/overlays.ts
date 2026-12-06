import type { ScreenBox } from './layout.ts'

export function boxWithin(frame: DOMRect, element: Element): ScreenBox | null {
  const rect = element.getBoundingClientRect()
  const box: ScreenBox = {
    left: Math.max(rect.left, frame.left) - frame.left,
    top: Math.max(rect.top, frame.top) - frame.top,
    right: Math.min(rect.right, frame.right) - frame.left,
    bottom: Math.min(rect.bottom, frame.bottom) - frame.top,
  }
  return box.right > box.left && box.bottom > box.top ? box : null
}

export function pageOverlayBoxes(viewer: Element): ScreenBox[] {
  const frame = viewer.getBoundingClientRect()
  return neighborsUpTheTree(viewer).flatMap((neighbor) => {
    const box = boxWithin(frame, neighbor)
    return box !== null && liesOnTop(neighbor, frame, box) ? [box] : []
  })
}

function neighborsUpTheTree(element: Element): Element[] {
  const parent = element.parentElement
  if (parent === null) {
    return []
  }
  return [...[...parent.children].filter((child) => child !== element), ...neighborsUpTheTree(parent)]
}

function liesOnTop(neighbor: Element, frame: DOMRect, box: ScreenBox): boolean {
  if (getComputedStyle(neighbor).position === 'fixed') {
    return false
  }
  const topmost = document.elementFromPoint(frame.left + (box.left + box.right) / 2, frame.top + (box.top + box.bottom) / 2)
  return topmost !== null && neighbor.contains(topmost)
}
