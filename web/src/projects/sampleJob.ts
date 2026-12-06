import type { Building, Place } from '../buildings/index.ts'
import type { LineStatus } from './schemas.ts'

export type SampleJobLine = { id: string; title: string; reason: string; status: LineStatus; priceCents: number | null; place: Place }

export const SAMPLE_JOB_TITLE = 'Trim, siding and door repair'

export const SAMPLE_BUILDING: Building = {
  id: 'b_sample',
  address: '7403 DARTMOUTH AVE, COLLEGE PARK, MD, 20740',
  lat: 38.9796805,
  lon: -76.930314,
  footprint: [
    [-5.63, -0.63],
    [-3.88, -0.11],
    [-4.9, 3.34],
    [-3.9, 3.63],
    [-4.64, 6.11],
    [1.03, 7.8],
    [1.78, 5.28],
    [2.96, 5.63],
    [6.07, -4.87],
    [-1.88, -7.24],
    [-2.88, -3.84],
    [-4.54, -4.34],
  ],
  levels: 2,
  height_m: 8.93,
  roof_shape: 'gable',
  year_built: 1918,
  living_area_sqft: 1712,
  street_direction: [-0.9601, -0.2798],
  aerial_url: '/sample-aerial.jpg',
  sources: [
    {
      name: 'US Census Geocoder',
      url: 'https://geocoding.geo.census.gov',
      license: 'Public domain',
      used_for: 'address match and coordinates',
    },
    {
      name: 'OpenStreetMap',
      url: 'https://www.openstreetmap.org/way/613049869',
      license: 'ODbL 1.0',
      used_for: 'footprint, height and roof shape',
    },
    {
      name: 'Maryland Real Property Assessments',
      url: 'https://opendata.maryland.gov/d/ed4q-f8tm',
      license: 'Public domain',
      used_for: 'levels, year built and living area',
    },
    {
      name: 'US Census TIGERweb roads',
      url: 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Transportation/MapServer/8',
      license: 'Public domain',
      used_for: 'which side faces the street',
    },
  ],
}

export const SAMPLE_JOB_LINES: readonly SampleJobLine[] = [
  {
    id: 's_1',
    title: 'Replace the rotted corner board',
    reason: 'The bottom two feet are soft and the paint is peeling.',
    status: 'included',
    priceCents: 45000,
    place: 'front_left_corner',
  },
  {
    id: 's_2',
    title: 'Patch the siding on the front wall',
    reason: 'A short splice fixes the hole. The rest of the wall is sound.',
    status: 'included',
    priceCents: 30000,
    place: 'front_wall',
  },
  {
    id: 's_3',
    title: 'Repaint the front door',
    reason: 'Two coats, in the same red.',
    status: 'included',
    priceCents: 18000,
    place: 'front_door',
  },
  {
    id: 's_4',
    title: 'Repaint the whole right wall',
    reason: 'It was in the first quote. Taken out to lower the price.',
    status: 'excluded',
    priceCents: null,
    place: 'right_wall',
  },
  {
    id: 's_5',
    title: 'Lifted shingles on the roof',
    reason: 'A roofer should look at these. This job does not touch the roof.',
    status: 'excluded',
    priceCents: null,
    place: 'roof',
  },
  {
    id: 's_6',
    title: 'Corner board on the front right corner',
    reason: 'Replaced last spring. Nothing is owed for it.',
    status: 'done',
    priceCents: null,
    place: 'front_right_corner',
  },
]
