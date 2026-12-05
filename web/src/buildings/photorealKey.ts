import { z } from 'zod'

const googleKeySchema = z.string().trim().min(1)

export function googleMapsKey(): string | null {
  const parsed = googleKeySchema.safeParse(import.meta.env.VITE_GOOGLE_MAPS_API_KEY)
  return parsed.success ? parsed.data : null
}
