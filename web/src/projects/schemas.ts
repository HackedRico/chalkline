import { z } from 'zod'
import { PLACES, buildingSchema, roomKindSchema, roomLayoutSchema } from '../buildings/index.ts'

const vec3Schema = z.tuple([z.number(), z.number(), z.number()])

export const lineStatusSchema = z.enum(['included', 'excluded', 'done'])

const anchorSchema = z.object({ position: vec3Schema, normal: vec3Schema })

const questionSchema = z.object({
  id: z.string(),
  author: z.enum(['customer', 'contractor']),
  text: z.string(),
  created_at: z.string(),
})

const photoSchema = z.object({ id: z.string(), url: z.string(), thumbnail_url: z.string() })

const roomSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: roomKindSchema,
  width_m: z.number(),
  depth_m: z.number(),
  height_m: z.number(),
  level: z.number().int().nullable().default(null),
  center: z.tuple([z.number(), z.number()]).nullable().default(null),
  layout: roomLayoutSchema.nullable().default(null),
})

export const lineSchema = z.object({
  id: z.string(),
  position: z.number(),
  title: z.string(),
  reason: z.string(),
  status: lineStatusSchema,
  price_cents: z.number().nullable(),
  space: z.string(),
  anchor: anchorSchema.nullable(),
  place: z.enum(PLACES).nullable(),
  questions: z.array(questionSchema),
  photos: z.array(photoSchema),
})

export const projectSchema = z.object({
  id: z.string(),
  title: z.string(),
  contractor_name: z.string(),
  customer_name: z.string(),
  created_at: z.string(),
  agreed_at: z.string().nullable(),
  revision: z.number(),
  building: buildingSchema,
  rooms: z.array(roomSchema),
  lines: z.array(lineSchema),
  included_total_cents: z.number(),
  can_edit: z.boolean(),
})

export const createdProjectSchema = projectSchema.extend({ edit_key: z.string() })

export type Project = z.infer<typeof projectSchema>
export type CreatedProject = z.infer<typeof createdProjectSchema>
export type ProjectRoom = z.infer<typeof roomSchema>
export type ScopeLine = z.infer<typeof lineSchema>
export type LineStatus = z.infer<typeof lineStatusSchema>
export type Question = z.infer<typeof questionSchema>
export type LinePhoto = z.infer<typeof photoSchema>
export type Anchor = z.infer<typeof anchorSchema>
export type Role = Question['author']

export const EXTERIOR = 'exterior'
