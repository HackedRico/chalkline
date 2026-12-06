import type { LinePhoto, Project, ProjectRoom, ScopeLine } from './schemas.ts'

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
