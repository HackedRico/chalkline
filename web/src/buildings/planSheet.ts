import type { CSSProperties } from 'react'
import { feetToMeters } from '../shared/units.ts'
import type { Point2 } from './geometry.ts'
import { shareUnder, type Pointer } from './input.ts'

export type PlanBox = { x: number; y: number; width: number; height: number }

const ARROW_STEP_M = feetToMeters(1)
const STEPS_WITH_SHIFT = 5
const TALLEST_PLAN_PX = 340

export function arrowStepM(withShift: boolean): number {
  return withShift ? ARROW_STEP_M * STEPS_WITH_SHIFT : ARROW_STEP_M
}

export function viewBoxOf(box: PlanBox): string {
  return `${box.x} ${box.y} ${box.width} ${box.height}`
}

export function sheetShape(viewBox: PlanBox): CSSProperties {
  return { aspectRatio: `${viewBox.width} / ${viewBox.height}`, maxWidth: `${(TALLEST_PLAN_PX * viewBox.width) / viewBox.height}px` }
}

/** Return the point of the drawing under the pointer, or null while the sheet is not laid out. */
export function pointUnder(sheet: Element | null, viewBox: PlanBox, pointer: Pointer): Point2 | null {
  const share = sheet === null ? null : shareUnder(sheet, pointer)
  return share === null ? null : [viewBox.x + share[0] * viewBox.width, viewBox.y + share[1] * viewBox.height]
}

/** Return the CSS position of a box's middle on a sheet that draws `viewBox`. */
export function middleOf(viewBox: PlanBox, box: PlanBox): { left: string; top: string } {
  const across = (box.x + box.width / 2 - viewBox.x) / viewBox.width
  const down = (box.y + box.height / 2 - viewBox.y) / viewBox.height
  return { left: `${across * 100}%`, top: `${down * 100}%` }
}
