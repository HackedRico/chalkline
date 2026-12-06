import {
  houseSize,
  placeRoom,
  startingSpot,
  type Building,
  type HouseSpot,
  type Point2,
  type RoomKind,
  type RoomPlace,
  type RoomSize,
} from '../buildings/index.ts'
import { feetToMeters, metersToFeet } from '../shared/units.ts'
import type { NewRoom } from './api.ts'
import { roomsOnFloor } from './roomList.ts'
import type { ProjectRoom } from './schemas.ts'

export type RoomFeet = { width: string; depth: string; height: string }

export type RoomDraft = {
  kind: RoomKind
  name: string
  feet: RoomFeet
  size: RoomSize
  level: number
  center: Point2
  nameIsTyped: boolean
  feetAreTyped: boolean
  floorIsChosen: boolean
  spotIsChosen: boolean
}

export type House = { building: Building; rooms: readonly ProjectRoom[] }
export type DraftProblems = { name: string | null; size: string | null }

type KindChoice = { label: string; name: string; called: string; feet: RoomFeet; spots: readonly HouseSpot[]; upstairs: boolean }

const SMALLEST_FT = 3
const LARGEST_FT = 200
const GROUND_LEVEL = 0
const KINDS_A_HOUSE_HAS_ONE_OF: readonly RoomKind[] = ['kitchen', 'living_room', 'bathroom', 'bedroom']
const KIND_A_HOUSE_HAS_MANY_OF: RoomKind = 'bedroom'
const EVERY_SPOT: readonly HouseSpot[] = ['back_left', 'back_right', 'front_left', 'front_right', 'back', 'front', 'left', 'right', 'middle']
const SIDE_LABELS: Record<keyof RoomFeet, string> = { width: 'Width', depth: 'Depth', height: 'Ceiling height' }

export const ROOM_KINDS_IN_ORDER: RoomKind[] = ['kitchen', 'bathroom', 'bedroom', 'living_room', 'other']

export const ROOM_KIND_CHOICES: Record<RoomKind, KindChoice> = {
  kitchen: { label: 'Kitchen', name: 'Kitchen', called: 'kitchen', feet: { width: '12', depth: '12', height: '8' }, spots: ['back_left', 'back_right', 'back'], upstairs: false },
  bathroom: { label: 'Bathroom', name: 'Bathroom', called: 'bathroom', feet: { width: '5', depth: '8', height: '8' }, spots: ['back', 'back_right', 'back_left', 'right', 'left'], upstairs: false },
  bedroom: { label: 'Bedroom', name: 'Bedroom', called: 'bedroom', feet: { width: '12', depth: '12', height: '8' }, spots: ['front_left', 'front_right', 'back_right', 'back_left'], upstairs: true },
  living_room: { label: 'Living room', name: 'Living room', called: 'living room', feet: { width: '16', depth: '14', height: '8' }, spots: ['front_right', 'front_left', 'front'], upstairs: false },
  other: { label: 'Another room', name: '', called: 'room', feet: { width: '14', depth: '12', height: '8' }, spots: ['back_right', 'back_left', 'front_left', 'front_right'], upstairs: false },
}

export function startRoomDraft(house: House, kind: RoomKind = nextKindFor(house)): RoomDraft {
  const blank: RoomDraft = {
    kind,
    name: '',
    feet: ROOM_KIND_CHOICES[kind].feet,
    size: { width_m: 0, depth_m: 0 },
    level: GROUND_LEVEL,
    center: [0, 0],
    nameIsTyped: false,
    feetAreTyped: false,
    floorIsChosen: false,
    spotIsChosen: false,
  }
  return settled(blank, house)
}

export function chooseKind(draft: RoomDraft, kind: RoomKind, house: House): RoomDraft {
  return settled({ ...draft, kind }, house)
}

export function typeName(draft: RoomDraft, name: string): RoomDraft {
  return { ...draft, name, nameIsTyped: name.trim() !== '' }
}

export function typeFeet(draft: RoomDraft, side: keyof RoomFeet, value: string, house: House): RoomDraft {
  return settled({ ...draft, feet: { ...draft.feet, [side]: value }, feetAreTyped: true }, house)
}

export function chooseFloor(draft: RoomDraft, level: number, house: House): RoomDraft {
  return settled({ ...draft, level, floorIsChosen: true }, house)
}

export function moveRoom(draft: RoomDraft, center: Point2): RoomDraft {
  return { ...draft, center, spotIsChosen: true }
}

export function draftPlace(draft: RoomDraft, house: House): RoomPlace {
  return placeRoom(house.building, draft.size, { level: draft.level, center: draft.center })
}

export function draftProblems(draft: RoomDraft, house: House): DraftProblems {
  return { name: draft.name.trim() === '' ? 'Give the room a name, such as Garage.' : null, size: sizeProblem(draft, house) }
}

export function roomFromDraft(draft: RoomDraft, house: House): NewRoom | null {
  const height = feetIn(draft.feet.height)
  const problems = draftProblems(draft, house)
  if (height === null || problems.name !== null || problems.size !== null) {
    return null
  }
  const place = draftPlace(draft, house)
  return { name: draft.name.trim(), kind: draft.kind, ...draft.size, height_m: feetToMeters(height), level: place.level, center: place.center }
}

export function addLabel(draft: RoomDraft): string {
  return draft.nameIsTyped ? `Add ${draft.name.trim()}` : `Add the ${ROOM_KIND_CHOICES[draft.kind].called}`
}

export function sizeInWords(draft: RoomDraft): string {
  const { width, depth, height } = draft.feet
  const size = `${width} ft wide, ${depth} ft deep, ${height} ft ceiling.`
  if (draft.feetAreTyped) {
    return size
  }
  const { called, feet: typical } = ROOM_KIND_CHOICES[draft.kind]
  const isTypical = typical.width === width && typical.depth === depth
  return isTypical ? `${size} Typical for a ${called}.` : `${size} A typical ${called} is bigger. This is what fits this house.`
}

export function sizeOnPlan(draft: RoomDraft): string {
  return `${tenthsOfFeet(draft.size.width_m)} by ${tenthsOfFeet(draft.size.depth_m)} ft`
}

function tenthsOfFeet(meters: number): number {
  return Math.round(metersToFeet(meters) * 10) / 10
}

function nextKindFor(house: House): RoomKind {
  return KINDS_A_HOUSE_HAS_ONE_OF.find((kind) => !house.rooms.some((room) => room.kind === kind)) ?? KIND_A_HOUSE_HAS_MANY_OF
}

function settled(draft: RoomDraft, house: House): RoomDraft {
  const choice = ROOM_KIND_CHOICES[draft.kind]
  const name = draft.nameIsTyped ? draft.name : nameNotYetUsed(choice.name, house)
  const feet = draft.feetAreTyped ? draft.feet : feetThatFit(choice.feet, house.building)
  const topLevel = house.building.levels - 1
  const level = draft.floorIsChosen ? draft.level : choice.upstairs ? topLevel : GROUND_LEVEL
  const size = sizeIn(feet) ?? draft.size
  const sized: RoomDraft = { ...draft, name, feet, size, level }
  if (draft.spotIsChosen) {
    return sized
  }
  const spots = [...choice.spots, ...EVERY_SPOT.filter((spot) => !choice.spots.includes(spot))]
  return { ...sized, center: startingSpot(house.building, size, spots, roomsOnFloor(house.rooms, level)) }
}

function nameNotYetUsed(name: string, house: House): string {
  const taken = new Set(house.rooms.map((room) => room.name.trim().toLowerCase()))
  if (name === '' || !taken.has(name.toLowerCase())) {
    return name
  }
  for (let count = 2; ; count += 1) {
    if (!taken.has(`${name} ${count}`.toLowerCase())) {
      return `${name} ${count}`
    }
  }
}

function feetThatFit(typical: RoomFeet, building: Building): RoomFeet {
  const house = houseSize(building)
  let width = Math.min(Number(typical.width), Math.floor(metersToFeet(house.width_m)))
  let depth = Math.min(Number(typical.depth), Math.floor(metersToFeet(house.depth_m)))
  while (!fitsSomewhere(building, width, depth) && (width > SMALLEST_FT || depth > SMALLEST_FT)) {
    if (width >= depth) {
      width -= 1
    } else {
      depth -= 1
    }
  }
  return { width: String(width), depth: String(depth), height: typical.height }
}

function fitsSomewhere(building: Building, widthFt: number, depthFt: number): boolean {
  return placeRoom(building, { width_m: feetToMeters(widthFt), depth_m: feetToMeters(depthFt) }, { level: GROUND_LEVEL, center: [0, 0] }).fits
}

function sizeIn(feet: RoomFeet): RoomSize | null {
  const width = feetIn(feet.width)
  const depth = feetIn(feet.depth)
  return width === null || depth === null ? null : { width_m: feetToMeters(width), depth_m: feetToMeters(depth) }
}

function feetIn(typed: string): number | null {
  const feet = Number(typed)
  return typed.trim() !== '' && Number.isFinite(feet) && feet >= SMALLEST_FT && feet <= LARGEST_FT ? feet : null
}

export function sideToFix(draft: RoomDraft): keyof RoomFeet {
  return unreadableSide(draft) ?? 'width'
}

function unreadableSide(draft: RoomDraft): keyof RoomFeet | undefined {
  const sides: (keyof RoomFeet)[] = ['width', 'depth', 'height']
  return sides.find((side) => feetIn(draft.feet[side]) === null)
}

function sizeProblem(draft: RoomDraft, house: House): string | null {
  const badSide = unreadableSide(draft)
  if (badSide !== undefined) {
    return `${SIDE_LABELS[badSide]} needs a number from ${SMALLEST_FT} to ${LARGEST_FT}, in feet.`
  }
  if (!draftPlace(draft, house).fits) {
    return `That is bigger than ${houseInWords(house.building)}. Make the room smaller.`
  }
  return null
}

function houseInWords(building: Building): string {
  const house = houseSize(building)
  return `this house, which is about ${Math.floor(metersToFeet(house.width_m))} ft across the front and ${Math.floor(metersToFeet(house.depth_m))} ft from front to back`
}
