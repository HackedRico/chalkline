import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { vi, type Mock } from 'vitest'
import type { Placement, SpaceViewer } from '../buildings/index.ts'
import type { LinePhoto, Project, ProjectRoom, ScopeLine } from './schemas.ts'

export const CLICKED_SPOT: Placement = { position: [1, 2, 3], normal: [0, 0, 1] }

export const fakeViewer = { hasWebGl: true }

export const FakeSpaceViewer: typeof SpaceViewer = ({ pins, selectedPinId, placing, onPlace, onSelectPin }) => {
  if (!fakeViewer.hasWebGl) throw new Error('WebGL is not available')
  const selected = pins.find((pin) => pin.id === selectedPinId)
  return (
    <div>
      {pins.map((pin) => (
        <button key={pin.id} type="button" onClick={() => onSelectPin(pin.id)}>
          {`Pin: ${pin.description}`}
        </button>
      ))}
      {placing ? (
        <button type="button" onClick={() => onPlace(CLICKED_SPOT)}>
          Model surface
        </button>
      ) : (
        <button type="button" onClick={() => onSelectPin(null)}>
          Empty space
        </button>
      )}
      <p>{selected === undefined ? 'The model shows the whole house' : `The model shows ${selected.description}`}</p>
    </div>
  )
}

export function samplePhoto(id: string): LinePhoto {
  const path = `/api/projects/p_1/lines/l_1/photos/${id}`
  return { id, url: `${path}.jpg`, thumbnail_url: `${path}/thumbnail.jpg` }
}

export function sampleLine(changes: Partial<ScopeLine> = {}): ScopeLine {
  return {
    id: 'l_1',
    position: 1,
    title: 'Replace the corner trim',
    reason: 'The photo shows rot along the bottom edge.',
    status: 'included',
    price_cents: 45000,
    space: 'exterior',
    anchor: { position: [-6.1, 5.9, 4], normal: [0, 0, 1] },
    place: null,
    questions: [],
    photos: [],
    ...changes,
  }
}

export function sampleRoom(changes: Partial<ProjectRoom> = {}): ProjectRoom {
  return { id: 'r_1', name: 'Kitchen', kind: 'kitchen', width_m: 4, depth_m: 3, height_m: 2.6, level: null, center: null, layout: null, ...changes }
}

export function sampleProject(changes: Partial<Project> = {}): Project {
  return {
    id: 'p_1',
    title: 'Trim repair',
    contractor_name: 'Harlan & Sons',
    customer_name: 'Sam Rivera',
    created_at: '2026-12-05T21:30:00Z',
    agreed_at: null,
    revision: 0,
    can_edit: true,
    building: {
      id: 'b_1',
      address: '7400 BALTIMORE AVE, COLLEGE PARK, MD, 20740',
      lat: 38.9809,
      lon: -76.938,
      footprint: [
        [-6.1, -4],
        [6.1, -4],
        [6.1, 4],
        [-6.1, 4],
      ],
      levels: 2,
      height_m: 6.4,
      roof_shape: 'gable',
      year_built: 1962,
      living_area_sqft: 1840,
      sources: [
        {
          name: 'US Census Geocoder',
          url: 'https://geocoding.geo.census.gov',
          license: 'Public domain',
          used_for: 'address match and coordinates',
        },
      ],
    },
    rooms: [],
    lines: [sampleLine()],
    included_total_cents: 45000,
    ...changes,
  }
}

export function customerView(changes: Partial<Project> = {}): Project {
  return sampleProject({ can_edit: false, ...changes })
}

export async function openProject(url: string): Promise<void> {
  const { ProjectsPage } = await import('./ProjectsPage.tsx')
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/p/:projectId" element={<ProjectsPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

export async function goInto(roomName: string): Promise<void> {
  await userEvent.click(await screen.findByRole('button', { name: /^Looking at/ }))
  await userEvent.click(screen.getByRole('button', { name: roomName }))
}

export function apiResponds(...bodies: unknown[]): Mock {
  const fetchMock = vi.fn()
  for (const body of bodies) {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body)))
  }
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

export function apiAnswers(status: number, body: unknown): Mock {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

export function apiRefuses(fetchMock: Mock, status: number, detail: unknown, extra: Record<string, unknown> = {}): void {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ detail, ...extra }), { status }))
}

export function tabBecomesVisible(): void {
  document.dispatchEvent(new Event('visibilitychange'))
}

export function lateResponsesSettle(): Promise<void> {
  return act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)))
}

export function sentBody(fetchMock: Mock, call: number): unknown {
  const init: unknown = fetchMock.mock.calls[call]?.[1]
  if (typeof init !== 'object' || init === null || !('body' in init)) return undefined
  return typeof init.body === 'string' ? JSON.parse(init.body) : undefined
}

export function sentInit(fetchMock: Mock, call: number): Record<string, unknown> {
  const init: unknown = fetchMock.mock.calls[call]?.[1]
  return typeof init === 'object' && init !== null ? { ...init } : {}
}

export function sentEditKey(fetchMock: Mock, call: number): unknown {
  const init: unknown = fetchMock.mock.calls[call]?.[1]
  if (typeof init !== 'object' || init === null || !('headers' in init)) return undefined
  const headers: unknown = init.headers
  if (typeof headers !== 'object' || headers === null || !('X-Edit-Key' in headers)) return undefined
  return headers['X-Edit-Key']
}
