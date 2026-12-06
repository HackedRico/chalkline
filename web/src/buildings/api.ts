import { z } from 'zod'
import { HttpError, requestJson } from '../shared/http.ts'
import { buildingSchema, nearSchema, type Building, type Near } from './schemas.ts'

const addressNotFoundSchema = z.object({ near: nearSchema.nullable() })

export async function findBuilding(address: string): Promise<Building> {
  const found = await requestJson('/api/buildings', {
    method: 'POST',
    body: JSON.stringify({ address }),
  })
  return buildingSchema.parse(found)
}

/** Return the rough point a failed lookup found for the address, or null when it found none. */
export function nearFrom(error: unknown): Near | null {
  if (!(error instanceof HttpError) || error.status !== 422) return null
  const parsed = addressNotFoundSchema.safeParse(error.body)
  return parsed.success ? parsed.data.near : null
}
