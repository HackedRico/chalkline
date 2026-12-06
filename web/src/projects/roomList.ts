import { BASEMENT_LEVEL, floorName, placeRoom, type Building, type FloorPlanRoom } from '../buildings/index.ts'
import { countOf } from './openQuestions.ts'
import type { ProjectRoom, Role } from './schemas.ts'

export type FloorOfRooms = { floor: string; rooms: ProjectRoom[] }

const FLOOR_NOT_GIVEN = 'Floor not given'
const PLACE_NOT_GIVEN = 'No place in the house given'

export function roomsByFloor(rooms: readonly ProjectRoom[]): FloorOfRooms[] {
  const levels = [...new Set(rooms.flatMap((room) => (room.level === null ? [] : [room.level])))].sort(basementLast)
  const placed = levels.map((level) => ({ floor: floorName(level), rooms: rooms.filter((room) => room.level === level) }))
  const unplaced = rooms.filter((room) => room.level === null)
  return unplaced.length === 0 ? placed : [...placed, { floor: FLOOR_NOT_GIVEN, rooms: unplaced }]
}

function basementLast(first: number, second: number): number {
  const fromTheGroundUp = (level: number) => (level <= BASEMENT_LEVEL ? Number.POSITIVE_INFINITY : level)
  return fromTheGroundUp(first) - fromTheGroundUp(second)
}

export function roomsOnFloor(rooms: readonly ProjectRoom[], level: number): FloorPlanRoom[] {
  return rooms.flatMap((room) => (room.level === level && room.center !== null ? [{ ...room, center: room.center }] : []))
}

export function whereRoomIs(building: Building, room: ProjectRoom): string {
  if (room.level === null || room.center === null) {
    return PLACE_NOT_GIVEN
  }
  return placeRoom(building, room, { level: room.level, center: room.center }).description
}

export function whatIsInside(roomCount: number, role: Role): string | null {
  if (roomCount === 0) {
    return role === 'contractor' ? 'No rooms added yet' : null
  }
  return countOf(roomCount, 'room inside', 'rooms inside')
}
