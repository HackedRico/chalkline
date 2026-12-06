import { z } from 'zod'

const sourceSchema = z.object({
  name: z.string(),
  url: z.string().nullable(),
  license: z.string().nullable(),
  used_for: z.string(),
})

export const buildingSchema = z.object({
  id: z.string(),
  address: z.string(),
  lat: z.number(),
  lon: z.number(),
  footprint: z.array(z.tuple([z.number(), z.number()])).min(3),
  levels: z.number().int().min(1),
  height_m: z.number().positive(),
  roof_shape: z.enum(['gable', 'hip', 'flat']),
  year_built: z.number().int().nullable(),
  living_area_sqft: z.number().nullable(),
  street_direction: z.tuple([z.number(), z.number()]).nullish(),
  aerial_url: z.string().nullish(),
  sources: z.array(sourceSchema),
})

const vec3Schema = z.tuple([z.number(), z.number(), z.number()])

export const pinStatusSchema = z.enum(['included', 'excluded', 'done'])

export const placementSchema = z.object({ position: vec3Schema, normal: vec3Schema })

export const nearSchema = z.object({
  lon: z.number(),
  lat: z.number(),
  pinpoints: z.enum(['street', 'area']),
})

export const roomKindSchema = z.enum(['kitchen', 'bathroom', 'bedroom', 'living_room', 'other'])

export const wallSideSchema = z.enum(['north', 'east', 'south', 'west'])

export const fixtureNameSchema = z.enum([
  'tub',
  'toilet',
  'vanity',
  'fridge',
  'counter',
  'sink',
  'range',
  'dishwasher',
  'upper_cabinets',
  'bed',
  'closet',
  'sofa',
  'media_console',
])

const openingSchema = z.object({
  side: wallSideSchema,
  kind: z.enum(['door', 'window']),
  center: z.number(),
  bottom: z.number(),
  width: z.number(),
  height: z.number(),
})

const placedFixtureSchema = z.object({ name: fixtureNameSchema, side: wallSideSchema, span: z.tuple([z.number(), z.number()]) })

export const roomLayoutSchema = z.object({ openings: z.array(openingSchema), fixtures: z.array(placedFixtureSchema) })

export type Vec3 = [number, number, number]
export type Building = z.infer<typeof buildingSchema>
export type Near = z.infer<typeof nearSchema>
export type LonLat = { lon: number; lat: number }
export type RoomKind = z.infer<typeof roomKindSchema>
export type RoomWallSide = z.infer<typeof wallSideSchema>
export type FixtureName = z.infer<typeof fixtureNameSchema>
export type RoomOpening = z.infer<typeof openingSchema>
export type PlacedFixture = z.infer<typeof placedFixtureSchema>
export type RoomLayout = z.infer<typeof roomLayoutSchema>
export type RoomSetting = { outsideWalls: readonly RoomWallSide[]; doorWall: RoomWallSide; belowGround: boolean }
export type Room = { id: string; name: string; kind: RoomKind; width_m: number; depth_m: number; height_m: number; setting: RoomSetting | null; layout: RoomLayout | null }
export type Space = { kind: 'exterior'; building: Building } | { kind: 'room'; room: Room }
export type PinStatus = z.infer<typeof pinStatusSchema>
export type Pin = {
  id: string
  label: string
  status: PinStatus
  position: Vec3
  normal: Vec3
  title: string
  price: string | null
  description: string
}
export type Placement = z.infer<typeof placementSchema>
