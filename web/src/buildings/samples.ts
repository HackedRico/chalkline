import type { Building } from './schemas.ts'

const sharedFields = {
  lat: 38.9809,
  lon: -76.938,
  year_built: 1962,
  living_area_sqft: 1840,
  sources: [{ name: 'Chalkline sample', url: null, license: null, used_for: 'web tests' }],
}

export const SAMPLE_BUILDINGS: { label: string; building: Building }[] = [
  {
    label: 'Two storey, gable',
    building: {
      ...sharedFields,
      id: 'b_colonial',
      address: '7400 BALTIMORE AVE, COLLEGE PARK, MD, 20740',
      footprint: [
        [-6.1, -4.0],
        [6.1, -4.0],
        [6.1, 4.0],
        [-6.1, 4.0],
      ],
      levels: 2,
      height_m: 6.4,
      roof_shape: 'gable',
    },
  },
  {
    label: 'Ranch with a wing, hip',
    building: {
      ...sharedFields,
      id: 'b_ranch',
      address: '4610 KNOX RD, COLLEGE PARK, MD, 20740',
      footprint: [
        [-9, -3.5],
        [9, -3.5],
        [9, 3.5],
        [1, 3.5],
        [1, 8.5],
        [-5, 8.5],
        [-5, 3.5],
        [-9, 3.5],
      ],
      levels: 1,
      height_m: 3.1,
      roof_shape: 'hip',
    },
  },
  {
    label: 'Corner shop, flat',
    building: {
      ...sharedFields,
      id: 'b_shop',
      address: '7300 BALTIMORE AVE, COLLEGE PARK, MD, 20740',
      footprint: [
        [-8, -6],
        [8, -6],
        [8, 6],
        [-8, 6],
      ],
      levels: 3,
      height_m: 10.2,
      roof_shape: 'flat',
    },
  },
]
