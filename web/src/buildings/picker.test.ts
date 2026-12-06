import { expect, test } from 'vitest'
import { fractionOf, panned, photoOf, spotAt, startingView, zoomed } from './picker.ts'

const METERS_PER_DEGREE = (6_371_008.8 * Math.PI) / 180
const street = startingView({ lon: -76.9378, lat: 38.9897, pinpoints: 'street' })

test('a street starts closer than a town', () => {
  expect(street.sideM).toBe(600)
  expect(startingView({ lon: 0, lat: 0, pinpoints: 'area' }).sideM).toBe(2400)
})

test('the photo box is as many meters across and tall as the view says', () => {
  const { box } = photoOf(street)
  const across = (box.east - box.west) * Math.cos((street.center.lat * Math.PI) / 180) * METERS_PER_DEGREE
  const tall = (box.north - box.south) * METERS_PER_DEGREE

  expect(across).toBeCloseTo(600, 0)
  expect(Math.abs(tall - 600)).toBeLessThan(1)
})

test('the photo box has the shape of the image in degrees, so the server returns that box unchanged', () => {
  const { box, widthPx, heightPx } = photoOf(street)

  const degreesPerPixelAcross = (box.east - box.west) / widthPx
  const degreesPerPixelTall = (box.north - box.south) / heightPx

  expect(degreesPerPixelTall / degreesPerPixelAcross).toBeCloseTo(1, 4)
})

test('a spot maps to the pixel the server draws it at', () => {
  const { box, widthPx, heightPx } = photoOf(street)
  const pixel = { x: 700, y: 120 }
  const spot = spotAt(street, { x: pixel.x / widthPx, y: pixel.y / heightPx })

  expect(((spot.lon - box.west) / (box.east - box.west)) * widthPx).toBeCloseTo(pixel.x, 0)
  expect(((box.north - spot.lat) / (box.north - box.south)) * heightPx).toBeCloseTo(pixel.y, 0)
})

test('the middle of the photo is the center of the view, exactly', () => {
  expect(spotAt(street, { x: 0.5, y: 0.5 })).toEqual(street.center)
})

test('the top right of the photo is north east of the center', () => {
  const spot = spotAt(street, { x: 0.75, y: 0.25 })

  expect(spot.lon).toBeGreaterThan(street.center.lon)
  expect(spot.lat).toBeGreaterThan(street.center.lat)
  expect(fractionOf(street, spot).x).toBeCloseTo(0.75, 3)
  expect(fractionOf(street, spot).y).toBeCloseTo(0.25, 3)
})

test('dragging the photo right by half shows what was at its left edge in the middle', () => {
  const leftEdge = spotAt(street, { x: 0, y: 0.5 })

  const moved = panned(street, { x: 0.5, y: 0 })

  expect(fractionOf(moved, leftEdge).x).toBeCloseTo(0.5, 4)
})

test('zooms in steps and stops at the closest and the widest', () => {
  expect(zoomed(street, 1)?.sideM).toBe(300)
  expect(zoomed(street, -1)?.sideM).toBe(1200)
  expect(zoomed({ ...street, sideM: 300 }, 1)).toBeNull()
  expect(zoomed({ ...street, sideM: 2400 }, -1)).toBeNull()
})
