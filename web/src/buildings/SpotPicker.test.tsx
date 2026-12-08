import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { spotAt, startingView } from './picker.ts'
import type { Near } from './schemas.ts'
import { SpotPicker } from './SpotPicker.tsx'

const NEAR: Near = { lon: -76.9378, lat: 38.9897, pinpoints: 'street' }
const FRAME = { left: 0, top: 0, width: 200, height: 200 }

function photoFrame(): HTMLElement {
  return screen.getByRole('application')
}

function photo(): HTMLImageElement {
  const img = photoFrame().querySelector('img')
  if (img === null) throw new Error('The picker shows no photo.')
  return img
}

function photoUrl(): string {
  return photo().getAttribute('src') ?? ''
}

function photoLoads() {
  fireEvent.load(photo())
}

function click(clientX: number, clientY: number) {
  fireEvent.pointerDown(photoFrame(), { clientX, clientY })
  fireEvent.pointerUp(photoFrame(), { clientX, clientY })
}

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ x: 0, y: 0, ...FRAME }))
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

test('a click on the photo picks the spot under it', () => {
  const onPick = vi.fn()
  render(<SpotPicker near={NEAR} picked={null} onPick={onPick} />)
  photoLoads()

  fireEvent.pointerDown(photoFrame(), { clientX: 150, clientY: 50 })
  fireEvent.pointerUp(photoFrame(), { clientX: 151, clientY: 50 })

  expect(onPick).toHaveBeenCalledWith(spotAt(startingView(NEAR), { x: 151 / 200, y: 50 / 200 }))
})

test('a drag moves the photo instead of picking', () => {
  const onPick = vi.fn()
  render(<SpotPicker near={NEAR} picked={null} onPick={onPick} />)
  const before = photoUrl()

  fireEvent.pointerDown(photoFrame(), { clientX: 100, clientY: 100 })
  fireEvent.pointerMove(photoFrame(), { clientX: 160, clientY: 100 })
  fireEvent.pointerUp(photoFrame(), { clientX: 160, clientY: 100 })

  expect(onPick).not.toHaveBeenCalled()
  expect(photoUrl()).not.toBe(before)
})

test('Enter picks the spot under the cross, and the arrow keys move the photo', () => {
  const onPick = vi.fn()
  render(<SpotPicker near={NEAR} picked={null} onPick={onPick} />)
  photoLoads()
  const before = photoUrl()

  fireEvent.keyDown(photoFrame(), { key: 'Enter' })
  fireEvent.keyDown(photoFrame(), { key: 'ArrowLeft' })

  expect(onPick).toHaveBeenCalledWith({ lon: NEAR.lon, lat: NEAR.lat })
  expect(photoUrl()).not.toBe(before)
})

test('a click after a zoom picks nothing until the new photo shows', () => {
  const onPick = vi.fn()
  render(<SpotPicker near={NEAR} picked={null} onPick={onPick} />)
  photoLoads()

  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
  click(150, 50)
  fireEvent.keyDown(photoFrame(), { key: 'Enter' })
  expect(onPick).not.toHaveBeenCalled()

  photoLoads()
  click(150, 50)
  expect(onPick).toHaveBeenCalledOnce()
})

test('the photo is the USGS imagery of the box around the point, north up in degrees', () => {
  render(<SpotPicker near={NEAR} picked={null} onPick={vi.fn()} />)

  const url = new URL(photoUrl())
  const [west, south, east, north] = (url.searchParams.get('bbox') ?? '').split(',').map(Number)

  expect(url.hostname).toBe('basemap.nationalmap.gov')
  expect(url.searchParams.get('imageSR')).toBe('4326')
  const [widthPx, heightPx] = (url.searchParams.get('size') ?? '').split(',').map(Number)
  expect((east - west) / widthPx / ((north - south) / heightPx)).toBeCloseTo(1, 4)
  expect(west).toBeLessThan(NEAR.lon)
  expect(east).toBeGreaterThan(NEAR.lon)
  expect(south).toBeLessThan(NEAR.lat)
  expect(north).toBeGreaterThan(NEAR.lat)
})
