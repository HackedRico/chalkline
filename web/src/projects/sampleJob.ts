import { z } from 'zod'
import type { Building } from '../buildings/index.ts'
import sampleJob from './sampleJob.json'
import { lineSchema, type ScopeLine } from './schemas.ts'

export const SAMPLE_JOB_TITLE = sampleJob.title
export const SAMPLE_JOB_ADDRESS = sampleJob.address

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

export const SAMPLE_JOB_LINES: readonly ScopeLine[] = z.array(lineSchema).parse(sampleJob.lines)
