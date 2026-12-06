import { expect, test } from 'vitest'
import { sampleLine, sampleProject } from './sampleProject.ts'
import { tourStops } from './tourStops.ts'

const kitchen = { id: 'r_1', name: 'Kitchen', kind: 'kitchen' as const, width_m: 4, depth_m: 3, height_m: 2.6 }

test('the walk through finishes the outside before it goes into a room', () => {
  const project = sampleProject({
    rooms: [kitchen],
    lines: [
      sampleLine({ id: 'l_1' }),
      sampleLine({ id: 'l_2', space: kitchen.id }),
      sampleLine({ id: 'l_3', status: 'excluded', price_cents: null }),
    ],
  })

  expect(tourStops(project)).toEqual(['l_1', 'l_3', 'l_2'])
})

test('the walk through stops at a line placed by name', () => {
  const project = sampleProject({ lines: [sampleLine({ id: 'l_1', anchor: null, place: 'roof' })] })

  expect(tourStops(project)).toEqual(['l_1'])
})

test('the walk through skips a line with no pin', () => {
  const project = sampleProject({ lines: [sampleLine({ id: 'l_1', anchor: null }), sampleLine({ id: 'l_2' })] })

  expect(tourStops(project)).toEqual(['l_2'])
})
