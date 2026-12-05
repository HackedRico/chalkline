import { requestJson } from '../shared/http.ts'
import { buildingSchema, type Building } from './schemas.ts'

export async function findBuilding(address: string): Promise<Building> {
  const found = await requestJson('/api/buildings', {
    method: 'POST',
    body: JSON.stringify({ address }),
  })
  return buildingSchema.parse(found)
}
