import type { RoomKind } from '../buildings/index.ts'
import type { NewRoom } from './api.ts'
import { feetToMeters } from './units.ts'

export type RoomFeet = { width: string; depth: string; height: string }

export type RoomDraft = {
  kind: RoomKind
  name: string
  feet: RoomFeet
  nameIsTyped: boolean
  feetAreTyped: boolean
}

type KindChoice = { label: string; name: string; feet: RoomFeet }

export const ROOM_KINDS_IN_ORDER: RoomKind[] = ['kitchen', 'bathroom', 'bedroom', 'living_room', 'other']

export const ROOM_KIND_CHOICES: Record<RoomKind, KindChoice> = {
  kitchen: { label: 'Kitchen', name: 'Kitchen', feet: { width: '12', depth: '12', height: '8' } },
  bathroom: { label: 'Bathroom', name: 'Bathroom', feet: { width: '5', depth: '8', height: '8' } },
  bedroom: { label: 'Bedroom', name: 'Bedroom', feet: { width: '12', depth: '12', height: '8' } },
  living_room: { label: 'Living room', name: 'Living room', feet: { width: '16', depth: '14', height: '8' } },
  other: { label: 'Other', name: '', feet: { width: '14', depth: '12', height: '8' } },
}

export function startRoomDraft(kind: RoomKind = 'kitchen'): RoomDraft {
  const choice = ROOM_KIND_CHOICES[kind]
  return { kind, name: choice.name, feet: choice.feet, nameIsTyped: false, feetAreTyped: false }
}

export function chooseKind(draft: RoomDraft, kind: RoomKind): RoomDraft {
  const choice = ROOM_KIND_CHOICES[kind]
  return {
    ...draft,
    kind,
    name: draft.nameIsTyped ? draft.name : choice.name,
    feet: draft.feetAreTyped ? draft.feet : choice.feet,
  }
}

export function typeName(draft: RoomDraft, name: string): RoomDraft {
  return { ...draft, name, nameIsTyped: name.trim() !== '' }
}

export function typeFeet(draft: RoomDraft, side: keyof RoomFeet, value: string): RoomDraft {
  return { ...draft, feet: { ...draft.feet, [side]: value }, feetAreTyped: true }
}

export function roomFromDraft(draft: RoomDraft): NewRoom {
  return {
    name: draft.name.trim(),
    kind: draft.kind,
    width_m: feetToMeters(Number(draft.feet.width)),
    depth_m: feetToMeters(Number(draft.feet.depth)),
    height_m: feetToMeters(Number(draft.feet.height)),
  }
}
