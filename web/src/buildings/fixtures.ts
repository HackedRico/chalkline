import type { Building, Pin, PinStatus, Room } from './schemas.ts'

const STATUS_WORDS: Record<PinStatus, string> = { included: 'In the price', excluded: 'Not in the price', done: 'Done' }

export function scopePin(pin: Omit<Pin, 'description'>): Pin {
  return { ...pin, description: `Line ${pin.label}, ${STATUS_WORDS[pin.status]}: ${pin.title}` }
}

const sharedFields = {
  lat: 38.9809,
  lon: -76.938,
  year_built: 1962,
  living_area_sqft: 1840,
  sources: [{ name: 'Chalkline fixture', url: null, license: null, used_for: 'viewer check page' }],
}

export const SAMPLE_BUILDINGS: { label: string; building: Building; pins: Pin[] }[] = [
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
    pins: [
      scopePin({ id: 'l_1', label: '1', status: 'included', position: [-5.6, 1.3, 4.0], normal: [0, 0, 1], title: 'Seal the foundation crack', price: '$480' }),
      scopePin({ id: 'l_2', label: '2', status: 'included', position: [-3.4, 4.6, 4.0], normal: [0, 0, 1], title: 'Replace two upstairs windows', price: '$2,150' }),
      scopePin({ id: 'l_3', label: '3', status: 'done', position: [0.0, 1.6, 4.0], normal: [0, 0, 1], title: 'Front door weatherstrip', price: '$120' }),
      scopePin({ id: 'l_4', label: '4', status: 'included', position: [2.6, 7.5, 2.0], normal: [0, 0.876, 0.482], title: 'Shingle repair above the entry', price: '$900' }),
      scopePin({ id: 'l_5', label: '5', status: 'excluded', position: [6.1, 5.6, -1.5], normal: [1, 0, 0], title: 'Gable vent screen', price: null }),
      scopePin({ id: 'l_6', label: '6', status: 'excluded', position: [1.0, 1.0, -4.0], normal: [0, 0, -1], title: 'Paint the rear siding', price: null }),
    ],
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
    pins: [
      scopePin({ id: 'l_1', label: '1', status: 'included', position: [-2.0, 1.4, 8.5], normal: [0, 0, 1], title: 'Wing siding replacement', price: '$3,400' }),
      scopePin({ id: 'l_2', label: '2', status: 'excluded', position: [5.0, 1.2, 3.5], normal: [0, 0, 1], title: 'Garage door trim', price: null }),
    ],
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
    pins: [scopePin({ id: 'l_1', label: '1', status: 'included', position: [-4.0, 7.0, 6.0], normal: [0, 0, 1], title: 'Repaint the upper storefront', price: '$1,250' })],
  },
]

export const SAMPLE_ROOM: Room = { id: 'r_1', name: 'Living room', kind: 'other', width_m: 5.2, depth_m: 4.1, height_m: 2.6, setting: null, layout: null }

export const SAMPLE_ROOM_PINS: Pin[] = [
  scopePin({ id: 'l_7', label: '7', status: 'included', position: [0.8, 0, 0.4], normal: [0, 1, 0], title: 'Refinish the oak floor', price: '$1,600' }),
  scopePin({ id: 'l_8', label: '8', status: 'included', position: [-2.6, 1.6, 0.2], normal: [1, 0, 0], title: 'Patch drywall by the window', price: '$260' }),
  scopePin({ id: 'l_9', label: '9', status: 'done', position: [-1.1, 1.3, -2.05], normal: [0, 0, 1], title: 'Paint the north wall', price: '$340' }),
  scopePin({ id: 'l_10', label: '10', status: 'excluded', position: [0.6, 2.6, -0.6], normal: [0, -1, 0], title: 'Ceiling light fixture', price: null }),
]
