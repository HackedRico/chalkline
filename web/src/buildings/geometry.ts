export type Point2 = readonly [number, number]

export type Span = readonly [number, number]

const EPSILON = 1e-9

export function dot(a: Point2, b: Point2): number {
  return a[0] * b[0] + a[1] * b[1]
}

export function cross(a: Point2, b: Point2): number {
  return a[0] * b[1] - a[1] * b[0]
}

export function subtract(a: Point2, b: Point2): Point2 {
  return [a[0] - b[0], a[1] - b[1]]
}

export function distance(a: Point2, b: Point2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

export function normalize(vector: Point2): Point2 {
  const length = Math.hypot(vector[0], vector[1])
  return length < EPSILON ? [0, 0] : [vector[0] / length, vector[1] / length]
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}
