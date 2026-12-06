import { expect, test } from 'vitest'
import type { Point2 } from './geometry.ts'
import { calloutSpot, clearBox, coveredEdges, type ScreenBox, type Size } from './layout.ts'

const PHONE_BAND: Size = { width: 390, height: 388 }
const JOB_CARD: ScreenBox = { left: 8, top: 8, right: 382, bottom: 52 }
const SPACES_BAR: ScreenBox = { left: 78, top: 332, right: 382, bottom: 380 }
const RAIL: ScreenBox = { left: 8, top: 99, right: 76, bottom: 285 }
const LABEL: Size = { width: 240, height: 74 }

function boxOf([left, top]: Point2, size: Size): ScreenBox {
  return { left, top, right: left + size.width, bottom: top + size.height }
}

function overlaps(a: ScreenBox, b: ScreenBox): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
}

test('bars along the top and bottom and a rail on the left each cover their own edge', () => {
  expect(coveredEdges(PHONE_BAND, [JOB_CARD, SPACES_BAR, RAIL])).toEqual({ top: 52, right: 0, bottom: 56, left: 76 })
})

test('the deepest of two covers on one edge decides how much of it is covered', () => {
  const strip: ScreenBox = { left: 16, top: 794, right: 540, bottom: 884 }
  const legend: ScreenBox = { left: 608, top: 842, right: 1004, bottom: 884 }

  expect(coveredEdges({ width: 1020, height: 900 }, [legend, strip])).toEqual({ top: 0, right: 0, bottom: 106, left: 0 })
})

test('something over the middle of the model, such as a dialog, covers no edge', () => {
  const dialog: ScreenBox = { left: 40, top: 60, right: 350, bottom: 340 }

  expect(coveredEdges(PHONE_BAND, [dialog])).toEqual({ top: 0, right: 0, bottom: 0, left: 0 })
})

test('before the model area is measured nothing counts as covered', () => {
  expect(coveredEdges({ width: 0, height: 0 }, [JOB_CARD])).toEqual({ top: 0, right: 0, bottom: 0, left: 0 })
})

test('the clear box is the model area inside the covered edges', () => {
  expect(clearBox(PHONE_BAND, { top: 52, right: 0, bottom: 56, left: 76 })).toEqual({ left: 76, top: 52, right: 390, bottom: 332 })
})

test('a label sits to the right of its pin when there is room', () => {
  const wide: ScreenBox = { left: 0, top: 0, right: 1020, bottom: 900 }
  const [left, top] = calloutSpot({ pin: [300, 400], label: LABEL, within: wide, blocked: [] })

  expect(left).toBeGreaterThan(300)
  expect(top + LABEL.height / 2).toBeCloseTo(400)
})

test('a label for a pin by the right edge moves to the left of the pin', () => {
  const wide: ScreenBox = { left: 0, top: 0, right: 1020, bottom: 900 }
  const [left] = calloutSpot({ pin: [980, 400], label: LABEL, within: wide, blocked: [] })

  expect(left + LABEL.width).toBeLessThan(980)
})

test('on a phone a label for a pin by the right edge stays inside the clear part, off the bars, the rail and its own pin', () => {
  const covers = [JOB_CARD, SPACES_BAR, RAIL]
  const within = clearBox(PHONE_BAND, coveredEdges(PHONE_BAND, covers))

  for (const pin of [[360, 120], [372, 210], [340, 300], [200, 318], [90, 70]] satisfies Point2[]) {
    const label = boxOf(calloutSpot({ pin, label: LABEL, within, blocked: covers }), LABEL)
    const pinBadge: ScreenBox = { left: pin[0] - 22, top: pin[1] - 22, right: pin[0] + 22, bottom: pin[1] + 22 }

    expect(label.left).toBeGreaterThanOrEqual(within.left)
    expect(label.right).toBeLessThanOrEqual(within.right)
    expect(label.top).toBeGreaterThanOrEqual(within.top)
    expect(label.bottom).toBeLessThanOrEqual(within.bottom)
    expect([...covers, pinBadge].filter((cover) => overlaps(label, cover))).toEqual([])
  }
})

test('a label keeps off a cover that sits beside its pin', () => {
  const wide: ScreenBox = { left: 0, top: 0, right: 1020, bottom: 900 }
  const note: ScreenBox = { left: 330, top: 360, right: 700, bottom: 440 }
  const label = boxOf(calloutSpot({ pin: [300, 400], label: LABEL, within: wide, blocked: [note] }), LABEL)

  expect(overlaps(label, note)).toBe(false)
})

test('a pin that has moved out of view still gets its label inside the clear part', () => {
  const within: ScreenBox = { left: 76, top: 52, right: 390, bottom: 332 }
  const label = boxOf(calloutSpot({ pin: [520, -40], label: LABEL, within, blocked: [] }), LABEL)

  expect(label.right).toBeLessThanOrEqual(within.right)
  expect(label.top).toBeGreaterThanOrEqual(within.top)
})
