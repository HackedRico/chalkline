import { z } from 'zod'

export const noteSchema = z.object({ id: z.number(), text: z.string() })

export type Note = z.infer<typeof noteSchema>
