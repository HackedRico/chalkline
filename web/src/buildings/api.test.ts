import { afterEach, expect, test, vi } from 'vitest'
import { findBuilding } from './api.ts'

const building = {
  id: 'b_7f3a9c',
  address: '7400 BALTIMORE AVE, COLLEGE PARK, MD, 20740',
  lat: 38.9809,
  lon: -76.938,
  footprint: [
    [-6.1, -4.0],
    [6.1, -4.0],
    [6.1, 4.0],
    [-6.1, 4.0],
  ],
  levels: 2,
  height_m: 6.4,
  roof_shape: 'gable',
  year_built: null,
  living_area_sqft: null,
  sources: [{ name: 'Chalkline estimate', url: null, license: null, used_for: 'height from levels at 3.2 m per level' }],
}

afterEach(() => {
  vi.unstubAllGlobals()
})

test('posts the address and returns the parsed building', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(building)))
  vi.stubGlobal('fetch', fetchMock)

  const found = await findBuilding('7400 Baltimore Ave')

  expect(found.roof_shape).toBe('gable')
  expect(fetchMock).toHaveBeenCalledWith('/api/buildings', expect.objectContaining({ method: 'POST', body: JSON.stringify({ address: '7400 Baltimore Ave' }) }))
})

test('rejects a building whose roof shape the viewer cannot draw', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ...building, roof_shape: 'dome' }))))

  await expect(findBuilding('7400 Baltimore Ave')).rejects.toThrow()
})

test('reports an address no source can match', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: 'Check the street number and city.' }), { status: 422 })))

  await expect(findBuilding('1 Nowhere')).rejects.toThrow('Check the street number and city.')
})
