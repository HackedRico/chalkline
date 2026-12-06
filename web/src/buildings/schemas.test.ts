import { expect, test } from 'vitest'
import { SAMPLE_BUILDINGS } from './samples.ts'
import { buildingSchema } from './schemas.ts'

const building = SAMPLE_BUILDINGS[0].building

test('rejects a building whose roof shape the viewer cannot draw', () => {
  expect(buildingSchema.safeParse({ ...building, roof_shape: 'dome' }).success).toBe(false)
})
